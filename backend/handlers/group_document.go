// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"net/http"
	"regexp"
	"strings"
	"time"

	"gorm.io/gorm"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// Legacy group events kept just a one-line label, optionally prefixed by the
// author. The name is for display only. Never look up a file by this name.
var groupDocumentLabel = regexp.MustCompile(`^📄 ([^/\\\r\n]{1,240}\.[a-zA-Z0-9]{1,10})$`)

func groupDocumentName(m models.ChatHistory) string {
	if m.Revoked || !services.IsGroupJID(m.Sender) {
		return ""
	}
	switch m.MediaType {
	case "document":
		return m.FileName
	case "":
		text := strings.TrimSpace(m.Message)
		if services.IsOutgoingHistoryMessage(m) {
			text = strings.TrimSpace(m.Reply)
		} else if m.ParticipantName != "" {
			text = strings.TrimPrefix(text, m.ParticipantName+": ")
		}
		if match := groupDocumentLabel.FindStringSubmatch(text); match != nil {
			return match[1]
		}
	}
	return ""
}

func describeMissingGroupDocument(m *models.ChatHistory) {
	if m.MediaDownloadable || m.MediaPath != "" || len(m.MediaMetadata) != 0 {
		return
	}
	name := groupDocumentName(*m)
	if name == "" {
		return
	}
	m.MediaType, m.FileName = "document", name
	m.MediaRecoverable = m.WAMsgID != "" && (services.IsOutgoingHistoryMessage(*m) || m.ParticipantJID != "")
}

// A peer response may arrive after the HTTP request times out. Fill only the
// original stanza. Do not re-create a deleted row or generate another unread.
func restoreGroupDocument(agentID uint, m services.GroupMessageMeta) {
	if m.MediaType != "document" || len(m.MediaMetadata) == 0 || m.MessageID == "" || m.FileName == "" {
		return
	}
	var row models.ChatHistory
	db := database.DB.Model(&models.ChatHistory{}).
		Where("agent_id = ? AND sender = ? AND wa_msg_id = ?", agentID, m.GroupJID, m.MessageID).
		Where("COALESCE(revoked, false) = false AND COALESCE(media_type, '') IN ('', 'document')").
		Where("COALESCE(LENGTH(media_metadata), 0) = 0")
	if db.Session(&gorm.Session{}).Take(&row).Error != nil || groupDocumentName(row) != m.FileName || inboxCacheSize(row.MediaPath) > 0 ||
		services.IsOutgoingHistoryMessage(row) != m.FromMe {
		return
	}
	result := db.Where("id = ? AND COALESCE(media_path, '') = ?", row.ID, row.MediaPath).Updates(map[string]any{
		"media_type": "document", "media_metadata": m.MediaMetadata, "media_fetch_status": "pending",
		"file_name": m.FileName, "mimetype": m.Mimetype, "forwarded": m.Forwarded || row.Forwarded,
	})
	if result.Error == nil && result.RowsAffected == 1 {
		publishInboxEvent(agentID, m.GroupJID, "media")
	}
}

var groupDocumentSlots = make(chan struct{}, 2)

func requestGroupDocument(row models.ChatHistory) error {
	device := services.WA(row.AgentID)
	defer device.HoldAccount()()
	return device.RequestUnavailableMessage(row.Sender, row.WAMsgID, services.IsOutgoingHistoryMessage(row), row.ParticipantJID)
}

// Only reached on an explicit, authenticated download. The phone sends the
// envelope separately from the request acknowledgement. Also accept a history
// sync racing the response, always within the same account, group and stanza.
func recoverGroupDocument(agentID, messageID uint, request func(models.ChatHistory) error) inboxMediaResult {
	var row models.ChatHistory
	if database.DB.Where("id = ? AND agent_id = ?", messageID, agentID).Take(&row).Error != nil || groupDocumentName(row) == "" {
		return inboxMediaResult{Status: 404, Message: "Dokumen tidak tersedia."}
	}
	if inboxCacheSize(row.MediaPath) > 0 || len(row.MediaMetadata) > 0 {
		return inboxMediaResult{}
	}
	row.MediaPath = ""
	describeMissingGroupDocument(&row)
	if !row.MediaRecoverable {
		return inboxMediaResult{Status: 404, Message: "Dokumen tidak tersedia."}
	}
	select {
	case groupDocumentSlots <- struct{}{}:
		defer func() { <-groupDocumentSlots }()
	default:
		return inboxMediaResult{Status: http.StatusTooManyRequests, Message: "Dokumen lain sedang diambil. Coba lagi sebentar."}
	}
	if err := request(row); err != nil {
		return inboxMediaError(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 9*time.Second)
	defer cancel()
	for delay := 100 * time.Millisecond; ; delay = min(delay*2, time.Second) {
		select {
		case <-ctx.Done():
			return inboxMediaResult{Status: http.StatusGatewayTimeout, Message: "File belum diterima. Pastikan HP terhubung lalu coba lagi."}
		case <-time.After(delay):
		}
		var state struct {
			Revoked     bool
			MediaType   string
			MediaPath   string
			HasMetadata bool
		}
		if err := database.DB.WithContext(ctx).Model(&models.ChatHistory{}).
			Select("revoked, media_type, media_path, COALESCE(LENGTH(media_metadata), 0) > 0 AS has_metadata").
			Where("agent_id = ? AND id = ? AND sender = ? AND wa_msg_id = ?", agentID, messageID, row.Sender, row.WAMsgID).
			Take(&state).Error; err != nil || state.Revoked || (state.MediaType != "" && state.MediaType != "document") {
			return inboxMediaResult{Status: http.StatusGone, Message: "Dokumen tidak tersedia."}
		}
		if state.MediaType == "document" && (state.HasMetadata || inboxCacheSize(state.MediaPath) > 0) {
			return inboxMediaResult{}
		}
	}
}
