// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"

	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

const webhookRetryWindow = 24 * time.Hour
const webhookRetention = 7 * 24 * time.Hour
const webhookChanged = "Konfigurasi webhook atau akun WhatsApp berubah."

func hookTargetHash(a models.Agent) string {
	return gateway.Digest([]byte(fmt.Sprintf("%d\x00%s\x00%s\x00%s", a.ID, agentAccount(a), a.WebhookURL, a.WebhookSecret)))
}
func validWebhookTarget(a models.Agent, row models.WebhookDelivery) bool {
	return a.ID == row.AgentID && a.WebhookURL != "" && row.TargetHash == hookTargetHash(a) &&
		(row.Event == "webhook.test" || slices.Contains(webhookSelection(a.WebhookEvents), row.Event))
}

// Store exact signed bytes before the first network operation. Binding the
// delivery ID to the ciphertext prevents accidental payload substitution.
func createWebhookDelivery(a models.Agent, event string, body []byte, delay time.Duration) (models.WebhookDelivery, error) {
	now := time.Now()
	due := now.Add(delay)
	row := models.WebhookDelivery{
		AgentID: a.ID, Account: agentAccount(a), DeliveryID: generateToken(16), TargetHash: hookTargetHash(a), Event: event,
		Status: "pending", NextAttemptAt: &due, ExpiresAt: now.Add(webhookRetryWindow),
	}
	if event == "webhook.test" {
		row.Status = "sending"
		row.Attempts = 1
		row.NextAttemptAt = nil
	}
	payload, err := services.EncryptSecret(row.DeliveryID + "\n" + string(body))
	if err != nil {
		return row, err
	}
	row.Payload = payload
	err = database.DB.Create(&row).Error
	return row, err
}

var webhookWake = make(chan struct{}, 4)

func wakeWebhookWorker() {
	select {
	case webhookWake <- struct{}{}:
	default:
	}
}

func queueWebhook(a models.Agent, event string, body []byte, delay time.Duration) {
	if _, err := createWebhookDelivery(a, event, body, delay); err != nil {
		log.Printf("Gagal menyimpan notifikasi webhook agent=%d event=%s", a.ID, event)
		return
	}
	wakeWebhookWorker()
}

func sendWebhookAttempt(ctx context.Context, client *http.Client, row *models.WebhookDelivery) error {
	var a models.Agent
	var code int
	state, detail := "failed", "Endpoint webhook tidak dapat dihubungi."
	now := time.Now()
	err := database.DB.Select("ID", "Number", "InboxOwnerNumber", "DeviceJID", "WebhookURL", "WebhookSecret", "WebhookEvents").First(&a, row.AgentID).Error
	switch {
	case !row.ExpiresAt.After(now):
		state, detail = "expired", "Batas waktu notifikasi terlewati."
	case errors.Is(err, gorm.ErrRecordNotFound) || (err == nil && !validWebhookTarget(a, *row)):
		state, detail = "cancelled", webhookChanged
	case err != nil:
		detail = "Konfigurasi webhook belum dapat dibaca."
	default:
		raw, decryptErr := services.DecryptSecret(row.Payload)
		body, ok := strings.CutPrefix(raw, row.DeliveryID+"\n")
		if decryptErr != nil || !strings.HasPrefix(row.Payload, "v1:") || !ok {
			state, detail = "cancelled", "Data notifikasi tidak dapat dibaca."
			break
		}
		req, err := newSignedWebhookRequest(a.WebhookURL, a.WebhookSecret, bytes.NewBufferString(body))
		if err != nil {
			state, detail = "cancelled", "URL webhook tidak valid."
			break
		}
		req.Header.Set("X-ChatLoop-Delivery", row.DeliveryID)
		req.Header.Set("X-ChatLoop-Attempt", fmt.Sprint(row.Attempts))
		if resp, sendErr := client.Do(req.WithContext(ctx)); sendErr == nil {
			code = resp.StatusCode
			resp.Body.Close()
			if code >= 200 && code < 300 {
				state, detail = "delivered", ""
			} else {
				detail = fmt.Sprintf("Endpoint membalas HTTP %d.", code)
			}
		}
	}
	var next *time.Time
	if state == "failed" && row.Event != "webhook.test" && row.Attempts >= 1 && row.Attempts < 3 {
		at := time.Now().Add([]time.Duration{0, 2 * time.Second, 5 * time.Second}[row.Attempts])
		state, next = "pending", &at
	}
	changes := map[string]any{"status": state, "http_status": code, "last_error": detail, "next_attempt_at": next}
	if state != "failed" && state != "pending" {
		changes["payload"] = ""
	}
	q := database.DB.Model(&models.WebhookDelivery{}).
		Where("id = ? AND status = ? AND attempts = ?", row.ID, "sending", row.Attempts).Updates(changes)
	if q.Error != nil {
		return q.Error
	}
	if q.RowsAffected != 1 {
		return gateway.ErrAlreadyClaimed
	}
	row.Status, row.LastError, row.HTTPStatus, row.NextAttemptAt = state, detail, code, next
	return nil
}

