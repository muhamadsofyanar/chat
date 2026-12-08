// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// bulkReviewConflict = ringkasan versi aktif yang menghalangi sebuah draf diterbitkan massal.
type bulkReviewConflict struct {
	ID       uint   `json:"id"`
	Question string `json:"question"`
	Scope    string `json:"scope"`
}

// bulkReviewSkip = draf yang sengaja dilewati pada peninjauan massal, beserta alasannya.
type bulkReviewSkip struct {
	ID        uint                 `json:"id"`
	Question  string               `json:"question"`
	Conflicts []bulkReviewConflict `json:"conflicts,omitempty"`
}

// loadKnowledgeSelection memuat pilihan sekaligus memastikan semuanya milik agent ini,
// supaya peninjauan massal tidak pernah bekerja separuh karena pilihan yang sudah usang.
func loadKnowledgeSelection(tx *gorm.DB, aid uint, ids []uint) ([]models.Knowledge, error) {
	items := make([]models.Knowledge, 0, len(ids))
	if err := tx.Where("agent_id = ? AND id IN ?", aid, ids).Find(&items).Error; err != nil {
		return nil, err
	}
	if len(items) != len(ids) {
		return nil, gorm.ErrRecordNotFound
	}
	ordered := make([]models.Knowledge, 0, len(ids))
	byID := map[uint]models.Knowledge{}
	for _, item := range items {
		byID[item.ID] = item
	}
	for _, id := range ids {
		ordered = append(ordered, byID[id])
	}
	return ordered, nil
}

// BulkReviewKnowledge meninjau banyak pengetahuan sekaligus.
//
// Arsipkan terpilih: langsung dijalankan untuk semua pilihan.
// Terbitkan terpilih: setiap draf diperiksa dengan aturan yang sama seperti peninjauan
// tunggal. Draf yang bentrok dengan versi aktif tidak diterbitkan dan tidak menimpa
// apa pun; draf itu dikembalikan di daftar "skipped" untuk ditinjau manual (di situ
// operator bisa menunjuk versi pengganti). Jadi tidak ada versi aktif yang hilang diam-diam.
func BulkReviewKnowledge(c *gin.Context) {
	aid, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16*1024)
	var req struct {
		Action string `json:"action"`
		IDs    []uint `json:"ids"`
	}
	if c.ShouldBindJSON(&req) != nil || (req.Action != "publish" && req.Action != "archive") || len(req.IDs) == 0 || len(req.IDs) > 500 {
		c.JSON(400, gin.H{"error": "Pilih 1–500 pengetahuan, lalu tentukan terbitkan atau arsipkan."})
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
	ctx := c.Request.Context()
	var items []models.Knowledge
	err := database.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var agent models.Agent
		if err := tx.Select("id").Clauses(clause.Locking{Strength: "UPDATE"}).First(&agent, aid).Error; err != nil {
			return err
		}
		var err error
		items, err = loadKnowledgeSelection(tx, aid, ids)
		return err
	})
	if errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(404, gin.H{"error": "Sebagian pilihan tidak ditemukan, sudah berubah, atau bukan milik asisten ini. Muat ulang daftar lalu coba lagi."})
		return
	}
	if err != nil {
		c.JSON(500, gin.H{"error": "Peninjauan belum bisa disimpan."})
		return
	}
	if req.Action == "archive" {
		err = database.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
			var agent models.Agent
			if err := tx.Select("id").Clauses(clause.Locking{Strength: "UPDATE"}).First(&agent, aid).Error; err != nil {
				return err
			}
			return tx.Model(&models.Knowledge{}).Where("agent_id = ? AND id IN ?", aid, ids).Updates(map[string]any{"active": false, "review_status": "archived"}).Error
		})
		if err != nil {
			c.JSON(500, gin.H{"error": "Peninjauan belum bisa disimpan. Tidak ada perubahan yang disimpan."})
			return
		}
		services.InvalidateKB(aid)
		c.JSON(200, gin.H{"data": gin.H{"action": "archive", "archived": len(ids)}})
		return
	}
	published, already := []models.Knowledge{}, 0
	skipped := []bulkReviewSkip{}
	for i := range items {
		item := items[i]
		if item.ReviewStatus == "published" && item.Active {
			already++
			continue
		}
		var pending []models.Knowledge
		err := database.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
			var agent models.Agent
			if err := tx.Select("id").Clauses(clause.Locking{Strength: "UPDATE"}).First(&agent, aid).Error; err != nil {
				return err
			}
			var inner error
			pending, inner = publishKnowledgeCore(tx, aid, &item, nil, currentUserID(c))
			return inner
		})
		if errors.Is(err, errReviewConflict) {
			entry := bulkReviewSkip{ID: item.ID, Question: item.Question}
			for _, row := range pending {
				entry.Conflicts = append(entry.Conflicts, bulkReviewConflict{ID: row.ID, Question: row.Question, Scope: row.Scope})
			}
			skipped = append(skipped, entry)
			continue
		}
		if err != nil {
			services.InvalidateKB(aid)
			c.JSON(500, gin.H{"error": "Peninjauan berhenti di tengah proses. Sebagian perubahan mungkin sudah tersimpan, muat ulang daftar untuk melihat hasil akhirnya.", "published": len(published)})
			return
		}
		published = append(published, item)
	}
	if len(published) > 0 {
		services.InvalidateKB(aid)
		for i := range published {
			services.IndexKnowledge(&published[i])
		}
	}
	c.JSON(200, gin.H{"data": gin.H{"action": "publish", "published": len(published), "already": already, "skipped": skipped}})
}
