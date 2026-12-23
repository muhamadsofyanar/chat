// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/phone"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

// Manajemen API key & webhook per-nomor (dipakai dashboard, autentikasi JWT).

// generateToken menghasilkan token acak aman (hex). Dipakai untuk API key & webhook secret.
func generateToken(nbytes int) string {
	b := make([]byte, nbytes)
	rand.Read(b) // crypto/rand fails closed on this Go version.
	return hex.EncodeToString(b)
}

// A 192-bit random key only needs a one-way verifier. The digest and four
// display characters fit the existing 80-byte indexed column.
const apiKeyHashPrefix = "sha256:"

func storedAPIKey(key string) string {
	return apiKeyHashPrefix + gateway.Digest([]byte(key)) + ":" + key[max(0, len(key)-4):]
}

// Omit SQL parameters from logs for lookups of legacy keys and webhook writes.
func integrationDB(c *gin.Context) *gorm.DB {
	return database.DB.Session(&gorm.Session{Context: c.Request.Context(), Logger: logger.Discard})
}

func integrationAgent(c *gin.Context) (uint, bool) {
	c.Header("Cache-Control", "no-store")
	if !isTenantAdmin(c) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Akses khusus admin"})
		return 0, false
	}
	return resolveAgent(c)
}

// keyHint menampilkan sebagian kecil token untuk identifikasi tanpa membocorkannya.
func keyHint(k string) string {
	if len(k) <= 10 {
		return ""
	}
	if strings.HasPrefix(k, apiKeyHashPrefix) {
		return "wai_…" + k[len(k)-4:]
	}
	return k[:6] + "…" + k[len(k)-4:]
}

// GetAPISettings — GET /agents/:id/api  (status key & webhook, tersamar)
func GetAPISettings(c *gin.Context) {
	id, ok := integrationAgent(c)
	if !ok {
		return
	}
	var a models.Agent
	if database.DB.First(&a, id).Error != nil {
		c.JSON(404, gin.H{"error": "Agent tidak ditemukan"})
		return
	}
	c.JSON(200, gin.H{"data": gin.H{
		"allowed":             tenantPlanAllows(currentTenantID(c), featAPI),
		"connected":           services.WA(id).IsConnected(),
		"has_key":             a.APIKey != "",
		"key_hint":            keyHint(a.APIKey),
		"webhook_url":         a.WebhookURL,
		"webhook_events":      webhookSelection(a.WebhookEvents),
		"has_webhook_secret":  a.WebhookSecret != "",
		"webhook_secret_hint": keyHint(a.WebhookSecret),
	}})
}

// RotateAPIKey — POST /agents/:id/api/key  (buat/putar ulang; plaintext dikembalikan SEKALI)
func RotateAPIKey(c *gin.Context) {
	id, ok := integrationAgent(c)
	if !ok {
		return
	}
	if !tenantPlanAllows(currentTenantID(c), featAPI) {
		c.JSON(403, gin.H{"error": planFeatureMessage})
		return
	}
	key := "wai_" + generateToken(24)
	q := integrationDB(c).Model(&models.Agent{}).Where("id = ?", id)
	// A stale "create" screen must never replace another admin's new key.
	if c.GetHeader("If-None-Match") == "*" {
		q = q.Where("api_key IS NULL OR api_key = ''")
	}
	result := q.Update("api_key", storedAPIKey(key))
	if result.Error != nil {
		c.JSON(500, gin.H{"error": "Gagal membuat API key"})
		return
	}
	if result.RowsAffected != 1 {
		c.JSON(http.StatusPreconditionFailed, gin.H{"error": "Kunci API sudah berubah. Periksa kembali."})
		return
	}
	c.JSON(200, gin.H{"api_key": key, "note": "Simpan sekarang — key hanya ditampilkan sekali."})
}

// RevokeAPIKey — DELETE /agents/:id/api/key
func RevokeAPIKey(c *gin.Context) {
	id, ok := integrationAgent(c)
	if !ok {
		return
	}
	if err := database.DB.Model(&models.Agent{}).Where("id = ?", id).Update("api_key", "").Error; err != nil {
		c.JSON(500, gin.H{"error": "Gagal mencabut API key"})
		return
	}
	c.JSON(200, gin.H{"status": "revoked"})
}

