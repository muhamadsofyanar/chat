// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"github.com/gin-gonic/gin"
	"wa-assistant/backend/services"
)

func ReindexKnowledge(c *gin.Context) {
	aid, ok := resolveAgent(c)
	if !ok {
		return
	}
	if !workspacePermissions(c).ManageAI {
		c.JSON(403, gin.H{"error": "Anda tidak memiliki akses mengelola pengetahuan AI."})
		return
	}
	if !services.EmbeddingEnabled() {
		c.JSON(409, gin.H{"error": "EmbeddingGemma 2 lokal belum siap. Periksa statusnya di AI & Model. Pencarian kata kunci tetap tersedia."})
		return
	}
	if err := services.StartKnowledgeReindex(aid); err != nil {
		c.JSON(503, gin.H{"error": "Pembaruan pencarian belum bisa dimulai. Coba lagi."})
		return
	}
	c.JSON(202, gin.H{"started": true})
}
