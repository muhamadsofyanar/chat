// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

//go:embed openapi_v1.json
var openAPIV1JSON []byte

// APIListLabels — GET /api/v1/labels
func APIListLabels(c *gin.Context) {
	agent := apiAgent(c)
	c.JSON(200, gin.H{"data": labelResponseData(agent.ID)})
}

// APICreateLabel — POST /api/v1/labels
func APICreateLabel(c *gin.Context) {
	agent := apiAgent(c)
	var req struct {
		Name  string `json:"name"`
		Color int    `json:"color"`
	}
	if c.ShouldBindJSON(&req) != nil || strings.TrimSpace(req.Name) == "" || utf8.RuneCountInString(strings.TrimSpace(req.Name)) > 40 {
		c.JSON(400, gin.H{"error": "Nama label wajib diisi (maksimal 40 karakter)."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	name := strings.TrimSpace(req.Name)
	labelID, err := services.WA(agent.ID).CreateWhatsAppLabel(c.Request.Context(), name, req.Color)
	if err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp menolak pembuatan label."})
		return
	}
	row := models.Label{AgentID: agent.ID, LabelID: labelID, Name: name, Color: req.Color}
	database.DB.Where(models.Label{AgentID: agent.ID, LabelID: labelID}).FirstOrCreate(&row)
	c.JSON(200, gin.H{"data": gin.H{"label_id": labelID, "name": row.Name, "color": row.Color, "count": 0}})
}

// APISyncLabels — POST /api/v1/labels/sync
func APISyncLabels(c *gin.Context) {
	agent := apiAgent(c)
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	labels, contacts, err := services.WA(agent.ID).SyncLabels(c.Request.Context())
	if err != nil {
		c.JSON(502, gin.H{"error": "Sinkronisasi label gagal."})
		return
	}
	tx := database.DB.Begin()
	if tx.Error != nil {
		c.JSON(500, gin.H{"error": "Gagal memulai penyimpanan label."})
		return
	}
	fail := func() {
		tx.Rollback()
		c.JSON(500, gin.H{"error": "Gagal menyimpan hasil sinkronisasi label."})
	}
	if err := tx.Where("agent_id = ?", agent.ID).Delete(&models.ChatLabel{}).Error; err != nil {
		fail()
		return
	}
	if err := tx.Where("agent_id = ?", agent.ID).Delete(&models.Label{}).Error; err != nil {
		fail()
		return
	}
	labelRows := make([]models.Label, 0, len(labels))
	for _, label := range labels {
		labelRows = append(labelRows, models.Label{AgentID: agent.ID, LabelID: label.LabelID, Name: label.Name, Color: label.Color})
	}
	if len(labelRows) > 0 {
		if err := tx.CreateInBatches(labelRows, 100).Error; err != nil {
			fail()
			return
		}
	}
	contactRows := make([]models.ChatLabel, 0, len(contacts))
	for _, contact := range contacts {
		contactRows = append(contactRows, models.ChatLabel{AgentID: agent.ID, LabelID: contact.LabelID, Sender: contact.Number, ChatJID: contact.JID})
	}
	if len(contactRows) > 0 {
		if err := tx.CreateInBatches(contactRows, 200).Error; err != nil {
			fail()
			return
		}
	}
	if err := tx.Commit().Error; err != nil {
		c.JSON(500, gin.H{"error": "Gagal menyelesaikan penyimpanan label."})
		return
	}
	c.JSON(200, gin.H{
		"data":      labelResponseData(agent.ID),
		"synced_at": time.Now(),
		"labels":    len(labelRows),
		"contacts":  len(contactRows),
	})
}

// APIListBlocklist — GET /api/v1/blocklist
func APIListBlocklist(c *gin.Context) {
	agent := apiAgent(c)
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	entries, err := services.WA(agent.ID).InboxBlocklist(c.Request.Context())
	if err != nil {
		c.JSON(502, gin.H{"error": "Daftar blokir belum dapat dimuat."})
		return
	}
	addBlockedContactNames(database.DB.WithContext(c.Request.Context()), agent.ID, entries)
	c.JSON(200, gin.H{"data": entries})
}

// APISetBlocklist — POST /api/v1/blocklist
func APISetBlocklist(c *gin.Context) {
	agent := apiAgent(c)
	var req struct {
		Number  string `json:"number"`
		Key     string `json:"key"`
		Blocked *bool  `json:"blocked"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Blocked == nil {
		c.JSON(400, gin.H{"error": "Field 'blocked' serta 'number' atau 'key' wajib diisi."})
		return
	}
	req.Number = strings.TrimSpace(req.Number)
	req.Key = strings.TrimSpace(req.Key)
	if (req.Number == "") == (req.Key == "") || (req.Key != "" && (*req.Blocked || len(req.Key) != 32)) {
		c.JSON(400, gin.H{"error": "Berikan salah satu 'number' atau 'key' yang valid."})
		return
	}
	number := ""
	if req.Number != "" {
		number = services.NormalizePhone(req.Number)
		if ok, _ := services.ValidatePhoneForWA(number); !ok || services.IsWhatsAppServiceSender(number) {
			c.JSON(400, gin.H{"error": "Nomor tujuan tidak valid."})
			return
		}
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	err := services.WA(agent.ID).SetInboxBlocked(c.Request.Context(), number, req.Key, *req.Blocked)
	if errors.Is(err, services.ErrBlockMissing) {
		c.JSON(409, gin.H{"error": "Nomor tidak ditemukan pada daftar blokir atau tidak dapat diblokir."})
		return
	}
	if err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp belum mengonfirmasi perubahan daftar blokir."})
		return
	}
	OnWAInboxBlocklist(agent.ID)
	c.JSON(200, gin.H{"ok": true, "number": number, "blocked": *req.Blocked})
}

// APIListCalls — GET /api/v1/calls?filter=&page=&per_page=
func APIListCalls(c *gin.Context) {
	agent := apiAgent(c)
	p := parseAPIPage(c, 50, 200)
	q := database.DB.WithContext(c.Request.Context()).Model(&models.ChatHistory{}).
		Where("agent_id = ? AND media_type = 'call' AND call_log IS NOT NULL AND COALESCE(revoked,false) = false", agent.ID)
	if strings.EqualFold(strings.TrimSpace(c.Query("filter")), "missed") {
		q = q.Where("call_log LIKE ?", `%"status":"missed"%`)
	}
	var total int64
	q.Count(&total)
	var rows []models.ChatHistory
	q.Select("id", "sender", "call_log", "created_at").Order("created_at DESC, id DESC").Offset(p.Offset).Limit(p.PerPage).Find(&rows)
	list := make([]gin.H, 0, len(rows))
	for _, row := range rows {
		if row.Call != nil {
			list = append(list, gin.H{
				"id": row.ID, "sender": row.Sender, "kind": row.Call.Kind,
				"status": row.Call.Status, "incoming": row.Call.Incoming,
				"duration_seconds": row.Call.DurationSeconds, "at": row.CreatedAt,
			})
		}
	}
	c.JSON(200, gin.H{"data": list, "meta": apiPageMeta(p, total)})
}

// APIRejectCall — POST /api/v1/calls/:call_id/reject
func APIRejectCall(c *gin.Context) {
	agent := apiAgent(c)
	callID := strings.TrimSpace(c.Param("call_id"))
	if callID == "" || len(callID) > 128 {
		c.JSON(400, gin.H{"error": "call_id tidak valid."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	caller, err := services.WA(agent.ID).RejectLiveCall(c.Request.Context(), callID)
	if errors.Is(err, services.ErrCallNotActive) {
		c.JSON(404, gin.H{"error": err.Error()})
		return
	}
	if err != nil {
		c.JSON(502, gin.H{"error": "Gagal menolak panggilan."})
		return
	}
	c.JSON(200, gin.H{"ok": true, "call_id": callID, "from": caller})
}

// APIOpenAPISpec — GET /api/v1/openapi.json
func APIOpenAPISpec(c *gin.Context) {
	baseURL := "/api/v1"
	if host := strings.TrimSpace(c.Request.Host); host != "" {
		scheme := "http"
		if c.Request.TLS != nil || strings.EqualFold(c.GetHeader("X-Forwarded-Proto"), "https") {
			scheme = "https"
		}
		baseURL = scheme + "://" + host + "/api/v1"
	}
	var doc map[string]any
	if err := json.Unmarshal(openAPIV1JSON, &doc); err != nil {
		c.JSON(500, gin.H{"error": "Spesifikasi OpenAPI tidak tersedia."})
		return
	}
	if servers, ok := doc["servers"].([]any); ok && len(servers) > 0 {
		if first, ok := servers[0].(map[string]any); ok {
			first["url"] = baseURL
		}
	}
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", "  ")
	if err := enc.Encode(doc); err != nil {
		c.JSON(500, gin.H{"error": "Spesifikasi OpenAPI tidak tersedia."})
		return
	}
	c.Data(200, "application/json; charset=utf-8", buf.Bytes())
}
