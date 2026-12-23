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

// A correction must not pass through OnWAMessage a second time. That would
// increment unread, run workflows, or even confirm an order twice.
func OnWAMessageEdit(agentID uint, m services.MessageEdit) error {
	if m.ID == "" || m.Sender == "" || strings.TrimSpace(m.Text) == "" || m.At.IsZero() {
		return nil
	}
	changed := false
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		var row models.ChatHistory
		err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Omit("MediaMetadata", "MediaText").Where("agent_id = ? AND sender = ? AND wa_msg_id = ?", agentID, m.Sender, m.ID).First(&row).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		if row.WAMsgID != m.ID || row.Sender != m.Sender || row.Revoked || row.Message == otpPlaceholder || row.Reply == otpPlaceholder || row.MediaType != "" || services.IsOutgoingHistoryMessage(row) != m.FromMe || row.EditedAt != nil && !m.At.After(*row.EditedAt) || m.At.Before(row.CreatedAt.Truncate(time.Second)) {
			return nil
		}
		if services.IsGroupJID(m.Sender) && !m.FromMe {
			if row.ParticipantJID == "" || row.ParticipantJID != m.Participant && row.ParticipantJID != m.ParticipantAlt {
				return nil
			}
			m.Text = services.FormatGroupInboxText(m.Text, row.ParticipantName, "")
		}
		col := "message"
		if m.FromMe {
			col = "reply"
		}
		updates := map[string]any{col: m.Text, "edited_at": m.At}
		if m.FromMe && row.LinkPreviewDisabled && services.FirstInboxLink(row.Reply) != services.FirstInboxLink(m.Text) {
			updates["link_preview_disabled"] = false
		}
		res := tx.Model(&row).Where("COALESCE(revoked,false) = false AND (edited_at IS NULL OR edited_at < ?)", m.At).Updates(updates)
		if res.Error != nil || res.RowsAffected == 0 {
			return res.Error
		}
		changed = true
		return services.InvalidateConversationMemory(tx, agentID, m.Sender)
	})
	if err == nil && changed {
		inboxEvents.publish(agentID, m.Sender, "edited", m.ID)
		dispatchEditWebhook(agentID, m)
	}
	return err
}

// Re-read the canonical parts once the burst has drained, then fence all
// outbound effects against later edits, revokes and account changes.
func refreshEditedInput(id uint, sender string, in *services.IncomingMessage) func() bool {
	valid := func() bool { return true }
	if !in.MessagePrelogged || in.MediaType != "" || database.DB == nil {
		return valid
	}
	ids := in.WAMsgIDs
	if len(ids) == 0 && in.WAMsgID != "" {
		ids = []string{in.WAMsgID}
	}
	if len(ids) == 0 {
		return valid
	}
	var rows []models.ChatHistory
	query := func() *gorm.DB {
		return database.DB.Model(&models.ChatHistory{}).Where("agent_id=? AND sender=? AND wa_msg_id IN ?", id, sender, ids)
	}
	if query().Select("id", "message", "wa_msg_id", "edited_at", "revoked").Find(&rows).Error != nil {
		return func() bool { return false }
	}
	if len(rows) == 0 {
		return valid
	}
	hasEdit := false
	parts := make(map[string]string, len(rows))
	for _, row := range rows {
		if row.Revoked {
			return func() bool { return false }
		}
		parts[row.WAMsgID] = row.Message
		if row.EditedAt != nil {
			hasEdit = true
		}
	}
	if hasEdit {
		var texts []string
		for _, key := range ids {
			if s := strings.TrimSpace(parts[key]); s != "" {
				texts = append(texts, s)
			}
		}
		in.Text = strings.Join(texts, "\n")
		in.ActionID = ""
	}
	return func() bool {
		// Compare per stanza, not just the latest edit time across a burst.
		if !hasEdit {
			var n int64
			return query().Where("COALESCE(revoked,false)=false AND edited_at IS NULL").Count(&n).Error == nil && n == int64(len(rows))
		}
		var current []models.ChatHistory
		if query().Select("id", "wa_msg_id", "message", "revoked").Find(&current).Error != nil || len(current) != len(rows) {
			return false
		}
		for _, row := range current {
			if value, ok := parts[row.WAMsgID]; !ok || row.Revoked || value != row.Message {
				return false
			}
		}
		return true
	}
}

