// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"go.mau.fi/whatsmeow/types"
	"gorm.io/gorm"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// normalizeAPIChatTarget accepts either a valid WhatsApp phone number or a valid @g.us group JID.
func normalizeAPIChatTarget(raw string) (string, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", false
	}
	if strings.Contains(raw, "@") {
		norm := services.NormalizeInboxSender(raw)
		if !services.IsGroupJID(norm) || norm != raw {
			return "", false
		}
		return norm, true
	}
	num := services.NormalizePhone(raw)
	if ok, _ := services.ValidatePhoneForWA(num); !ok || services.IsWhatsAppServiceSender(num) {
		return "", false
	}
	return num, true
}

// APISetChatRead — POST /api/v1/chats/:number/read
func APISetChatRead(c *gin.Context) {
	agent := apiAgent(c)
	target, ok := normalizeAPIChatTarget(c.Param("number"))
	if !ok {
		c.JSON(400, gin.H{"error": "Nomor atau JID grup tidak valid."})
		return
	}
	var req struct {
		Read *bool `json:"read"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Read == nil {
		c.JSON(400, gin.H{"error": "Field 'read' (boolean) wajib diisi."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	var state models.InboxReadState
	err := database.DB.WithContext(c.Request.Context()).Where("agent_id = ? AND sender = ?", agent.ID, target).First(&state).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(500, gin.H{"error": "Status chat belum dapat dibaca."})
		return
	}
	lastAt := time.Now()
	if state.LastMsgAt != nil && !state.LastMsgAt.IsZero() {
		lastAt = *state.LastMsgAt
	}
	at, err := services.WA(agent.ID).SetChatRead(c.Request.Context(), target, *req.Read, lastAt)
	if err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp belum mengonfirmasi perubahan status baca."})
		return
	}
	if state.ID != 0 && state.LastMsgAt != nil {
		_ = saveManualChatRead(state, *req.Read, at)
	}
	c.JSON(200, gin.H{"ok": true, "chat": target, "read": *req.Read})
}

// APIChatTyping — POST /api/v1/chats/:number/typing
func APIChatTyping(c *gin.Context) {
	agent := apiAgent(c)
	target, ok := normalizeAPIChatTarget(c.Param("number"))
	if !ok {
		c.JSON(400, gin.H{"error": "Nomor atau JID grup tidak valid."})
		return
	}
	var req struct {
		Active    *bool `json:"active"`
		Recording bool  `json:"recording"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Active == nil {
		c.JSON(400, gin.H{"error": "Field 'active' (boolean) wajib diisi."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	if err := services.WA(agent.ID).ChatActivityContext(c.Request.Context(), target, *req.Active, req.Recording); err != nil {
		c.JSON(502, gin.H{"error": "Gagal mengirim status mengetik."})
		return
	}
	c.JSON(200, gin.H{"ok": true, "chat": target, "active": *req.Active, "recording": req.Recording})
}

// APISetChatPinned — POST /api/v1/chats/:number/pin
func APISetChatPinned(c *gin.Context) {
	agent := apiAgent(c)
	target, ok := normalizeAPIChatTarget(c.Param("number"))
	if !ok {
		c.JSON(400, gin.H{"error": "Nomor atau JID grup tidak valid."})
		return
	}
	var req struct {
		Pinned *bool `json:"pinned"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Pinned == nil {
		c.JSON(400, gin.H{"error": "Field 'pinned' (boolean) wajib diisi."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	var state models.InboxReadState
	if database.DB.Select("archived").Where("agent_id = ? AND sender = ?", agent.ID, target).First(&state).Error == nil && *req.Pinned && state.Archived {
		c.JSON(409, gin.H{"error": "Keluarkan chat dari arsip terlebih dahulu sebelum menyematkan."})
		return
	}
	at, err := services.WA(agent.ID).SetChatPinned(c.Request.Context(), target, *req.Pinned)
	if err != nil {
		c.JSON(502, gin.H{"error": "Sematan chat belum terkonfirmasi oleh WhatsApp."})
		return
	}
	if err := OnWAChatPin(agent.ID, services.ChatPinUpdate{Sender: target, Pinned: *req.Pinned, ChangedAt: at}); err != nil {
		c.JSON(500, gin.H{"error": "Sematan berubah di WhatsApp tetapi gagal dicatat lokal."})
		return
	}
	c.JSON(200, gin.H{"ok": true, "chat": target, "pinned": *req.Pinned})
}

// APISetChatArchived — POST /api/v1/chats/:number/archive
func APISetChatArchived(c *gin.Context) {
	agent := apiAgent(c)
	target, ok := normalizeAPIChatTarget(c.Param("number"))
	if !ok {
		c.JSON(400, gin.H{"error": "Nomor atau JID grup tidak valid."})
		return
	}
	var req struct {
		Archived *bool `json:"archived"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Archived == nil {
		c.JSON(400, gin.H{"error": "Field 'archived' (boolean) wajib diisi."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	var jid types.JID
	if services.IsGroupJID(target) {
		parsed, err := types.ParseJID(target)
		if err != nil {
			c.JSON(400, gin.H{"error": "JID grup tidak valid."})
			return
		}
		jid = parsed
	} else {
		resolved, err := services.WA(agent.ID).ResolveLabelChatJID(c.Request.Context(), target)
		if err != nil {
			c.JSON(502, gin.H{"error": "Gagal menentukan JID chat."})
			return
		}
		jid = resolved
	}
	var state models.InboxReadState
	database.DB.Where("agent_id = ? AND sender = ?", agent.ID, target).First(&state)
	var lastAt time.Time
	if state.LastMsgAt != nil {
		lastAt = *state.LastMsgAt
	}
	if err := services.WA(agent.ID).SetChatArchived(c.Request.Context(), jid, *req.Archived, lastAt); err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp menolak perubahan arsip."})
		return
	}
	if err := OnWAChatArchive(agent.ID, services.ChatArchiveUpdate{Sender: target, Archived: *req.Archived, ChangedAt: time.Now()}); err != nil {
		c.JSON(500, gin.H{"error": "Status arsip berubah di WhatsApp tetapi gagal dicatat lokal."})
		return
	}
	c.JSON(200, gin.H{"ok": true, "chat": target, "archived": *req.Archived})
}

// APISetChatDisappearing — POST /api/v1/chats/:number/disappearing
func APISetChatDisappearing(c *gin.Context) {
	agent := apiAgent(c)
	target, ok := normalizeAPIChatTarget(c.Param("number"))
	if !ok {
		c.JSON(400, gin.H{"error": "Nomor atau JID grup tidak valid."})
		return
	}
	var req struct {
		Days *int `json:"days"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Days == nil || (*req.Days != 0 && *req.Days != 1 && *req.Days != 7 && *req.Days != 90) {
		c.JSON(400, gin.H{"error": "Field 'days' harus 0, 1, 7, atau 90."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 12*time.Second)
	defer cancel()
	if err := services.WA(agent.ID).SetInboxExpiry(ctx, target, *req.Days); err != nil {
		c.JSON(502, gin.H{"error": "Durasi pesan sementara belum terkonfirmasi oleh WhatsApp."})
		return
	}
	c.JSON(200, gin.H{"ok": true, "chat": target, "days": *req.Days})
}

// APIChatLabels — GET /api/v1/chats/:number/labels
func APIChatLabels(c *gin.Context) {
	agent := apiAgent(c)
	target, ok := normalizeAPIChatTarget(c.Param("number"))
	if !ok {
		c.JSON(400, gin.H{"error": "Nomor atau JID grup tidak valid."})
		return
	}
	var memberIDs []string
	database.DB.Model(&models.ChatLabel{}).Where("agent_id = ? AND sender = ?", agent.ID, target).Pluck("label_id", &memberIDs)
	member := make(map[string]bool, len(memberIDs))
	for _, labelID := range memberIDs {
		member[labelID] = true
	}
	data := labelResponseData(agent.ID)
	for i := range data {
		labelID, _ := data[i]["label_id"].(string)
		data[i]["member"] = member[labelID]
	}
	c.JSON(200, gin.H{"data": data})
}

// APISetChatLabel — POST /api/v1/chats/:number/labels
func APISetChatLabel(c *gin.Context) {
	agent := apiAgent(c)
	target, ok := normalizeAPIChatTarget(c.Param("number"))
	if !ok {
		c.JSON(400, gin.H{"error": "Nomor atau JID grup tidak valid."})
		return
	}
	var req struct {
		LabelID string `json:"label_id"`
		Labeled *bool  `json:"labeled"`
	}
	if c.ShouldBindJSON(&req) != nil || strings.TrimSpace(req.LabelID) == "" || req.Labeled == nil {
		c.JSON(400, gin.H{"error": "Field 'label_id' dan 'labeled' wajib diisi."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	capability := labelCapabilityData(c, agent.ID)
	if can, _ := capability["can_label"].(bool); !can {
		c.JSON(422, gin.H{"error": "Nomor ini belum mendukung label WhatsApp. Buat satu label dulu di HP lalu sinkronkan."})
		return
	}
	jid, err := labelTargetJID(c, agent.ID, target, strings.TrimSpace(req.LabelID))
	if err != nil {
		c.JSON(502, gin.H{"error": "JID chat tidak dapat ditentukan."})
		return
	}
	if err := services.WA(agent.ID).SetChatLabel(c.Request.Context(), jid, strings.TrimSpace(req.LabelID), *req.Labeled); err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp menolak perubahan label."})
		return
	}
	applyLocalChatLabel(agent.ID, target, jid, strings.TrimSpace(req.LabelID), *req.Labeled)
	c.JSON(200, gin.H{"ok": true, "chat": target, "label_id": strings.TrimSpace(req.LabelID), "labeled": *req.Labeled})
}
