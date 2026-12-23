// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func apiActionMessage(c *gin.Context, agentID uint, rawTarget, messageID string) (models.ChatHistory, string, bool) {
	target, ok := normalizeAPIChatTarget(rawTarget)
	if !ok {
		c.JSON(400, gin.H{"error": "Tujuan percakapan tidak valid."})
		return models.ChatHistory{}, "", false
	}
	messageID = strings.TrimSpace(messageID)
	if messageID == "" || len(messageID) > 128 {
		c.JSON(400, gin.H{"error": "ID pesan tidak valid."})
		return models.ChatHistory{}, "", false
	}
	row, found := inboxActionMessage(c, agentID, target, messageID)
	if !found {
		return models.ChatHistory{}, "", false
	}
	return row, target, true
}

// APIReactMessage — POST /api/v1/messages/:message_id/reaction
func APIReactMessage(c *gin.Context) {
	agent := apiAgent(c)
	var req struct {
		To    string `json:"to"`
		Emoji string `json:"emoji"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Body JSON tidak valid."})
		return
	}
	req.Emoji = strings.TrimSpace(req.Emoji)
	if !services.ValidateReactionEmoji(req.Emoji) {
		c.JSON(400, gin.H{"error": "Emoji reaksi tidak valid."})
		return
	}
	row, target, ok := apiActionMessage(c, agent.ID, req.To, c.Param("message_id"))
	if !ok {
		return
	}
	if row.Revoked || !inboxMessageSent(row) {
		c.JSON(409, gin.H{"error": "Pesan ini tidak dapat diberi reaksi."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	if err := sendInboxReaction(agent.ID, target, row, req.Emoji); err != nil {
		c.JSON(502, gin.H{"error": "Reaksi gagal dikirim: " + err.Error()})
		return
	}
	now := time.Now().Truncate(time.Second)
	_ = OnWAMessageReaction(agent.ID, services.MessageReactionUpdate{
		Sender: target, WAMsgID: row.WAMsgID, Emoji: req.Emoji, Mine: true, Timestamp: now,
	})
	c.JSON(200, gin.H{"ok": true, "message_id": row.WAMsgID, "to": target, "emoji": req.Emoji})
}

// APIEditMessage — POST /api/v1/messages/:message_id/edit
func APIEditMessage(c *gin.Context) {
	agent := apiAgent(c)
	var req struct {
		To   string `json:"to"`
		Text string `json:"text"`
	}
	if c.ShouldBindJSON(&req) != nil || strings.TrimSpace(req.Text) == "" || len([]rune(req.Text)) > 65536 {
		c.JSON(400, gin.H{"error": "Field 'to' dan 'text' wajib diisi."})
		return
	}
	msgID := strings.TrimSpace(c.Param("message_id"))
	unlock := lockCanonicalWAMessage(agent.ID, msgID)
	defer unlock()
	row, target, ok := apiActionMessage(c, agent.ID, req.To, msgID)
	if !ok {
		return
	}
	if !editableInboxText(row, time.Now()) {
		c.JSON(409, gin.H{"error": "Hanya pesan teks terkirim kurang dari 15 menit lalu yang dapat diedit."})
		return
	}
	if row.Reply == req.Text {
		c.JSON(200, gin.H{"ok": true, "message_id": row.WAMsgID, "to": target, "text": req.Text})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	at, err := services.WA(agent.ID).EditInboxText(c.Request.Context(), row, req.Text)
	if err != nil {
		c.JSON(502, gin.H{"error": "Perubahan pesan belum terkonfirmasi oleh WhatsApp."})
		return
	}
	if err := OnWAMessageEdit(agent.ID, services.MessageEdit{Sender: target, ID: row.WAMsgID, FromMe: true, Text: req.Text, At: at}); err != nil {
		c.JSON(500, gin.H{"error": "Pesan berubah di WhatsApp tetapi gagal dicatat lokal."})
		return
	}
	c.JSON(200, gin.H{"ok": true, "message_id": row.WAMsgID, "to": target, "text": req.Text, "edited_at": at})
}

// APIRevokeMessage — POST /api/v1/messages/:message_id/revoke
func APIRevokeMessage(c *gin.Context) {
	agent := apiAgent(c)
	var req struct {
		To string `json:"to"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Body JSON tidak valid."})
		return
	}
	row, target, ok := apiActionMessage(c, agent.ID, req.To, c.Param("message_id"))
	if !ok {
		return
	}
	if !services.IsOutgoingHistoryMessage(row) || !inboxMessageSent(row) {
		c.JSON(409, gin.H{"error": "Hanya pesan terkirim dari nomor ini yang dapat ditarik."})
		return
	}
	if row.Revoked {
		c.JSON(200, gin.H{"ok": true, "message_id": row.WAMsgID, "to": target, "revoked": true})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	if err := revokeInboxMessage(agent.ID, target, row.WAMsgID); err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp belum menerima penghapusan pesan."})
		return
	}
	if err := database.DB.Model(&models.ChatHistory{}).Where("id = ? AND agent_id = ? AND sender = ?", row.ID, agent.ID, target).Update("revoked", true).Error; err != nil {
		c.JSON(500, gin.H{"error": "Pesan ditarik di WhatsApp tetapi gagal dicatat lokal."})
		return
	}
	logIfErr(services.InvalidateConversationMemory(database.DB, agent.ID, target), "gagal membatalkan memori pesan yang dicabut")
	inboxEvents.publish(agent.ID, target, "revoke", row.WAMsgID)
	dispatchRevokeWebhook(agent.ID, target, row.WAMsgID)
	c.JSON(200, gin.H{"ok": true, "message_id": row.WAMsgID, "to": target, "revoked": true})
}

