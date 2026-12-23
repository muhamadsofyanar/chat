// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"strings"

	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"

	"github.com/gin-gonic/gin"
)

// InboxDeliveryStatus is read-only. The random request key stays out of URLs
// and a lookup never creates a reservation or contacts WhatsApp.
func InboxDeliveryStatus(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Header("Cache-Control", "private, no-store")
	key := strings.TrimSpace(c.GetHeader("Idempotency-Key"))
	req, err := gateway.NewRequest(id, "inbox", key, nil)
	if err != nil || req.KeyHash == nil || len(key) < 16 {
		c.JSON(400, gin.H{"error": "ID pengiriman tidak valid."})
		return
	}
	account := activeOrStoredAccount(id)
	if account == "" || normalizedWhatsAppAccount(c.GetHeader("X-WhatsApp-Account")) != account {
		c.JSON(409, gin.H{"error": "Periksa nomor WhatsApp yang aktif."})
		return
	}
	var row models.GatewayDelivery
	result := database.DB.WithContext(c.Request.Context()).Select("status").
		Where("agent_id = ? AND account = ? AND purpose = ? AND key_hash = ?", id, account, "inbox", *req.KeyHash).
		Limit(1).Find(&row)
	if result.Error != nil {
		c.JSON(503, gin.H{"error": "Status pengiriman belum dapat dibaca."})
		return
	}
	if result.RowsAffected == 0 {
		// The original request may still be in transit. A retry must reuse its key.
		row.Status = "not_found"
	}
	c.JSON(200, gin.H{"status": row.Status})
}