func changeTarget(c *gin.Context, id uint, raw string) (models.ChatHistory, bool) {
	sender := services.NormalizeInboxSender(raw)
	if sender == "" || services.IsWhatsAppServiceSender(sender) {
		c.JSON(400, gin.H{"error": "Chat tidak valid"})
		return models.ChatHistory{}, false
	}
	row, ok := inboxActionMessage(c, id, sender, c.Param("cid"))
	if !ok {
		return row, false
	}
	if row.Revoked || row.MediaType == services.MediaViewOnce || !inboxMessageSent(row) || row.DeliveryStatus == "uncertain" {
		c.JSON(409, gin.H{"error": "Pesan ini tidak dapat diubah"})
		return row, false
	}
	return row, true
}

func editableInboxText(row models.ChatHistory, now time.Time) bool {
	age := now.Sub(row.CreatedAt)
	return row.FromHuman && row.Reply != otpPlaceholder && strings.TrimSpace(row.Reply) != "" && services.IsOutgoingHistoryMessage(row) && row.MediaType == "" && !row.Revoked && inboxMessageSent(row) && age >= 0 && age < 15*time.Minute
}

func EditInboxMessage(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		To       string `json:"to"`
		Text     string `json:"text"`
		Original string `json:"original"`
	}
	if c.ShouldBindJSON(&req) != nil || strings.TrimSpace(req.Text) == "" || len([]rune(req.Text)) > 65536 {
		c.JSON(400, gin.H{"error": "Teks pengganti tidak valid"})
		return
	}
	unlock := lockCanonicalWAMessage(id, c.Param("cid"))
	defer unlock()
	row, ok := changeTarget(c, id, req.To)
	if !ok {
		return
	}
	if !editableInboxText(row, time.Now()) {
		c.JSON(409, gin.H{"error": "Hanya teks manual yang dikirim kurang dari 15 menit lalu yang bisa diedit"})
		return
	}
	if row.Reply != req.Original {
		c.JSON(409, gin.H{"error": "Pesan sudah berubah. Muat ulang chat."})
		return
	}
	if row.Reply == req.Text {
		c.JSON(200, gin.H{"ok": true})
		return
	}
	if !services.WA(id).IsConnected() {
		c.JSON(503, gin.H{"error": "WhatsApp belum tersambung"})
		return
	}
	if !claimConversationForReply(c, id, row.Sender) {
		return
	}
	at, err := services.WA(id).EditInboxText(c.Request.Context(), row, req.Text)
	if err != nil {
		c.JSON(502, gin.H{"error": "Perubahan belum terkonfirmasi. Periksa WhatsApp sebelum mencoba lagi."})
		return
	}
	if err := OnWAMessageEdit(id, services.MessageEdit{Sender: row.Sender, ID: row.WAMsgID, FromMe: true, Text: req.Text, At: at}); err != nil {
		c.JSON(500, gin.H{"error": "Pesan berubah di WhatsApp. Muat ulang riwayat."})
		return
	}
	logCSActivity(c, id, row.Sender, "edit", row.WAMsgID)
	c.JSON(200, gin.H{"ok": true, "edited_at": at})
}

func PinInboxMessage(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		To   string `json:"to"`
		Days *int   `json:"days"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Days == nil || (*req.Days != 0 && *req.Days != 1 && *req.Days != 7 && *req.Days != 30) {
		c.JSON(400, gin.H{"error": "Pilih durasi sematan"})
		return
	}
	row, ok := changeTarget(c, id, req.To)
	if !ok {
		return
	}
	update, err := services.WA(id).SetMessagePinned(c.Request.Context(), row, uint32(*req.Days)*86400)
	if err != nil {
		c.JSON(502, gin.H{"error": "Sematan belum terkonfirmasi. Periksa koneksi dan izin WhatsApp."})
		return
	}
	if err := OnWAMessagePin(id, update); err != nil {
		c.JSON(500, gin.H{"error": "Sematan WhatsApp berubah. Muat ulang chat."})
		return
	}
	logCSActivity(c, id, row.Sender, "pin_message", row.WAMsgID)
	c.JSON(200, gin.H{"ok": true})
}
