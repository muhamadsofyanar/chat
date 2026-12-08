// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"errors"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

func inboxActionMessage(c *gin.Context, agentID uint, sender, messageID string) (models.ChatHistory, bool) {
	var row models.ChatHistory
	err := database.DB.Where("agent_id = ? AND sender = ? AND wa_msg_id = ?", agentID, sender, messageID).First(&row).Error
	if errors.Is(err, gorm.ErrRecordNotFound) || (err == nil && row.WAMsgID != messageID) {
		c.JSON(404, gin.H{"error": "Pesan tidak ditemukan di percakapan ini. Segarkan riwayat dan coba lagi."})
		return row, false
	}
	if err != nil {
		c.JSON(500, gin.H{"error": "Pesan belum dapat diperiksa"})
		return row, false
	}
	return row, true
}

func inboxMessageSent(row models.ChatHistory) bool {
	if row.MediaType == "call" || row.MediaType == "system" {
		return false
	}
	switch strings.ToLower(row.DeliveryStatus) {
	case "failed_send", "pending_retry", "pending", "sending":
		return false
	default:
		return row.WAMsgID != ""
	}
}