// SaveWebhook — PUT /agents/:id/api/webhook  Body: {"webhook_url":"https://..."}
func SaveWebhook(c *gin.Context) {
	id, ok := integrationAgent(c)
	if !ok {
		return
	}
	var req struct {
		WebhookURL *string   `json:"webhook_url"`
		Events     *[]string `json:"webhook_events"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.WebhookURL == nil {
		c.JSON(400, gin.H{"error": "Format data tidak valid"})
		return
	}
	target := strings.TrimSpace(*req.WebhookURL)
	if target != "" {
		u, err := url.Parse(target)
		if err != nil || u.Scheme != "https" || u.User != nil || u.Hostname() == "" || strings.Contains(target, "#") {
			c.JSON(400, gin.H{"error": "Gunakan URL HTTPS publik tanpa kredensial atau fragmen."})
			return
		}
		if err := isSafeRemoteURL(c.Request.Context(), target); err != nil {
			c.JSON(400, gin.H{"error": "URL webhook tidak valid: " + err.Error()})
			return
		}
	}
	updates := map[string]any{"webhook_url": target}
	if req.Events != nil {
		events, err := encodeWebhookEvents(*req.Events)
		if err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		updates["webhook_events"] = events
	}
	// Pastikan ada secret untuk tanda tangan HMAC saat webhook diaktifkan pertama kali.
	secretNew := ""
	if target != "" {
		var a models.Agent
		if err := integrationDB(c).Select("webhook_url", "webhook_secret").First(&a, id).Error; err != nil {
			c.JSON(500, gin.H{"error": "Pengaturan webhook belum bisa dibaca."})
			return
		}
		// Saat webhook baru diaktifkan (termasuk setelah sempat nonaktif), buat secret
		// baru dan tampilkan sekali agar user pasti pernah menerima plaintext-nya.
		if a.WebhookSecret == "" || strings.TrimSpace(a.WebhookURL) == "" {
			secretNew = "whsec_" + generateToken(20)
			updates["webhook_secret"] = secretNew
		}
	}
	if err := integrationDB(c).Model(&models.Agent{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		c.JSON(500, gin.H{"error": "Webhook belum bisa disimpan"})
		return
	}
	resp := gin.H{"status": "saved", "webhook_url": target}
	if secretNew != "" {
		resp["webhook_secret"] = secretNew
		resp["note"] = "Simpan secret ini — dipakai untuk verifikasi tanda tangan X-Signature."
	}
	c.JSON(200, resp)
}

// RotateWebhookSecret — POST /agents/:id/api/webhook-secret
func RotateWebhookSecret(c *gin.Context) {
	id, ok := integrationAgent(c)
	if !ok {
		return
	}
	secret := "whsec_" + generateToken(20)
	if err := integrationDB(c).Model(&models.Agent{}).Where("id = ?", id).Update("webhook_secret", secret).Error; err != nil {
		c.JSON(500, gin.H{"error": "Secret webhook belum bisa diperbarui"})
		return
	}
	c.JSON(200, gin.H{"webhook_secret": secret, "note": "Simpan sekarang — secret hanya ditampilkan sekali."})
}

// TestAPIMessage — POST /agents/:id/api/test-message
// Uji jalur pengiriman yang sama dengan REST API publik (tanpa mengekspos API key ke browser).
// Body: {"to":"628...","text":"..."} — type default text.
func TestAPIMessage(c *gin.Context) {
	id, ok := integrationAgent(c)
	if !ok {
		return
	}
	if !tenantPlanAllows(currentTenantID(c), featAPI) {
		c.JSON(403, gin.H{"error": planFeatureMessage})
		return
	}
	var agent models.Agent
	if database.DB.First(&agent, id).Error != nil {
		c.JSON(404, gin.H{"error": "Agent tidak ditemukan"})
		return
	}
	if strings.TrimSpace(agent.APIKey) == "" {
		c.JSON(400, gin.H{"error": "Buat API key terlebih dahulu sebelum uji kirim."})
		return
	}
	if !services.WA(id).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung. Hubungkan dulu di Dashboard."})
		return
	}
	var req struct {
		To   string `json:"to"`
		Text string `json:"text"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Format data tidak valid"})
		return
	}
	to := services.NormalizePhone(strings.TrimSpace(req.To))
	if valid, _ := phone.Validate(to); !valid {
		c.JSON(400, gin.H{"error": "Gunakan nomor dengan kode negara, 7–15 digit."})
		return
	}
	text := strings.TrimSpace(req.Text)
	if text == "" {
		text = "Uji REST API ChatLoop — pesan ini dikirim dari dashboard."
	}
	reqMsg := apiMessageReq{To: to, Type: "text", Text: text}
	sender := gateway.Sender{DB: database.DB, Account: agentAccount(agent), AgentID: id, Device: services.WA(id)}
	r, err := sender.Send(c.Request.Context(), gateway.Request{}, services.Outbound{To: to, Type: "text", Text: text})
	writeAPIResult(c, id, reqMsg, r, err)
}

// TestWebhook mengirim event contoh bertanda tangan agar user dapat memvalidasi endpointnya dari dashboard.
func TestWebhook(c *gin.Context) {
	id, ok := integrationAgent(c)
	if !ok {
		return
	}
	var agent models.Agent
	if database.DB.First(&agent, id).Error != nil || strings.TrimSpace(agent.WebhookURL) == "" {
		c.JSON(400, gin.H{"error": "Simpan URL webhook terlebih dahulu."})
		return
	}
	body, _ := json.Marshal(gin.H{
		"event": "webhook.test", "agent_id": agent.ID, "number": agent.Number,
		"timestamp": time.Now().Unix(), "message": "Webhook ChatLoop berhasil terhubung.",
	})
	row, err := createWebhookDelivery(agent, "webhook.test", body, 0)
	if err != nil {
		c.JSON(503, gin.H{"error": "Pengujian webhook belum bisa dicatat."})
		return
	}
	if err := sendWebhookAttempt(c.Request.Context(), webhookClient, &row); err != nil {
		c.JSON(503, gin.H{"error": "Hasil uji belum dapat dicatat. Periksa riwayat webhook."})
		return
	}
	if row.Status != "delivered" {
		c.JSON(502, gin.H{"error": row.LastError, "delivery_id": row.DeliveryID})
		return
	}
	c.JSON(200, gin.H{"status": "delivered", "http_status": row.HTTPStatus, "delivery_id": row.DeliveryID})
}
