// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"errors"
	"net/http"
	"os"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// A correction is operator-authored knowledge, not a model instruction and not
// training from arbitrary incoming chats. Publication uses ReviewKnowledge's
// existing conflict/approval/version checks. No new persistence schema is needed.
func SaveSimulationCorrection(c *gin.Context) {
	aid, ok := resolveAgent(c)
	if !ok {
		return
	}
	if !workspacePermissions(c).ManageAI {
		c.JSON(403, gin.H{"error": "Anda tidak memiliki akses mengelola pengetahuan AI."})
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 64*1024)
	var req struct {
		Question string `json:"question"`
		Answer   string `json:"answer"`
		SourceID uint   `json:"source_id"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Format koreksi tidak valid."})
		return
	}
	req.Question, req.Answer = strings.TrimSpace(req.Question), strings.TrimSpace(req.Answer)
	if req.Question == "" || req.Answer == "" || len([]rune(req.Question)) > 500 || len([]rune(req.Answer)) > 12000 {
		c.JSON(400, gin.H{"error": "Isi pertanyaan maksimal 500 karakter dan jawaban benar maksimal 12.000 karakter."})
		return
	}
	log, err := simulationLogs.Read(aid, c.Param("turnID"))
	if errors.Is(err, os.ErrNotExist) {
		c.JSON(404, gin.H{"error": "Pengujian tidak ditemukan atau sudah kedaluwarsa."})
		return
	}
	if errors.Is(err, services.ErrSimulationID) {
		c.JSON(400, gin.H{"error": "ID pengujian tidak valid."})
		return
	}
	if err != nil {
		c.JSON(503, gin.H{"error": "Pengujian belum dapat diperiksa."})
		return
	}
	if log.Status != "completed" && log.Status != "handoff" {
		c.JSON(409, gin.H{"error": "Tunggu jawaban simulasi selesai sebelum menyimpan koreksi."})
		return
	}
	var item models.Knowledge
	conflict := errors.New("correction exists")
	sourceURL := "simulation://" + c.Param("turnID")
	err = database.DB.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		// Use the same per-agent lock as publication; concurrent retries cannot
		// create two versions for this turn despite an interrupted HTTP response.
		var agent models.Agent
		if err := tx.Select("id").Clauses(clause.Locking{Strength: "UPDATE"}).First(&agent, aid).Error; err != nil {
			return err
		}
		err := tx.Where("agent_id = ? AND source = ? AND source_url = ?", aid, "correction", sourceURL).First(&item).Error
		if err == nil {
			if item.Question != req.Question || item.Answer != req.Answer || item.SupersedesID != req.SourceID {
				return conflict
			}
			return nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		item = models.Knowledge{AgentID: aid, Question: req.Question, Answer: req.Answer, Source: "correction", SourceURL: sourceURL,
			Tags: "koreksi-simulasi", ReviewStatus: "draft", Scope: "general", Active: false, SourceExcerpt: req.Question + "\n" + req.Answer}
		if req.SourceID > 0 {
			var source models.Knowledge
			if err := tx.Where("agent_id = ? AND id = ? AND review_status = ? AND active = ?", aid, req.SourceID, "published", true).First(&source).Error; err != nil {
				return err
			}
			item.SupersedesID, item.Scope = source.ID, source.Scope
			item.EffectiveFrom, item.EffectiveUntil = source.EffectiveFrom, source.EffectiveUntil
			item.ImagePath, item.ImageMime, item.Priority = source.ImagePath, source.ImageMime, source.Priority
		}
		if err := tx.Select("*").Create(&item).Error; err != nil {
			return err
		}
		// GORM's legacy default:true must never make a correction draft active.
		if err := tx.Model(&item).Update("active", false).Error; err != nil {
			return err
		}
		item.Active = false
		return nil
	})
	if errors.Is(err, conflict) {
		c.JSON(409, gin.H{"error": "Koreksi untuk jawaban ini sudah tersimpan. Ubah versinya melalui Pengetahuan."})
		return
	}
	if errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(404, gin.H{"error": "Sumber tidak ditemukan atau sudah berubah. Muat ulang Pengetahuan."})
		return
	}
	if err != nil {
		c.JSON(500, gin.H{"error": "Koreksi belum tersimpan. Coba lagi."})
		return
	}
	c.JSON(200, gin.H{"data": item})
}
