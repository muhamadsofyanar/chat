// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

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
		c.JSON(409, gin.H{"error": "Pencarian memakai kata kunci. Aktifkan pencarian berdasarkan makna di AI & Model."})
		return
	}
	if err := services.StartKnowledgeReindex(aid); err != nil {
		c.JSON(503, gin.H{"error": "Pembaruan pencarian belum bisa dimulai. Coba lagi."})
		return
	}
	c.JSON(202, gin.H{"started": true})
}