func processWebhook(ctx context.Context, client *http.Client, row models.WebhookDelivery) error {
	defer services.WA(row.AgentID).HoldAccount()()
	claim := database.DB.WithContext(ctx).Model(&models.WebhookDelivery{}).
		Where("id = ? AND agent_id = ? AND status = ? AND attempts = ? AND next_attempt_at <= ?", row.ID, row.AgentID, "pending", row.Attempts, time.Now()).
		Updates(map[string]any{"status": "sending", "attempts": row.Attempts + 1, "next_attempt_at": nil})
	if claim.Error != nil {
		return claim.Error
	}
	if claim.RowsAffected != 1 {
		return gateway.ErrAlreadyClaimed
	}
	row.Attempts++
	return sendWebhookAttempt(ctx, client, &row)
}

// Webhook receivers can deduplicate on X-ChatLoop-Delivery, unlike WhatsApp
// customers. Keep the same ID even when a process dies during HTTP POST.
func recoverWebhookDeliveries(db *gorm.DB, now time.Time, startup bool) error {
	stranded := func() *gorm.DB {
		q := db.Model(&models.WebhookDelivery{}).Where("status = ?", "sending")
		if !startup {
			q = q.Where("updated_at < ?", now.Add(-time.Minute))
		}
		return q
	}
	if err := stranded().Where("attempts >= 3 OR event = ?", "webhook.test").Updates(map[string]any{"status": "failed", "last_error": "Respons endpoint belum diketahui."}).Error; err != nil {
		return err
	}
	if err := stranded().Where("attempts < 3 AND event <> ?", "webhook.test").Updates(map[string]any{"status": "pending", "next_attempt_at": now}).Error; err != nil {
		return err
	}
	if err := db.Model(&models.WebhookDelivery{}).Where("status IN ? AND expires_at <= ?", []string{"pending", "failed"}, now).
		Updates(map[string]any{"status": "expired", "payload": "", "next_attempt_at": nil}).Error; err != nil {
		return err
	}
	return db.Where("created_at < ?", now.Add(-webhookRetention)).Delete(&models.WebhookDelivery{}).Error
}

func StartWebhookDeliveries(ctx context.Context) {
	if err := recoverWebhookDeliveries(database.DB, time.Now(), true); err != nil {
		log.Printf("Pemulihan webhook tertunda: %v", err)
	}
	for worker := range 4 {
		services.Go("webhookWorker", func() {
			ticker := time.NewTicker(time.Second)
			defer ticker.Stop()
			lastCleanup := time.Now()
			for ctx.Err() == nil {
				if worker == 0 && time.Since(lastCleanup) > time.Minute {
					if err := recoverWebhookDeliveries(database.DB, time.Now(), false); err != nil {
						log.Printf("Pembersihan notifikasi webhook tertunda")
					}
					lastCleanup = time.Now()
				}
				var row models.WebhookDelivery
				q := database.DB.WithContext(ctx).Where("status = ? AND next_attempt_at <= ?", "pending", time.Now()).Order("next_attempt_at, id").Limit(1).Find(&row)
				if q.Error == nil && q.RowsAffected > 0 {
					err := processWebhook(ctx, webhookClient, row)
					if err == nil || errors.Is(err, gateway.ErrAlreadyClaimed) {
						continue
					}
					if ctx.Err() == nil {
						log.Printf("Pencatatan webhook tertunda agent=%d", row.AgentID)
					}
				}
				select {
				case <-ctx.Done():
					return
				case <-webhookWake:
				case <-ticker.C:
				}
			}
		})
	}
}

func ListWebhookDeliveries(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	rows := make([]models.WebhookDelivery, 0)
	var a models.Agent
	if err := database.DB.Select("ID", "Number", "InboxOwnerNumber", "DeviceJID").First(&a, id).Error; err != nil {
		c.JSON(503, gin.H{"error": "Riwayat webhook belum bisa dibaca."})
		return
	}
	q := database.DB.Omit("payload", "target_hash").Where("agent_id = ? AND (account = ? OR account IS NULL OR account = '')", id, agentAccount(a))
	if c.Query("status") == "failed" {
		q = q.Where("status = ?", "failed")
	}
	if err := q.Order("id desc").Limit(50).Find(&rows).Error; err != nil {
		c.JSON(503, gin.H{"error": "Riwayat webhook belum bisa dibaca."})
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"data": rows})
}

func RetryWebhookDelivery(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var a models.Agent
	var row models.WebhookDelivery
	q := database.DB.Omit("payload").Where("agent_id = ? AND delivery_id = ?", id, c.Param("delivery_id")).First(&row)
	if errors.Is(q.Error, gorm.ErrRecordNotFound) {
		c.JSON(404, gin.H{"error": "Notifikasi tidak ditemukan."})
		return
	}
	if q.Error != nil || database.DB.First(&a, id).Error != nil {
		c.JSON(503, gin.H{"error": "Notifikasi belum dapat dibaca."})
		return
	}
	if !validWebhookTarget(a, row) {
		c.JSON(409, gin.H{"error": webhookChanged})
		return
	}
	now := time.Now()
	claim := database.DB.Model(&row).Where("agent_id = ? AND status = ? AND attempts = ? AND expires_at > ? AND payload <> ''", id, "failed", row.Attempts, now).
		Updates(map[string]any{"status": "pending", "next_attempt_at": now, "last_error": ""})
	if claim.Error != nil {
		c.JSON(503, gin.H{"error": "Notifikasi belum dapat diproses."})
		return
	}
	if claim.RowsAffected != 1 {
		c.JSON(409, gin.H{"error": "Notifikasi sudah diproses atau kedaluwarsa."})
		return
	}
	wakeWebhookWorker()
	c.JSON(202, gin.H{"id": row.DeliveryID, "status": "pending"})
}
