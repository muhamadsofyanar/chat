// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// Knowledge versions can share an attachment. Delete database facts/vectors
// atomically; file reclamation requires a separate version-aware cleanup.
// Publication uses this same per-agent lock, so deletion cannot partly win.
func deleteKnowledgeRows(c *gin.Context, aid uint, ids []uint, all bool) (int64, error) {
	var deleted int64
	err := database.DB.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		var agent models.Agent
		if err := tx.Select("id").Clauses(clause.Locking{Strength: "UPDATE"}).First(&agent, aid).Error; err != nil {
			return err
		}
		query := tx.Where("agent_id = ?", aid)
		if !all {
			var count int64
			if err := tx.Model(&models.Knowledge{}).Where("agent_id = ? AND id IN ?", aid, ids).Count(&count).Error; err != nil {
				return err
			}
			if count != int64(len(ids)) {
				return gorm.ErrRecordNotFound
			}
			query = query.Where("id IN ?", ids)
		}
		result := query.Delete(&models.Knowledge{})
		deleted = result.RowsAffected
		return result.Error
	})
	if err == nil {
		services.InvalidateKB(aid)
	}
	return deleted, err
}

func respondKnowledgeDelete(c *gin.Context, count int64, err error) {
	if errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(404, gin.H{"error": "Pengetahuan tidak ditemukan atau sudah berubah. Muat ulang daftar."})
		return
	}
	if err != nil {
		c.JSON(500, gin.H{"error": "Pengetahuan belum bisa dihapus. Tidak ada perubahan yang disimpan."})
		return
	}
	c.JSON(200, gin.H{"message": "Pengetahuan dihapus", "deleted": count, "count": count})
}

func DeleteKnowledge(c *gin.Context) {
	aid, ok := resolveAgent(c)
	if !ok {
		return
	}
	id, err := strconv.ParseUint(c.Param("kid"), 10, 64)
	if err != nil || id == 0 {
		c.JSON(400, gin.H{"error": "ID pengetahuan tidak valid."})
		return
	}
	count, err := deleteKnowledgeRows(c, aid, []uint{uint(id)}, false)
	respondKnowledgeDelete(c, count, err)
}

func DeleteAllKnowledge(c *gin.Context) {
	aid, ok := resolveAgent(c)
	if !ok {
		return
	}
	count, err := deleteKnowledgeRows(c, aid, nil, true)
	respondKnowledgeDelete(c, count, err)
}

func BulkDeleteKnowledge(c *gin.Context) {
	aid, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16*1024)
	var req struct {
		IDs []uint `json:"ids"`
	}
	if c.ShouldBindJSON(&req) != nil || len(req.IDs) == 0 || len(req.IDs) > 500 {
		c.JSON(400, gin.H{"error": "Pilih 1–500 pengetahuan untuk dihapus."})
		return
	}
	ids, seen := []uint{}, map[uint]bool{}
	for _, id := range req.IDs {
		if id == 0 {
			c.JSON(400, gin.H{"error": "ID pengetahuan tidak valid."})
			return
		}
		if !seen[id] {
			ids = append(ids, id)
			seen[id] = true
		}
	}
	count, err := deleteKnowledgeRows(c, aid, ids, false)
	respondKnowledgeDelete(c, count, err)
}
