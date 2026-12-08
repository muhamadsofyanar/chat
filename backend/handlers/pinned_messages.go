// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"errors"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func OnWAChatPin(agentID uint, update services.ChatPinUpdate) error {
	sender := services.NormalizeInboxSender(update.Sender)
	if agentID == 0 || sender == "" || (!update.FromHistory && (update.ChangedAt.Year() < 2020 || update.ChangedAt.Year() > 2100)) {
		return nil
	}
	changed := false
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		var agent models.Agent
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Select("id").First(&agent, agentID).Error; err != nil {
			return err
		}
		var state models.InboxReadState
		err := tx.Where("agent_id = ? AND sender = ?", agentID, sender).First(&state).Error
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		if state.PinChangedAt != nil {
			if update.FromHistory || update.ChangedAt.Before(*state.PinChangedAt) || (update.ChangedAt.Equal(*state.PinChangedAt) && (!state.Pinned || update.Pinned)) {
				return nil
			}
		}
		if state.ID == 0 {
			seed := models.InboxReadState{AgentID: agentID, Sender: sender}
			if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&seed).Error; err != nil {
				return err
			}
		}
		// Do not replace read markers or message timestamps when pinning a chat.
		if err := tx.Model(&models.InboxReadState{}).Where("agent_id = ? AND sender = ?", agentID, sender).
			Updates(map[string]any{"pinned": update.Pinned, "pin_changed_at": update.ChangedAt}).Error; err != nil {
			return err
		}
		changed = true
		return nil
	})
	if err == nil && changed {
		publishInboxEvent(agentID, sender, "chat_pin")
	}
	return err
}

// OnWAChatArchive menerapkan status arsip dari WhatsApp dengan penjaga
// waktu yang sama seperti sematan: event lama tidak menimpa perubahan baru,
// dan riwayat hanya menabur status awal.
func OnWAChatArchive(agentID uint, update services.ChatArchiveUpdate) error {
	sender := services.NormalizeInboxSender(update.Sender)
	if agentID == 0 || sender == "" || (!update.FromHistory && (update.ChangedAt.Year() < 2020 || update.ChangedAt.Year() > 2100)) {
		return nil
	}
	changed := false
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		var agent models.Agent
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Select("id").First(&agent, agentID).Error; err != nil {
			return err
		}
		var state models.InboxReadState
		err := tx.Where("agent_id = ? AND sender = ?", agentID, sender).First(&state).Error
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		// Seed riwayat/store ditandai waktu epoch: seed berikutnya (snapshot
		// yang lebih baru) boleh mengoreksinya dua arah, tetapi tidak pernah
		// menimpa status dari event live atau aksi pengguna.
		seedOnly := state.ArchiveChangedAt != nil && !state.ArchiveChangedAt.After(time.Unix(1, 0))
		if state.ArchiveChangedAt != nil && !seedOnly {
			if update.FromHistory || update.ChangedAt.Before(*state.ArchiveChangedAt) {
				return nil
			}
		}
		if state.ID == 0 {
			seed := models.InboxReadState{AgentID: agentID, Sender: sender}
			if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&seed).Error; err != nil {
				return err
			}
		}
		updates := map[string]any{"archived": update.Archived}
		if !update.FromHistory {
			updates["archive_changed_at"] = update.ChangedAt
			// Event live asli/aksi pengguna membuktikan percakapan masih
			// ada; snapshot full-sync hanya membuktikan bendera arsipnya.
			if !update.FromFullSync {
				updates["last_history_seen_at"] = time.Now()
			}
		} else if state.ArchiveChangedAt == nil {
			epoch := time.Unix(0, 0)
			updates["archive_changed_at"] = epoch
		}
		if err := tx.Model(&models.InboxReadState{}).Where("agent_id = ? AND sender = ?", agentID, sender).
			Updates(updates).Error; err != nil {
			return err
		}
		changed = true
		return nil
	})
	if err == nil && changed {
		publishInboxEvent(agentID, sender, "chat_archive")
	}
	return err
}

