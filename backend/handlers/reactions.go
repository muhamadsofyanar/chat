// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// OnWAMessageReaction menyimpan reaksi emoji WhatsApp (live maupun dari
// riwayat) agar daftar chat dan bubble percakapan selaras WhatsApp: reaksi
// menjadi aktivitas terakhir thread dan tampil sebagai chip di pesannya.
// Emoji kosong berarti reaksi dicabut.
func OnWAMessageReaction(agentID uint, update services.MessageReactionUpdate) error {
	sender := services.NormalizeInboxSender(update.Sender)
	target := strings.TrimSpace(update.WAMsgID)
	reactor := strings.TrimSpace(update.Reactor)
	if update.Mine {
		reactor = "me"
	}
	if agentID == 0 || sender == "" || target == "" || reactor == "" {
		return nil
	}
	emoji := strings.TrimSpace(update.Emoji)
	if emoji == "" {
		if err := database.DB.Where("agent_id = ? AND sender = ? AND wa_msg_id = ? AND reactor = ?", agentID, sender, target, reactor).
			Delete(&models.MessageReaction{}).Error; err != nil {
			return err
		}
	} else {
		row := models.MessageReaction{
			AgentID: agentID, Sender: sender, WAMsgID: target, Reactor: reactor,
			ReactorName: strings.TrimSpace(update.ReactorName), Emoji: emoji, CreatedAt: update.Timestamp,
		}
		if err := database.DB.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "agent_id"}, {Name: "wa_msg_id"}, {Name: "reactor"}},
			DoUpdates: clause.AssignmentColumns([]string{"sender", "reactor_name", "emoji", "created_at"}),
		}).Create(&row).Error; err != nil {
			return err
		}
	}
	// Reaksi adalah aktivitas thread terakhir di WhatsApp: majukan urutan
	// daftar dan segarkan UI.
	touchInboxLastMsg(agentID, sender, update.Timestamp)
	publishInboxEvent(agentID, sender, "reaction")
	if !update.FromHistory {
		dispatchReactionWebhook(agentID, update)
	}
	return nil
}

var sendInboxReaction = func(agentID uint, to string, row models.ChatHistory, emoji string) error {
	return services.WA(agentID).SendInboxReaction(to, row, emoji)
}

// SendInboxReaction mengirim atau mencabut (emoji kosong) reaksi emoji
// operator pada satu pesan, lalu mencatatnya lokal agar chip langsung tampil.
func SendInboxReaction(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	msgID := strings.TrimSpace(c.Param("msgId"))
	if msgID == "" {
		msgID = strings.TrimSpace(c.Param("cid"))
	}
	var req struct {
		To    string `json:"to"`
		Emoji string `json:"emoji"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || msgID == "" || req.To == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Tujuan dan ID pesan wajib diisi"})
		return
	}
	req.To = services.NormalizeInboxSender(req.To)
	if services.IsWhatsAppServiceSender(req.To) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Chat layanan WhatsApp hanya dapat dibaca"})
		return
	}
	req.Emoji = strings.TrimSpace(req.Emoji)
	if !services.ValidateReactionEmoji(req.Emoji) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Emoji reaksi tidak valid"})
		return
	}
	row, valid := inboxActionMessage(c, id, req.To, msgID)
	if !valid {
		return
	}
	if row.Revoked || !inboxMessageSent(row) {
		c.JSON(http.StatusConflict, gin.H{"error": "Pesan ini tidak dapat diberi reaksi"})
		return
	}
	if err := sendInboxReaction(id, req.To, row, req.Emoji); err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": err.Error()})
		return
	}
	// Catat lokal (idempoten terhadap gema perangkat): chip langsung tampil
	// tanpa menunggu event WhatsApp kembali.
	now := time.Now().Truncate(time.Second)
	if err := OnWAMessageReaction(id, services.MessageReactionUpdate{
		Sender: req.To, WAMsgID: msgID, Emoji: req.Emoji, Mine: true, Timestamp: now,
	}); err != nil {
		c.JSON(http.StatusOK, gin.H{"ok": true, "recorded": false, "emoji": req.Emoji, "warning": "Reaksi terkirim, tetapi Inbox belum berhasil mencatatnya"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"ok": true, "recorded": true, "emoji": req.Emoji})
}
