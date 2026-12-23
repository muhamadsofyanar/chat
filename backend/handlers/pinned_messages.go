// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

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

func SetInboxMessagesStarred(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Sender  string   `json:"sender"`
		IDs     []string `json:"message_ids"`
		Starred *bool    `json:"starred"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Starred == nil || len(req.IDs) == 0 {
		c.JSON(400, gin.H{"error": "Pilih pesan terlebih dahulu"})
		return
	}
	sender := services.NormalizeInboxSender(req.Sender)
	if sender == "" || services.IsWhatsAppServiceSender(sender) || (strings.Contains(req.Sender, "@") && !services.IsGroupJID(req.Sender)) {
		c.JSON(400, gin.H{"error": "Chat tidak valid"})
		return
	}
	seen := make(map[string]bool, len(req.IDs))
	for _, msgID := range req.IDs {
		if strings.TrimSpace(msgID) == "" || seen[msgID] {
			c.JSON(400, gin.H{"error": "Pilihan pesan tidak valid"})
			return
		}
		seen[msgID] = true
	}
	var rows []models.ChatHistory
	err := database.DB.WithContext(c.Request.Context()).Select("wa_msg_id", "participant_j_id", "media_type", "message", "reply", "from_human", "revoked", "delivery_status").
		Where("agent_id = ? AND sender = ? AND wa_msg_id IN ?", id, sender, req.IDs).Find(&rows).Error
	if err != nil {
		c.JSON(500, gin.H{"error": "Pesan belum dapat diperiksa"})
		return
	}
	if len(rows) != len(req.IDs) {
		c.JSON(404, gin.H{"error": "Sebagian pesan tidak ditemukan di chat ini"})
		return
	}
	for _, row := range rows {
		if !seen[row.WAMsgID] || !inboxMessageSent(row) || row.Revoked || row.MediaType == services.MediaViewOnce {
			c.JSON(409, gin.H{"error": "Sebagian pesan tidak bisa diberi bintang"})
			return
		}
		delete(seen, row.WAMsgID)
	}
	at, err := services.WA(id).SetMessagesStarred(c.Request.Context(), sender, rows, *req.Starred)
	if err != nil {
		c.JSON(502, gin.H{"error": "Bintang belum tersinkron. Periksa koneksi dan riwayat WhatsApp."})
		return
	}
	if err := OnWAMessageStar(id, services.MessageStarUpdate{Sender: sender, IDs: req.IDs, Starred: *req.Starred, ChangedAt: at}); err != nil {
		c.JSON(500, gin.H{"error": "Bintang di WhatsApp berubah. Status lokal belum tersimpan."})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

func OnWAMessageStar(id uint, update services.MessageStarUpdate) error {
	if id == 0 || update.Sender == "" || len(update.IDs) == 0 || update.ChangedAt.Year() < 2020 || update.ChangedAt.Year() > 2100 {
		return nil
	}
	result := database.DB.Model(&models.ChatHistory{}).
		Where("agent_id = ? AND sender = ? AND wa_msg_id IN ?", id, update.Sender, update.IDs).
		Where("COALESCE(revoked, false) = false AND COALESCE(media_type, '') NOT IN ('call','system','view_once')").
		Where("star_changed_at IS NULL OR star_changed_at < ? OR (star_changed_at = ? AND starred = ? AND ? = false)", update.ChangedAt, update.ChangedAt, true, update.Starred).
		Updates(map[string]any{"starred": update.Starred, "star_changed_at": update.ChangedAt})
	if result.Error == nil && result.RowsAffected > 0 {
		publishInboxEvent(id, update.Sender, "star")
	}
	return result.Error
}

func SetInboxChatRead(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Sender string    `json:"sender"`
		Read   *bool     `json:"read"`
		LastAt time.Time `json:"last_at"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Read == nil || req.LastAt.IsZero() {
		c.JSON(400, gin.H{"error": "Chat, waktu pesan, dan status baca wajib diisi"})
		return
	}
	sender := services.NormalizeInboxSender(req.Sender)
	if sender == "" || services.IsWhatsAppServiceSender(sender) || (strings.Contains(req.Sender, "@") && !services.IsGroupJID(req.Sender)) {
		c.JSON(400, gin.H{"error": "Chat tidak valid"})
		return
	}
	var state models.InboxReadState
	err := database.DB.WithContext(c.Request.Context()).Where("agent_id = ? AND sender = ?", id, sender).First(&state).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(404, gin.H{"error": "Chat tidak ditemukan"})
		return
	}
	if err != nil {
		c.JSON(500, gin.H{"error": "Status chat belum dapat diperiksa"})
		return
	}
	if state.LastMsgAt == nil || !state.LastMsgAt.Equal(req.LastAt) {
		c.JSON(409, gin.H{"error": "Daftar chat berubah. Periksa pesan terbaru."})
		return
	}
	at, err := services.WA(id).SetChatRead(c.Request.Context(), sender, *req.Read, *state.LastMsgAt)
	if err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp belum mengonfirmasi perubahan status baca."})
		return
	}
	if err := saveManualChatRead(state, *req.Read, at); err != nil {
		c.JSON(500, gin.H{"error": "Status baca di WhatsApp berubah. Inbox belum tersinkron."})
		return
	}
	c.JSON(200, gin.H{"data": gin.H{"sender": sender, "read": *req.Read}})
}

