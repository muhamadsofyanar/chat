// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"go.mau.fi/whatsmeow"
	"golang.org/x/sync/singleflight"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

var historicalMediaFetches singleflight.Group
var historicalMediaSlots = make(chan struct{}, 4)

func fetchInboxMediaShared(ctx context.Context, agentID, messageID uint) (inboxMediaResult, bool) {
	key := strconv.FormatUint(uint64(agentID), 10) + ":" + strconv.FormatUint(uint64(messageID), 10)
	result := historicalMediaFetches.DoChan(key, func() (any, error) {
		return fetchInboxHistoricalMedia(agentID, messageID), nil
	})
	select {
	case <-ctx.Done():
		return inboxMediaResult{}, false
	case shared := <-result:
		return shared.Val.(inboxMediaResult), true
	}
}

type inboxMediaResult struct {
	Path    string
	Status  int
	Message string
}

// A restored database can still point to missing or empty cache files.
func inboxCacheSize(path string) uint64 {
	if path == "" {
		return 0
	}
	info, err := os.Stat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() <= 0 {
		return 0
	}
	return uint64(info.Size())
}

// Apply to response copies only. Listing the chat must never trigger a download.
func describeInboxFile(m *models.ChatHistory, hasMetadata bool) {
	if m.Revoked || m.MediaType == hiddenForMe || m.MediaType == services.MediaViewOnce {
		m.MediaAvailable, m.MediaDownloadable, m.MediaRecoverable = false, false, false
		return
	}
	size := inboxCacheSize(m.MediaPath)
	m.MediaAvailable = size > 0
	m.MediaDownloadable = m.MediaAvailable || hasMetadata
	if !m.MediaAvailable {
		m.MediaPath = ""
	}
	describeMissingGroupDocument(m)
	if m.MediaType == "document" {
		m.MediaSize = size
	}
}

func inboxMediaError(err error) inboxMediaResult {
	switch {
	case errors.Is(err, context.DeadlineExceeded), errors.Is(err, context.Canceled):
		return inboxMediaResult{Status: http.StatusGatewayTimeout, Message: "Pengambilan media terlalu lama. Silakan coba lagi."}
	case strings.Contains(strings.ToLower(err.Error()), "belum terhubung"), strings.Contains(err.Error(), "belum tersambung"):
		return inboxMediaResult{Status: http.StatusServiceUnavailable, Message: "WhatsApp belum terhubung. Coba lagi setelah nomor online."}
	case errors.Is(err, whatsmeow.ErrMediaDownloadFailedWith404), errors.Is(err, whatsmeow.ErrMediaDownloadFailedWith410):
		return inboxMediaResult{Status: http.StatusGone, Message: "Media lama sudah tidak tersedia di WhatsApp."}
	default:
		return inboxMediaResult{Status: http.StatusBadGateway, Message: "Media belum berhasil diunduh. Silakan coba lagi."}
	}
}

// Called inside a shared flight. One operator closing a chat must not cancel
// another operator's download; the shared job has its own bounded lifetime.
func fetchInboxHistoricalMedia(agentID, messageID uint) inboxMediaResult {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	db := database.DB.WithContext(ctx)
	var message models.ChatHistory
	if err := db.Where("id = ? AND agent_id = ?", messageID, agentID).First(&message).Error; err != nil {
		return inboxMediaResult{Status: 404, Message: "Pesan tidak tersedia."}
	}
	if message.MediaType == services.MediaViewOnce || message.MediaType == hiddenForMe || message.Revoked {
		return inboxMediaResult{Status: 410, Message: "Media tidak tersedia."}
	}
	if inboxCacheSize(message.MediaPath) > 0 {
		return inboxMediaResult{Path: message.MediaPath}
	}
	if len(message.MediaMetadata) == 0 {
		return inboxMediaResult{Status: 404, Message: "Media tidak tersedia."}
	}
	// Cached files bypass this limit. Keep uncached network downloads bounded
	// when many operators open image-heavy histories at the same time.
	select {
	case historicalMediaSlots <- struct{}{}:
		defer func() { <-historicalMediaSlots }()
	case <-ctx.Done():
		return inboxMediaError(ctx.Err())
	}
	target := services.HistoricalMediaTarget{
		Sender:         message.Sender,
		MessageID:      message.WAMsgID,
		ParticipantJID: message.ParticipantJID,
		FromMe:         services.IsOutgoingHistoryMessage(message),
		Timestamp:      message.CreatedAt,
	}
	data, updatedMetadata, err := services.WA(agentID).DownloadHistoricalMediaWithRetry(ctx, message.MediaMetadata, target)
	if err != nil {
		// Avoid a refresh storm from many readers retrying the same failed file.
		result := db.Model(&message).Where("media_fetch_status <> ?", "failed").Update("media_fetch_status", "failed")
		if result.Error == nil && result.RowsAffected > 0 {
			publishInboxEvent(agentID, message.Sender, "media")
		}
		return inboxMediaError(err)
	}
	path := storeMedia(agentID, data, message.Mimetype, message.FileName)
	if path == "" {
		return inboxMediaResult{Status: 500, Message: "Media berhasil diambil tetapi gagal disimpan."}
	}
	updates := map[string]any{"media_path": path, "media_fetch_status": "available"}
	if len(updatedMetadata) > 0 {
		updates["media_metadata"] = updatedMetadata
	}
	result := db.Model(&message).Where("agent_id = ? AND COALESCE(revoked, false) = false AND media_type = ?", agentID, message.MediaType).
		Updates(updates)
	if result.Error != nil || result.RowsAffected == 0 {
		_ = os.Remove(path)
		if result.Error != nil {
			return inboxMediaResult{Status: 500, Message: "Media belum berhasil disimpan. Silakan coba lagi."}
		}
		return inboxMediaResult{Status: http.StatusGone, Message: "Media tidak tersedia."}
	}
	publishInboxEvent(agentID, message.Sender, "media")
	return inboxMediaResult{Path: path}
}
