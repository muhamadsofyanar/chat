// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"errors"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func GetNumberStatus(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	m := services.WA(id)
	number, name := m.GetInfo()
	qr, pairCode, pairError, ttl := "", "", "", 0
	if workspacePermissions(c).Connect {
		qr, pairCode, pairError, ttl = m.GetQR(), m.GetPairCode(), m.GetPairError(), m.GetQRTTL()
	}
	c.JSON(200, gin.H{
		"status":     m.GetStatus(),
		"inbox_sync": m.InboxStateSyncStatus(),
		"qr":         qr,
		"qr_ttl":     ttl,
		"pair_code":  pairCode,
		"pair_error": pairError,
		"number":     number,
		"name":       name,
	})
}

// ConnectPairingNumber menyambungkan nomor lewat kode pairing (alternatif QR).
func ConnectPairingNumber(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Phone string `json:"phone"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Format data tidak valid"})
		return
	}
	phone := services.NormalizePhone(req.Phone)
	if valid, _ := services.ValidatePhoneForWA(phone); !valid {
		c.JSON(400, gin.H{"error": "Masukkan nomor WhatsApp yang valid, lengkap dengan kode negara."})
		return
	}
	var a models.Agent
	database.DB.First(&a, id)
	status, err := services.WA(id).ConnectPairing(a.DeviceJID, phone)
	if err != nil {
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}
	logCSActivity(c, id, "", "connect", "Meminta kode penautan WhatsApp")
	c.JSON(200, gin.H{"status": status})
}

func ConnectNumber(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	// Sesi WA selalu diizinkan — instalasi internal tanpa langganan.
	var a models.Agent
	database.DB.First(&a, id)
	status, err := services.WA(id).Connect(a.DeviceJID)
	if err != nil {
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}
	logCSActivity(c, id, "", "connect", "Memulai koneksi WhatsApp")
	c.JSON(200, gin.H{"status": status})
}

// CheckNumbersOnWA memvalidasi apakah nomor-nomor benar terdaftar di WhatsApp (pra-blast).
func CheckNumbersOnWA(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Numbers []string `json:"numbers"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || len(req.Numbers) == 0 {
		c.JSON(400, gin.H{"error": "Daftar nomor wajib diisi"})
		return
	}
	if len(req.Numbers) > 1000 {
		c.JSON(400, gin.H{"error": "Maksimal 1000 nomor per pengecekan"})
		return
	}
	if !services.WA(id).IsConnected() {
		c.JSON(400, gin.H{"error": "WhatsApp belum tersambung"})
		return
	}
	result, err := services.WA(id).CheckOnWhatsApp(req.Numbers)
	if err != nil {
		c.JSON(502, gin.H{"error": err.Error()})
		return
	}
	registered := make([]string, 0, len(result))
	notRegistered := make([]string, 0)
	for num, isIn := range result {
		if isIn {
			registered = append(registered, num)
		} else {
			notRegistered = append(notRegistered, num)
		}
	}
	c.JSON(200, gin.H{"data": gin.H{
		"results":          result,
		"registered":       registered,
		"not_registered":   notRegistered,
		"total":            len(result),
		"registered_count": len(registered),
	}})
}

// LogoutNumber memutus & menghapus sesi WhatsApp agent, lalu mengosongkan device tersimpan
// supaya tidak auto-reconnect ke sesi lama. Untuk menyambung lagi perlu scan QR.
func LogoutNumber(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var a models.Agent
	if database.DB.First(&a, id).Error != nil {
		c.JSON(503, gin.H{"error": "Identitas WhatsApp belum bisa dibaca."})
		return
	}
	if err := services.WA(id).Logout(); err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp belum berhasil diputus. Coba lagi."})
		return
	}
	if err := clearDisconnectedAgent(a); err != nil {
		if errors.Is(err, services.ErrWAAccountChanged) {
			c.JSON(409, gin.H{"error": services.ErrWAAccountChanged.Error()})
		} else {
			c.JSON(503, gin.H{"error": "WhatsApp terputus tetapi status belum bisa disimpan."})
		}
		return
	}
	logCSActivity(c, id, "", "disconnect", "Memutus koneksi WhatsApp")
	c.JSON(200, gin.H{"status": "disconnected"})
}

// Read back the identity under a row lock. A link can finish while waiting for
// the WhatsApp logout acknowledgement. Older installs also have SQL NULLs in
// inbox_owner_number, which do not compare equal to an empty Go string.
func clearDisconnectedAgent(before models.Agent) error {
	return database.DB.Transaction(func(tx *gorm.DB) error {
		var stored models.Agent
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Select("ID", "Number", "DeviceJID", "InboxOwnerNumber").First(&stored, before.ID).Error; err != nil {
			return err
		}
		if stored.DeviceJID != before.DeviceJID || stored.Number != before.Number || stored.InboxOwnerNumber != before.InboxOwnerNumber {
			return services.ErrWAAccountChanged
		}
		return tx.Model(&stored).Select("Number", "DeviceJID", "InboxOwnerNumber").Updates(models.Agent{InboxOwnerNumber: agentAccount(stored)}).Error
	})
}