// OnWAChatDeleted menerapkan penghapusan chat dari perangkat lain: thread
// keluar dari daftar Inbox seperti di WhatsApp. Riwayat lokal tidak ikut
// dihapus (data CRM tetap aman); state dibuat ulang otomatis bila kontak
// mengirim pesan lagi.
func OnWAChatDeleted(agentID uint, rawSender string) error {
	sender := services.NormalizeInboxSender(rawSender)
	if agentID == 0 || sender == "" {
		return nil
	}
	result := database.DB.Where("agent_id = ? AND sender = ?", agentID, sender).Delete(&models.InboxReadState{})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected > 0 {
		publishInboxEvent(agentID, sender, "delete")
	}
	return nil
}

func OnWAMessagePin(agentID uint, update services.MessagePinUpdate) error {
	sender := services.NormalizeInboxSender(update.Sender)
	messageID := strings.TrimSpace(update.MessageID)
	if agentID == 0 || sender == "" || (messageID == "" && !update.ActionOnly) || len(messageID) > 128 || update.ChangedAt.Year() < 2020 || update.ChangedAt.Year() > 2100 {
		return nil
	}
	changed := false
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		// The parent row also serializes the first insert across sync workers.
		var agent models.Agent
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Select("id").First(&agent, agentID).Error; err != nil {
			return err
		}
		var existing models.PinnedMessage
		// Older group handling could render a key-distribution packet as "Pesan
		// grup" before the pin payload with the same stanza ID arrived. Remove
		// only that proven protocol action, never an original pinned message.
		if eventID := strings.TrimSpace(update.EventMessageID); eventID != "" && eventID != messageID && services.IsGroupJID(sender) {
			result := tx.Where("agent_id = ? AND sender = ? AND wa_msg_id = ? AND COALESCE(media_type, '') = '' AND (message = ? OR message LIKE ? OR reply = ?)", agentID, sender, eventID, "Pesan grup", "%: Pesan grup", "Pesan grup").Delete(&models.ChatHistory{})
			if result.Error != nil {
				return result.Error
			}
			changed = result.RowsAffected > 0
		}
		activityChanged, err := storeGroupPinActivity(tx, agentID, update)
		if err != nil {
			return err
		}
		changed = changed || activityChanged
		if update.ActionOnly {
			return nil
		}
		err = tx.Where("agent_id = ? AND sender = ? AND message_id = ?", agentID, sender, messageID).First(&existing).Error
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		ms := update.ChangedAt.UnixMilli()
		if existing.ID != 0 {
			if ms < existing.ChangedAtMS || (ms == existing.ChangedAtMS && !existing.Pinned) {
				return nil
			}
			if ms == existing.ChangedAtMS && update.Pinned {
				// An equally old packet cannot erase known expiry information.
				if existing.ExpiresAt != nil || update.ExpiresAt == nil {
					return nil
				}
			}
		}
		existing.AgentID, existing.Sender, existing.MessageID = agentID, sender, messageID
		existing.Pinned, existing.ChangedAtMS = update.Pinned, ms
		existing.PinnedAt, existing.ExpiresAt = update.ChangedAt, update.ExpiresAt
		if !update.Pinned {
			existing.ExpiresAt = nil
		}
		if err := tx.Save(&existing).Error; err != nil {
			return err
		}
		changed = true
		return nil
	})
	if err == nil && changed {
		publishInboxEvent(agentID, sender, "pin")
	}
	return err
}