// APIPinMessage — POST /api/v1/messages/:message_id/pin
func APIPinMessage(c *gin.Context) {
	agent := apiAgent(c)
	var req struct {
		To   string `json:"to"`
		Days *int   `json:"days"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Days == nil || (*req.Days != 0 && *req.Days != 1 && *req.Days != 7 && *req.Days != 30) {
		c.JSON(400, gin.H{"error": "Field 'to' dan 'days' (0, 1, 7, atau 30) wajib diisi."})
		return
	}
	row, target, ok := apiActionMessage(c, agent.ID, req.To, c.Param("message_id"))
	if !ok {
		return
	}
	if row.Revoked || row.MediaType == services.MediaViewOnce || !inboxMessageSent(row) || row.DeliveryStatus == "uncertain" {
		c.JSON(409, gin.H{"error": "Pesan ini tidak dapat disematkan."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	update, err := services.WA(agent.ID).SetMessagePinned(c.Request.Context(), row, uint32(*req.Days)*86400)
	if err != nil {
		c.JSON(502, gin.H{"error": "Sematan pesan belum terkonfirmasi oleh WhatsApp."})
		return
	}
	if err := OnWAMessagePin(agent.ID, update); err != nil {
		c.JSON(500, gin.H{"error": "Sematan berubah di WhatsApp tetapi gagal dicatat lokal."})
		return
	}
	c.JSON(200, gin.H{"ok": true, "message_id": row.WAMsgID, "to": target, "pinned": *req.Days > 0, "days": *req.Days})
}

// APIStarMessage — POST /api/v1/messages/:message_id/star
func APIStarMessage(c *gin.Context) {
	agent := apiAgent(c)
	var req struct {
		To      string `json:"to"`
		Starred *bool  `json:"starred"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Starred == nil {
		c.JSON(400, gin.H{"error": "Field 'to' dan 'starred' wajib diisi."})
		return
	}
	row, target, ok := apiActionMessage(c, agent.ID, req.To, c.Param("message_id"))
	if !ok {
		return
	}
	if row.Revoked || row.MediaType == services.MediaViewOnce || !inboxMessageSent(row) {
		c.JSON(409, gin.H{"error": "Pesan ini tidak dapat diberi bintang."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	at, err := services.WA(agent.ID).SetMessagesStarred(c.Request.Context(), target, []models.ChatHistory{row}, *req.Starred)
	if err != nil {
		c.JSON(502, gin.H{"error": "Status bintang belum tersinkron ke WhatsApp."})
		return
	}
	if err := OnWAMessageStar(agent.ID, services.MessageStarUpdate{Sender: target, IDs: []string{row.WAMsgID}, Starred: *req.Starred, ChangedAt: at}); err != nil {
		c.JSON(500, gin.H{"error": "Bintang berubah di WhatsApp tetapi gagal dicatat lokal."})
		return
	}
	c.JSON(200, gin.H{"ok": true, "message_id": row.WAMsgID, "to": target, "starred": *req.Starred})
}

// APIForwardMessage — POST /api/v1/messages/:message_id/forward
func APIForwardMessage(c *gin.Context) {
	agent := apiAgent(c)
	var req struct {
		From string `json:"from"`
		To   string `json:"to"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Body JSON tidak valid."})
		return
	}
	fromTarget, okFrom := normalizeAPIChatTarget(req.From)
	toTarget, okTo := normalizeAPIChatTarget(req.To)
	msgID := strings.TrimSpace(c.Param("message_id"))
	if !okFrom || !okTo || msgID == "" || fromTarget == toTarget {
		c.JSON(400, gin.H{"error": "Field 'from', 'to', dan message_id harus valid serta tujuan berbeda dari asal."})
		return
	}
	var source models.ChatHistory
	if database.DB.Where("agent_id = ? AND sender = ? AND wa_msg_id = ?", agent.ID, fromTarget, msgID).First(&source).Error != nil {
		c.JSON(404, gin.H{"error": "Pesan asal tidak ditemukan."})
		return
	}
	device := services.WA(agent.ID)
	key := strings.TrimSpace(c.GetHeader("Idempotency-Key"))
	gwReq, err := gateway.NewRequest(agent.ID, "forward", key, struct {
		From, To, MessageID string
	}{fromTarget, toTarget, msgID})
	if err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	sender := gateway.Sender{DB: database.DB, Account: agentAccount(agent), AgentID: agent.ID, Device: device}
	if r, found, err := sender.Lookup(gwReq); found || err != nil {
		if writeGatewayError(c, agent.ID, r, err) {
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "sent", "to": toTarget, "from": fromTarget, "message_id": r.MessageID})
		return
	}
	if !device.IsConnected() {
		c.JSON(409, gin.H{"error": services.ErrWAOffline.Error()})
		return
	}
	if err := device.CheckOutbound(toTarget, false); err != nil {
		c.JSON(409, gin.H{"error": err.Error()})
		return
	}
	out, err := prepareForward(agent.ID, toTarget, forwardRequest{Sender: fromTarget, ID: msgID, EditedAt: source.EditedAt})
	if err != nil {
		c.JSON(409, gin.H{"error": err.Error()})
		return
	}
	r, err := sender.Send(c.Request.Context(), gwReq, out)
	if !r.Replayed && r.MessageID != "" && (r.Status == "sent" || r.Status == "uncertain" || receiptRank(r.Status) > 0) {
		recordOutboundHistory(agent.ID, apiMessageReq{To: toTarget, Type: out.Type, Text: out.Text}, r, true)
	}
	if writeGatewayError(c, agent.ID, r, err) {
		return
	}
	c.JSON(200, gin.H{"status": "sent", "to": toTarget, "from": fromTarget, "message_id": r.MessageID})
}
