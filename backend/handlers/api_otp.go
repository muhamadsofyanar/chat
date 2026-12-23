// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"math"
	"math/big"
	"strconv"
	"strings"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// OTP lewat REST API: generate + kirim + verifikasi. Auth API key per-nomor.

const otpRequestCooldown = 60 * time.Second // jeda minimal antar-permintaan OTP ke satu nomor
const otpMaxAttempts = 5                    // batas percobaan verifikasi salah sebelum kode dibuang

// generateOTPCode membuat kode numerik acak (crypto/rand) sepanjang n digit.
func generateOTPCode(n int) (string, error) {
	value, err := rand.Int(rand.Reader, big.NewInt(int64(math.Pow10(n))))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%0*d", n, value), nil
}

var errOTPCooldown = errors.New("terlalu cepat meminta OTP")

// hashOTP menghasilkan hash kode yang di-salt dengan agent+nomor (disimpan di DB).
func hashOTP(agentID uint, number, code string) string {
	sum := sha256.Sum256([]byte(fmt.Sprintf("%d|%s|%s", agentID, number, code)))
	return hex.EncodeToString(sum[:])
}

// APIRequestOTP — POST /api/v1/otp/request
// Body: {"to","length"(4-8,def 6),"minutes"(1-30,def 5),"message"(opsional, pakai {code}/{minutes})}
func APIRequestOTP(c *gin.Context) {
	apiRequestOTPUsing(c, services.WA(apiAgent(c).ID))
}

