// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"github.com/gin-gonic/gin"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func GetAIReadiness(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	if !workspacePermissions(c).ManageAI {
		c.JSON(403, gin.H{"error": "Anda tidak memiliki akses mengelola AI."})
		return
	}
	var agent models.Agent
	if database.DB.First(&agent, id).Error != nil {
		c.JSON(503, gin.H{"error": "Pengaturan asisten belum bisa dibaca."})
		return
	}
	result, err := services.CheckAIReadiness(c.Request.Context(), agent)
	if err != nil {
		c.JSON(503, gin.H{"error": "Kesiapan AI belum bisa diperiksa. Muat ulang dan coba lagi."})
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, result)
}
