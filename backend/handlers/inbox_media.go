// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"context"
	"errors"
	"net/http"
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

type inboxMediaResult struct {
	Path    string
	Status  int
	Message string
}

func inboxMediaError(err error) inboxMediaResult {
	switch {
	case errors.Is(err, context.DeadlineExceeded), errors.Is(err, context.Canceled):
		return inboxMediaResult{Status: http.StatusGatewayTimeout, Message: "Pengambilan media terlalu lama. Silakan coba lagi."}
	case strings.Contains(strings.ToLower(err.Error()), "belum terhubung"):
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
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	db := database.DB.WithContext(ctx)
	var message models.ChatHistory
	if err := db.Where("id = ? AND agent_id = ?", messageID, agentID).First(&message).Error; err != nil {
		return inboxMediaResult{Status: 404, Message: "Pesan tidak tersedia."}
	}
	if message.MediaPath != "" {
		return inboxMediaResult{Path: message.MediaPath}
	}
	// Cached files bypass this limit. Keep uncached network downloads bounded
	// when many operators open image-heavy histories at the same time.
	select {
	case historicalMediaSlots <- struct{}{}:
		defer func() { <-historicalMediaSlots }()
	case <-ctx.Done():
		return inboxMediaError(ctx.Err())
	}
	data, err := services.WA(agentID).DownloadHistoricalMedia(ctx, message.MediaMetadata)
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
	if err := db.Model(&message).Updates(map[string]any{"media_path": path, "media_fetch_status": "available"}).Error; err != nil {
		return inboxMediaResult{Status: 500, Message: "Media belum berhasil disimpan. Silakan coba lagi."}
	}
	publishInboxEvent(agentID, message.Sender, "media")
	return inboxMediaResult{Path: path}
}
