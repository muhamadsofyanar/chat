// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"errors"
	"fmt"
	"net"
	"net/url"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

type handoffNotificationSettings struct {
	Enabled      bool   `json:"enabled"`
	Number       string `json:"number"`
	DashboardURL string `json:"dashboard_url"`
}

func normalizeCSNotificationNumber(raw string) (string, error) {
	number := services.NormalizePhone(raw)
	if valid, _ := services.ValidatePhoneForWA(number); !valid {
		return "", fmt.Errorf("Isi nomor WhatsApp CS dengan kode negara, misalnya +62812… atau +6581234567")
	}
	return number, nil
}

func normalizeHandoffInboxURL(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", nil
	}
	u, err := url.Parse(raw)
	if err != nil || len(raw) > 450 || (u.Scheme != "https" && u.Scheme != "http") || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return "", fmt.Errorf("Isi alamat dashboard lengkap tanpa parameter atau data login, misalnya https://chat.contoh.id/app")
	}
	host := strings.ToLower(strings.TrimSuffix(u.Hostname(), "."))
	ip := net.ParseIP(host)
	if host == "localhost" || strings.HasSuffix(host, ".localhost") || (ip != nil && (ip.IsLoopback() || ip.IsUnspecified())) {
		return "", fmt.Errorf("Alamat localhost tidak dapat dibuka dari HP CS. Gunakan alamat dashboard yang dapat diakses tim, atau kosongkan dulu")
	}
	if u.Path == "" || u.Path == "/" {
		u.Path = "/app"
	}
	return u.String(), nil
}

func handoffInboxLink(base string, agentID uint, sender string) string {
	u, err := url.Parse(base)
	if err != nil || u.Host == "" {
		return ""
	}
	q := url.Values{"tab": {"inbox"}, "agent": {strconv.FormatUint(uint64(agentID), 10)}, "sender": {sender}}
	u.RawQuery = q.Encode()
	return u.String()
}

// Operator destinations cannot be a linked assistant number: another bot
// receiving an internal alert could turn it into a fresh customer handoff.
func validateCSNotificationDestination(db *gorm.DB, number string) error {
	var agents []models.Agent
	if err := db.Select("number", "inbox_owner_number").Find(&agents).Error; err != nil {
		return err
	}
	for _, agent := range agents {
		for _, own := range []string{agent.Number, agent.InboxOwnerNumber} {
			if normalized, err := normalizeCSNotificationNumber(own); err == nil && number == normalized {
				return fmt.Errorf("Gunakan nomor CS khusus yang tidak ditautkan sebagai asisten ChatLoop")
			}
		}
	}
	return nil
}

func GetHandoffNotificationSettings(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var agent models.Agent
	if err := database.DB.First(&agent, id).Error; err != nil {
		c.JSON(500, gin.H{"error": "Pengaturan notifikasi belum bisa dimuat"})
		return
	}
	var latest models.HandoffNotification
	err := database.DB.Where("agent_id = ?", id).Order("id desc").First(&latest).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(500, gin.H{"error": "Status notifikasi belum bisa dimuat"})
		return
	}
	var latestNotice *models.HandoffNotification
	if err == nil {
		latestNotice = &latest
	}
	c.JSON(200, gin.H{"settings": handoffNotificationSettings{agent.HandoffNotifyEnabled, agent.HandoffNotifyNumber, agent.HandoffInboxURL}, "latest": latestNotice})
}

func SaveHandoffNotificationSettings(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req handoffNotificationSettings
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Pengaturan notifikasi tidak valid"})
		return
	}
	var err error
	if req.Enabled || strings.TrimSpace(req.Number) != "" {
		req.Number, err = normalizeCSNotificationNumber(req.Number)
		if err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
	}
	req.DashboardURL, err = normalizeHandoffInboxURL(req.DashboardURL)
	if err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	if req.Enabled {
		if err = validateCSNotificationDestination(database.DB, req.Number); err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
	}
	err = database.DB.Transaction(func(tx *gorm.DB) error {
		var agent models.Agent
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&agent, id).Error; err != nil {
			return err
		}
		cancelPending := !req.Enabled || agent.HandoffNotifyNumber != req.Number || agent.HandoffInboxURL != req.DashboardURL
		if err := tx.Model(&agent).Updates(map[string]any{"handoff_notify_enabled": req.Enabled, "handoff_notify_number": req.Number, "handoff_inbox_url": req.DashboardURL}).Error; err != nil {
			return err
		}
		// Do not forward already queued customer information to a new destination.
		if cancelPending {
			return tx.Model(&models.HandoffNotification{}).Where("agent_id = ? AND status IN ?", id, []string{"pending", "sending"}).Updates(map[string]any{"status": "cancelled", "next_attempt_at": nil, "last_error": "Pengaturan notifikasi berubah"}).Error
		}
		return nil
	})
	if err != nil {
		c.JSON(500, gin.H{"error": "Pengaturan notifikasi belum bisa disimpan"})
		return
	}
	c.JSON(200, gin.H{"settings": req})
}