func apiRequestOTPUsing(c *gin.Context, device apiSendDevice) {
	agent := apiAgent(c)
	var req struct {
		To      string `json:"to"`
		Length  int    `json:"length"`
		Minutes int    `json:"minutes"`
		Message string `json:"message"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Body JSON tidak valid."})
		return
	}
	to := services.NormalizePhone(req.To)
	if valid, _ := services.ValidatePhoneForWA(to); !valid {
		c.JSON(400, gin.H{"error": "Field 'to' harus nomor lengkap dengan kode negara (7–15 digit)."})
		return
	}
	length := req.Length
	if length < 4 || length > 8 {
		length = 6
	}
	minutes := req.Minutes
	if minutes < 1 || minutes > 30 {
		minutes = 5
	}

	req.To, req.Length, req.Minutes, req.Message = to, length, minutes, strings.TrimSpace(req.Message)
	request, err := gateway.NewRequest(agent.ID, otpPurpose, strings.TrimSpace(c.GetHeader("Idempotency-Key")), req)
	if err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	sender := gateway.Sender{DB: database.DB, Account: agentAccount(agent), AgentID: agent.ID, Device: device}
	ttl := time.Duration(minutes) * time.Minute
	respond := func(r gateway.Result, err error) {
		if errors.Is(err, errOTPCooldown) {
			c.JSON(429, gin.H{"error": "Terlalu cepat. Tunggu sebentar sebelum meminta OTP lagi."})
			return
		}
		if writeGatewayError(c, agent.ID, r, err) {
			return
		}
		remaining := max(0, int(math.Ceil(time.Until(r.CreatedAt.Add(ttl)).Seconds())))
		c.JSON(200, gin.H{"status": "sent", "to": to, "message_id": r.MessageID, "expires_in": remaining})
	}
	if r, found, err := sender.Lookup(request); found || err != nil {
		respond(r, err)
		return
	}
	if !device.IsConnected() {
		respond(gateway.Result{}, services.ErrWAOffline)
		return
	}
	if err := device.CheckOutbound(to, false); err != nil {
		respond(gateway.Result{}, err)
		return
	}
	code, err := generateOTPCode(length)
	if err != nil {
		c.JSON(503, gin.H{"error": "OTP belum bisa dibuat."})
		return
	}
	msg := strings.TrimSpace(req.Message)
	if msg == "" || !strings.Contains(msg, "{code}") {
		msg = fmt.Sprintf("Kode verifikasi kamu: %s\n\nBerlaku %d menit. Jangan bagikan kode ini ke siapa pun.", code, minutes)
	} else {
		msg = strings.ReplaceAll(msg, "{code}", code)
		msg = strings.ReplaceAll(msg, "{minutes}", strconv.Itoa(minutes))
	}
	// Serialize competing requests for the same number, including when two
	// different keys arrive together. No network call runs under this lock.
	var rec models.OTPCode
	result, err := sender.SendWithReservation(c.Request.Context(), request, services.Outbound{To: to, Type: "text", Text: msg}, func(tx *gorm.DB, delivery models.GatewayDelivery) error {
		created := delivery.CreatedAt
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Select("id").First(&models.Agent{}, agent.ID).Error; err != nil {
			return err
		}
		var recent int64
		if err := tx.Model(&models.OTPCode{}).Where("agent_id = ? AND number = ? AND created_at > ?", agent.ID, to, created.Add(-otpRequestCooldown)).Count(&recent).Error; err != nil {
			return err
		}
		if recent > 0 {
			return errOTPCooldown
		}
		if err := tx.Model(&models.OTPCode{}).Where("agent_id = ? AND number = ? AND used = ?", agent.ID, to, false).Update("used", true).Error; err != nil {
			return err
		}
		rec = models.OTPCode{AgentID: agent.ID, Number: to, CodeHash: hashOTP(agent.ID, to, code), CreatedAt: created, ExpiresAt: created.Add(ttl)}
		return tx.Create(&rec).Error
	})
	if err != nil && !errors.Is(err, gateway.ErrStore) && rec.ID != 0 && (result.MessageID == "" || result.Status == "failed") {
		// Only discard a challenge which is known not to have been sent.
		if e := database.DB.Where("id = ? AND agent_id = ?", rec.ID, agent.ID).Delete(&models.OTPCode{}).Error; e != nil {
			err = gateway.ErrStore
		}
	}
	respond(result, err)
}

// APIVerifyOTP — POST /api/v1/otp/verify  Body: {"to","code"}
// HTTP 200 untuk hasil verifikasi. Kegagalan penyimpanan memakai HTTP 503.
func APIVerifyOTP(c *gin.Context) {
	agent := apiAgent(c)
	var req struct {
		To   string `json:"to"`
		Code string `json:"code"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Body JSON tidak valid."})
		return
	}
	to := services.NormalizePhone(req.To)
	code := strings.TrimSpace(req.Code)
	if to == "" || code == "" {
		c.JSON(400, gin.H{"error": "Field 'to' dan 'code' wajib diisi."})
		return
	}

	var rec models.OTPCode
	err := database.DB.Where("agent_id = ? AND number = ? AND used = ?", agent.ID, to, false).
		Order("id desc").First(&rec).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(503, gin.H{"error": "Verifikasi OTP belum tersedia."})
		return
	}
	if errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(200, gin.H{"verified": false, "reason": "Tidak ada OTP aktif untuk nomor ini."})
		return
	}
	if time.Now().After(rec.ExpiresAt) {
		database.DB.Model(&rec).Update("used", true)
		c.JSON(200, gin.H{"verified": false, "reason": "OTP sudah kedaluwarsa."})
		return
	}
	if rec.Attempts >= otpMaxAttempts {
		database.DB.Model(&rec).Update("used", true)
		c.JSON(200, gin.H{"verified": false, "reason": "Terlalu banyak percobaan salah."})
		return
	}
	match := subtle.ConstantTimeCompare([]byte(rec.CodeHash), []byte(hashOTP(agent.ID, to, code))) == 1
	// A successful verification and its single-use claim must be indivisible.
	res := database.DB.Model(&models.OTPCode{}).
		Where("id = ? AND used = ? AND attempts < ? AND expires_at > ?", rec.ID, false, otpMaxAttempts, time.Now()).
		Updates(map[string]any{"attempts": gorm.Expr("attempts + 1"), "used": match})
	if res.Error != nil {
		c.JSON(503, gin.H{"error": "Verifikasi OTP belum tersedia."})
		return
	}
	if res.RowsAffected != 1 {
		c.JSON(200, gin.H{"verified": false, "reason": "OTP sudah tidak aktif."})
		return
	}
	if !match {
		c.JSON(200, gin.H{"verified": false, "reason": "Kode salah."})
		return
	}
	c.JSON(200, gin.H{"verified": true})
}