// Activity history and current pin state are separate: replaying an older action
// may fill the timeline, but must never resurrect an unpinned/expired message.
func storeGroupPinActivity(tx *gorm.DB, agentID uint, update services.MessagePinUpdate) (bool, error) {
	sender := services.NormalizeInboxSender(update.Sender)
	eventID := strings.TrimSpace(update.EventMessageID)
	if !services.IsGroupJID(sender) || eventID == "" || len(eventID) > 64 || eventID == update.MessageID {
		return false, nil
	}
	var existing models.ChatHistory
	err := tx.Where("agent_id = ? AND sender = ? AND wa_msg_id = ?", agentID, sender, eventID).First(&existing).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return false, err
	}
	// Never replace ordinary content with a protocol event sharing an opaque ID.
	if existing.ID != 0 {
		return false, nil
	}
	actor := services.GroupParticipantName(update.ActorName, "")
	if update.ActorFromMe {
		actor = "Anda"
	}
	label := actor
	if label == "" {
		label = "Seseorang"
	}
	action := " menyematkan pesan"
	if !update.Pinned {
		action = " melepas sematan pesan"
	}
	row := models.ChatHistory{AgentID: agentID, Sender: sender, WAMsgID: eventID,
		ParticipantJID: update.ActorJID, ParticipantName: actor, FromHuman: update.ActorFromMe,
		Message: label + action, MediaType: "system", ReplyTo: update.MessageID,
		DeliveryStatus: "sent", CreatedAt: update.ChangedAt}
	if err := tx.Create(&row).Error; err != nil {
		return false, err
	}
	return true, nil
}

type pinnedMessageView struct {
	MessageID string              `json:"message_id"`
	PinnedAt  time.Time           `json:"pinned_at"`
	ExpiresAt *time.Time          `json:"expires_at"`
	Message   *models.ChatHistory `json:"message"`
}

func ListPinnedMessages(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	sender := services.NormalizeInboxSender(c.Query("sender"))
	if sender == "" {
		c.JSON(400, gin.H{"error": "Pilih percakapan terlebih dahulu"})
		return
	}
	db := database.DB.WithContext(c.Request.Context())
	var pins []models.PinnedMessage
	if err := db.Where("agent_id = ? AND sender = ? AND pinned = ? AND (expires_at IS NULL OR expires_at > ?)", id, sender, true, time.Now()).Order("changed_at_ms DESC, id DESC").Limit(100).Find(&pins).Error; err != nil {
		c.JSON(500, gin.H{"error": "Pesan tersemat belum bisa dimuat"})
		return
	}
	ids := make([]string, 0, len(pins))
	for _, pin := range pins {
		ids = append(ids, pin.MessageID)
	}
	rows := []models.ChatHistory{}
	metadata := map[uint]bool{}
	if len(ids) > 0 {
		if err := db.Omit("MediaMetadata").Where("agent_id = ? AND sender = ? AND wa_msg_id IN ?", id, sender, ids).Find(&rows).Error; err != nil {
			c.JSON(500, gin.H{"error": "Isi pesan tersemat belum bisa dimuat"})
			return
		}
		var available []uint
		if err := db.Model(&models.ChatHistory{}).Where("agent_id = ? AND sender = ? AND wa_msg_id IN ? AND media_metadata IS NOT NULL AND LENGTH(media_metadata) > 0", id, sender, ids).Pluck("id", &available).Error; err != nil {
			c.JSON(500, gin.H{"error": "Media tersemat belum bisa diperiksa"})
			return
		}
		for _, id := range available {
			metadata[id] = true
		}
	}
	messages := map[string]*models.ChatHistory{}
	for i := range rows {
		row := &rows[i]
		row.MediaAvailable = strings.TrimSpace(row.MediaPath) != ""
		row.MediaDownloadable = row.MediaAvailable || metadata[row.ID]
		row.MediaMetadata = nil
		messages[row.WAMsgID] = row
	}
	views := make([]pinnedMessageView, 0, len(pins))
	for _, pin := range pins {
		message := messages[pin.MessageID]
		// Revoke hides the pin too; never resurrect deleted content as a preview.
		if message != nil && message.Revoked {
			continue
		}
		views = append(views, pinnedMessageView{MessageID: pin.MessageID, PinnedAt: pin.PinnedAt, ExpiresAt: pin.ExpiresAt, Message: message})
	}
	c.JSON(200, gin.H{"data": views, "sender": sender, "media_token": issueMediaToken(currentTenantID(c), id)})
}
