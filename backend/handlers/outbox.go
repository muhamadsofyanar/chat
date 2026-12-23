// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"log"
	"strings"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func StartQueuedMessages(ctx context.Context) {
	services.Go("outbox", func() {
		timer := time.NewTicker(2 * time.Second)
		defer timer.Stop()
		for ctx.Err() == nil {
			safeRun("outbox", func() { drainOutbound(ctx) })
			select {
			case <-ctx.Done():
				return
			case <-timer.C:
			}
		}
	})
}

func dueOutboundJobs(ctx context.Context, now time.Time) ([]models.OutboundJob, error) {
	var jobs []models.OutboundJob
	// A worker can lose the database connection after submitting. Its claimed
	// row must never displace pending work in the next batch. Read metadata only.
	pending := database.DB.Model(&models.GatewayDelivery{}).Select("id").Where("status = ?", "pending")
	err := database.DB.WithContext(ctx).Omit("payload").Where("next_attempt_at <= ? AND delivery_id IN (?)", now, pending).
		Order("next_attempt_at, delivery_id").Limit(50).Find(&jobs).Error
	return jobs, err
}

func drainOutbound(ctx context.Context) {
	jobs, err := dueOutboundJobs(ctx, time.Now())
	if err != nil {
		if ctx.Err() == nil {
			log.Printf("Antrean pesan belum dapat dibaca: %v", err)
		}
		return
	}
	for _, job := range jobs {
		if ctx.Err() != nil {
			return
		}
		device := services.WA(job.AgentID)
		func() {
			defer device.HoldAccount()()
			processQueuedMessage(ctx, job, senderFor(job.AgentID, device), device.IsConnected())
		}()
	}
}

func processQueuedMessage(ctx context.Context, job models.OutboundJob, s gateway.Sender, online bool) {
	msg, r, err := s.DrainJob(ctx, job, online, time.Now())
	if err != nil && !errors.Is(err, gateway.ErrAlreadyClaimed) {
		log.Printf("Gagal memproses antrean id=%d agent=%d", job.DeliveryID, job.AgentID)
	}
	if r.MessageID != "" && msg.To != "" {
		recordAPIHistory(job.AgentID, apiMessageReq{To: msg.To, Type: msg.Type, Text: msg.Text, ReplyTo: msg.ReplyTo}, r)
	}
}

func cancelMessage(c *gin.Context, agentID uint) {
	id := strings.TrimSpace(c.Param("message_id"))
	err := gateway.CancelPending(database.DB, agentID, id)
	switch {
	case err == nil:
		c.JSON(200, gin.H{"message_id": id, "status": "cancelled"})
	case errors.Is(err, gorm.ErrRecordNotFound):
		c.JSON(404, gin.H{"error": "ID pengiriman tidak ditemukan."})
	case errors.Is(err, gateway.ErrAlreadyClaimed):
		c.JSON(409, gin.H{"error": "Pesan sudah diproses. Periksa status pengiriman."})
	default:
		c.JSON(503, gin.H{"error": "Antrean belum bisa diperbarui."})
	}
}

func APICancelQueuedMessage(c *gin.Context) { cancelMessage(c, apiAgent(c).ID) }

func CancelQueuedMessage(c *gin.Context) {
	if id, ok := resolveAgent(c); ok {
		cancelMessage(c, id)
	}
}

func ListQueuedMessages(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	type item struct {
		MessageID string    `json:"message_id"`
		Status    string    `json:"status"`
		CreatedAt time.Time `json:"created_at"`
		ExpiresAt time.Time `json:"expires_at"`
	}
	rows := make([]item, 0)
	q := database.DB.Table("outbound_jobs j").Select("d.message_id, d.status, d.created_at, j.expires_at").
		Joins("JOIN gateway_deliveries d ON j.delivery_id = d.id AND j.agent_id = d.agent_id").
		Where("j.agent_id = ? AND d.status IN ?", id, []string{"pending", "sending"}).
		Order("j.delivery_id ASC").Limit(50).Scan(&rows)
	if q.Error != nil {
		c.JSON(503, gin.H{"error": "Antrean pesan belum dapat dibaca."})
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"data": rows})
}
