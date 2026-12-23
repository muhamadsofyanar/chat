// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"io"
	"net/http"
	neturl "net/url"
	"strconv"
	"strings"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// ── REST API publik (autentikasi API key per-nomor) ─────────────────────────
//
// Base: /api/v1  (header: Authorization: Bearer <api_key>)
//   POST /messages  kirim pesan teks/media
//   POST /check     cek nomor terdaftar di WhatsApp
//   GET  /status    status koneksi nomor

const apiAgentKey = "api_agent"

// extractAPIKey membaca token dari "Authorization: Bearer", header X-API-Key, atau query ?token=.
func extractAPIKey(c *gin.Context) string {
	if h := strings.TrimSpace(c.GetHeader("Authorization")); h != "" {
		if len(h) > 7 && strings.EqualFold(h[:7], "bearer ") {
			return strings.TrimSpace(h[7:])
		}
		return h
	}
	if k := strings.TrimSpace(c.GetHeader("X-API-Key")); k != "" {
		return k
	}
	return strings.TrimSpace(c.Query("token"))
}

// APIKeyMiddleware mengautentikasi request lewat API key per-nomor, lalu menaruh agent
// pemilik key di context. Menolak bila key salah atau paket tak mengizinkan.
func APIKeyMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		key := extractAPIKey(c)
		if key == "" {
			c.AbortWithStatusJSON(401, gin.H{"error": "API key tidak ada. Sertakan header 'Authorization: Bearer <token>'."})
			return
		}
		// Keep legacy integrations working until their next rotation. Compare
		// exactly even with case-insensitive SQL collations, and never treat
		// the stored digest itself as a bearer credential.
		var agent models.Agent
		verifier := storedAPIKey(key)
		err := integrationDB(c).Where("api_key IN ?", []string{verifier, key}).First(&agent).Error
		expected := key
		if strings.HasPrefix(agent.APIKey, apiKeyHashPrefix) {
			expected = verifier
		}
		if err != nil || agent.APIKey == "" || subtle.ConstantTimeCompare([]byte(agent.APIKey), []byte(expected)) != 1 {
			c.AbortWithStatusJSON(401, gin.H{"error": "API key tidak valid."})
			return
		}
		if !tenantPlanAllows(agent.TenantID, featAPI) {
			c.AbortWithStatusJSON(403, gin.H{"error": planFeatureMessage})
			return
		}
		if ok, wait := apiRateLimitAllow(agent.ID); !ok {
			c.Header("Retry-After", strconv.Itoa(wait))
			c.AbortWithStatusJSON(429, gin.H{"error": "Terlalu banyak permintaan. Coba lagi sebentar."})
			return
		}
		device := services.WA(agent.ID)
		defer device.HoldAccount()()
		if account := device.Account(); account != "" && account != agentAccount(agent) {
			c.AbortWithStatusJSON(409, gin.H{"error": services.ErrWAAccountChanged.Error()})
			return
		}
		c.Set(apiAgentKey, agent)
		c.Next()
	}
}

func apiAgent(c *gin.Context) models.Agent {
	v, _ := c.Get(apiAgentKey)
	a, _ := v.(models.Agent)
	return a
}

func APISendMessage(c *gin.Context) { handleAPIMessage(c, "") }

// APIMessageStatus never exposes the body, destination or another device's deliveries.
func APIMessageStatus(c *gin.Context) {
	id := strings.TrimSpace(c.Param("message_id"))
	c.Header("Cache-Control", "no-store")
	if id == "" || len(id) > 64 {
		c.JSON(404, gin.H{"error": "ID pengiriman tidak ditemukan."})
		return
	}
	agent := apiAgent(c)
	status, err := gateway.Status(database.DB, agent.ID, agentAccount(agent), id)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(404, gin.H{"error": "ID pengiriman tidak ditemukan."})
		return
	}
	if err != nil {
		c.JSON(503, gin.H{"error": "Status pengiriman belum dapat dibaca."})
		return
	}
	c.JSON(200, gin.H{"message_id": id, "status": status})
}

// APICheckNumber — POST /api/v1/check  Body: {"numbers":["628...","08..."]}
func APICheckNumber(c *gin.Context) {
	agent := apiAgent(c)
	var req struct {
		Numbers []string `json:"numbers"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || len(req.Numbers) == 0 {
		c.JSON(400, gin.H{"error": "Field 'numbers' (daftar nomor) wajib diisi."})
		return
	}
	if len(req.Numbers) > 100 {
		c.JSON(400, gin.H{"error": "Maksimal 100 nomor per permintaan."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	res, err := services.WA(agent.ID).CheckNumbers(req.Numbers)
	if err != nil {
		c.JSON(502, gin.H{"error": "Gagal cek nomor: " + err.Error()})
		return
	}
	c.JSON(200, gin.H{"data": res})
}

// APIStatus — GET /api/v1/status
func APIStatus(c *gin.Context) {
	agent := apiAgent(c)
	c.JSON(200, gin.H{
		"agent_id":  agent.ID,
		"number":    agent.Number,
		"name":      agent.Name,
		"connected": services.WA(agent.ID).IsConnected(),
		"status":    services.WA(agent.ID).GetStatus(),
		"health":    services.WA(agent.ID).DeviceHealth(),
	})
}

// ── Util unduh media aman ────────────────────────────────────────────────────

func checkRemoteURL(u *neturl.URL) error {
	if u == nil || u.Hostname() == "" || u.User != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return fmt.Errorf("gunakan URL HTTP atau HTTPS publik tanpa kredensial")
	}
	return nil
}

func isSafeRemoteURL(ctx context.Context, raw string) error {
	u, err := neturl.Parse(strings.TrimSpace(raw))
	if err != nil {
		return fmt.Errorf("URL tidak valid")
	}
	if err := checkRemoteURL(u); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	_, err = services.PublicHost(ctx, u.Hostname())
	return err
}

var remoteMediaClient = &http.Client{
	Timeout:   30 * time.Second,
	Transport: services.PublicHTTPTransport(30 * time.Second),
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) >= 5 {
			return fmt.Errorf("terlalu banyak pengalihan media")
		}
		return checkRemoteURL(req.URL)
	},
}

// Media downloads use the caller's deadline and the same size limit as uploads.
func fetchRemoteMedia(ctx context.Context, url string) ([]byte, string, error) {
	limit := mediaBytesLimit()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil || checkRemoteURL(req.URL) != nil {
		return nil, "", fmt.Errorf("URL media tidak valid")
	}
	resp, err := remoteMediaClient.Do(req)
	if err != nil {
		return nil, "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, "", fmt.Errorf("URL membalas status %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return nil, "", err
	}
	if int64(len(data)) > limit {
		return nil, "", fmt.Errorf("media melebihi batas %d MB", limit>>20)
	}
	mimetype := resp.Header.Get("Content-Type")
	if mimetype == "" {
		mimetype = http.DetectContentType(data)
	}
	if i := strings.IndexByte(mimetype, ';'); i > 0 {
		mimetype = strings.TrimSpace(mimetype[:i])
	}
	return data, mimetype, nil
}