// Guard both the message position and the linked-device event clock. A new
// incoming message during the network call must keep its unread badge.
func saveManualChatRead(state models.InboxReadState, read bool, at time.Time) error {
	updates := map[string]any{
		"whats_app_state_at": inboxWAEventTime(at), "whats_app_synced": true,
		"whats_app_unread_count": gorm.Expr("CASE WHEN whats_app_unread_count > 0 THEN whats_app_unread_count ELSE 1 END"),
	}
	if read {
		updates["whats_app_unread_count"] = 0
		updates["last_read_at"] = state.LastMsgAt
	}
	result := database.DB.Model(&models.InboxReadState{}).
		Where("id = ? AND agent_id = ? AND sender = ? AND last_msg_at = ?", state.ID, state.AgentID, state.Sender, state.LastMsgAt).
		Where("whats_app_state_at IS NULL OR whats_app_state_at <= ?", inboxWAEventTime(at)).
		Updates(updates)
	if result.Error == nil && result.RowsAffected > 0 {
		publishInboxEvent(state.AgentID, state.Sender, "read")
	}
	return result.Error
}

// Pinning changes the WhatsApp chat, independently of starred or pinned messages.
func SetInboxChatPinned(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Sender string `json:"sender"`
		Pinned *bool  `json:"pinned"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Pinned == nil {
		c.JSON(400, gin.H{"error": "Chat dan status sematan wajib diisi"})
		return
	}
	sender := services.NormalizeInboxSender(req.Sender)
	if sender == "" || sender == "0" || sender == "16505361212" || (strings.Contains(req.Sender, "@") && !services.IsGroupJID(req.Sender)) {
		c.JSON(400, gin.H{"error": "Chat tidak valid"})
		return
	}
	var state models.InboxReadState
	db := database.DB.WithContext(c.Request.Context())
	err := db.Select("sender", "archived").Where("agent_id = ? AND sender = ?", id, sender).First(&state).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(404, gin.H{"error": "Chat tidak ditemukan"})
		return
	}
	if err != nil {
		c.JSON(500, gin.H{"error": "Status chat belum bisa dibaca"})
		return
	}
	if *req.Pinned && state.Archived {
		c.JSON(409, gin.H{"error": "Keluarkan chat dari arsip terlebih dahulu"})
		return
	}
	changedAt, err := services.WA(id).SetChatPinned(c.Request.Context(), sender, *req.Pinned)
	if err != nil {
		c.JSON(502, gin.H{"error": "Sematan belum dapat diubah di WhatsApp. Periksa koneksi dan batas sematan."})
		return
	}
	if err := OnWAChatPin(id, services.ChatPinUpdate{Sender: sender, Pinned: *req.Pinned, ChangedAt: changedAt}); err != nil {
		c.JSON(500, gin.H{"error": "Sematan di WhatsApp berubah. Status lokal belum tersimpan."})
		return
	}
	c.JSON(200, gin.H{"data": gin.H{"sender": sender, "pinned": *req.Pinned}})
}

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
		// WhatsApp automatically removes a pin on archive, even when the two
		// events arrive separately. Preserve a newer explicit re-pin.
		if update.Archived && !update.FromHistory && (state.PinChangedAt == nil || !state.PinChangedAt.After(update.ChangedAt)) {
			updates["pinned"], updates["pin_changed_at"] = false, update.ChangedAt
		}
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
		describeMissingGroupDocument(row)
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
