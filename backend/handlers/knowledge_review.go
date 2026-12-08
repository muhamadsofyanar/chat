// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"errors"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func knowledgeScope(s string) string {
	s = strings.ToLower(strings.Join(strings.Fields(s), " "))
	if s == "" {
		return "general"
	}
	return s
}

func knowledgeReviewConflict(a, b models.Knowledge) bool {
	if services.DifferentKnowledgeSubjects(a, b) {
		return false
	}
	if knowledgeScope(a.Scope) != knowledgeScope(b.Scope) {
		return false
	}
	if a.EffectiveUntil != nil && b.EffectiveFrom != nil && a.EffectiveUntil.Before(*b.EffectiveFrom) {
		return false
	}
	if b.EffectiveUntil != nil && a.EffectiveFrom != nil && b.EffectiveUntil.Before(*a.EffectiveFrom) {
		return false
	}
	return knowledgeLooksDuplicate(a.Question, a.Answer, b.Question, b.Answer)
}

// errReviewConflict = tinjauan tidak bisa dilanjutkan karena ada versi aktif yang perlu ditinjau.
var errReviewConflict = errors.New("review conflict")

// publishKnowledgeCore menjalankan inti penerbitan satu pengetahuan: tolak bentrok dengan
// versi yang masih aktif (kecuali versi itu memang ditunjuk sebagai pengganti), arsipkan
// versi pengganti yang berada di akun yang sama, lalu tandai pengetahuan ini terbit.
// Dipakai peninjauan tunggal dan massal supaya aturan pengamanannya sama.
func publishKnowledgeCore(tx *gorm.DB, aid uint, item *models.Knowledge, replaceIDs []uint, reviewedBy uint) ([]models.Knowledge, error) {
	if item.SupersedesID != 0 {
		var predecessor models.Knowledge
		if item.SupersedesID == item.ID {
			return nil, errReviewConflict
		}
		if err := tx.Select("id").Where("agent_id = ? AND id = ?", aid, item.SupersedesID).First(&predecessor).Error; err != nil {
			return nil, err
		}
	}
	var live []models.Knowledge
	if err := tx.Where("agent_id = ? AND id <> ? AND active = ? AND review_status = ?", aid, item.ID, true, "published").Find(&live).Error; err != nil {
		return nil, err
	}
	withItem := append(append([]models.Knowledge{}, live...), *item)
	if err := services.ResolveKnowledgeSubjects(tx, aid, withItem); err != nil {
		return nil, err
	}
	live = withItem[:len(live)]
	*item = withItem[len(live)]
	replacements := map[uint]bool{}
	for _, id := range replaceIDs {
		replacements[id] = true
	}
	var conflicts []models.Knowledge
	for _, row := range live {
		// An explicit revision is still a replacement when the operator edits
		// its topic. Include a newer sibling if someone already replaced the
		// original while this draft was awaiting review.
		linked := item.SupersedesID != 0 && (row.ID == item.SupersedesID || row.SupersedesID == item.SupersedesID)
		if linked || knowledgeReviewConflict(*item, row) {
			if !replacements[row.ID] {
				conflicts = append(conflicts, row)
			}
		} else if replacements[row.ID] {
			return nil, errReviewConflict
		}
	}
	if len(conflicts) > 0 {
		return conflicts, errReviewConflict
	}
	// Scope every replacement to this account. Reject nonexistent/foreign IDs.
	for id := range replacements {
		result := tx.Model(&models.Knowledge{}).Where("agent_id = ? AND id = ? AND id <> ? AND active = ? AND review_status = ?", aid, id, item.ID, true, "published").Updates(map[string]any{"active": false, "review_status": "archived"})
		if result.Error != nil {
			return nil, result.Error
		}
		if result.RowsAffected != 1 {
			return nil, errReviewConflict
		}
	}
	now := time.Now()
	item.Active = true
	item.ReviewStatus = "published"
	item.VerifiedAt = &now
	item.ReviewedBy = reviewedBy
	return nil, tx.Save(item).Error
}

// ReviewKnowledge serializes publication per agent so conflicting versions cannot
// both be published by concurrent operators. Replaced versions remain auditable.
func ReviewKnowledge(c *gin.Context) {
	aid, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Action            string     `json:"action"`
		Scope             string     `json:"scope"`
		ReplaceIDs        []uint     `json:"replace_ids"`
		EffectiveFrom     *time.Time `json:"effective_from"`
		EffectiveUntil    *time.Time `json:"effective_until"`
		ExpectedUpdatedAt time.Time  `json:"expected_updated_at"`
	}
	if c.ShouldBindJSON(&req) != nil || (req.Action != "publish" && req.Action != "archive") {
		c.JSON(400, gin.H{"error": "Pilih terbitkan atau arsipkan"})
		return
	}
	if len([]rune(req.Scope)) > 120 || (req.EffectiveFrom != nil && req.EffectiveUntil != nil && !req.EffectiveUntil.After(*req.EffectiveFrom)) {
		c.JSON(400, gin.H{"error": "Cakupan atau rentang berlaku tidak valid"})
		return
	}
	var item models.Knowledge
	var conflicts []models.Knowledge
	err := database.DB.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		var agent models.Agent
		if err := tx.Select("id").Clauses(clause.Locking{Strength: "UPDATE"}).First(&agent, aid).Error; err != nil {
			return err
		}
		if err := tx.Where("agent_id = ? AND id = ?", aid, c.Param("kid")).First(&item).Error; err != nil {
			return err
		}
		if !req.ExpectedUpdatedAt.IsZero() && !req.ExpectedUpdatedAt.Equal(item.UpdatedAt) {
			return errReviewConflict
		}
		if req.Action == "archive" {
			return tx.Model(&item).Updates(map[string]any{"active": false, "review_status": "archived"}).Error
		}
		if item.ReviewStatus == "published" && item.Active {
			return nil
		}
		item.Scope = knowledgeScope(req.Scope)
		item.EffectiveFrom = req.EffectiveFrom
		item.EffectiveUntil = req.EffectiveUntil
		pending, err := publishKnowledgeCore(tx, aid, &item, req.ReplaceIDs, currentUserID(c))
		conflicts = pending
		return err
	})
	if errors.Is(err, errReviewConflict) {
		previews := make([]gin.H, 0, len(conflicts))
		for _, row := range conflicts {
			previews = append(previews, gin.H{"id": row.ID, "question": row.Question, "answer": row.Answer, "scope": row.Scope})
		}
		c.JSON(409, gin.H{"error": "Ada versi aktif yang perlu ditinjau. Tentukan versi pengganti atau bedakan cakupannya.", "conflicts": previews})
		return
	}
	if errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(404, gin.H{"error": "Pengetahuan tidak ditemukan"})
		return
	}
	if err != nil {
		c.JSON(500, gin.H{"error": "Peninjauan belum bisa disimpan"})
		return
	}
	services.InvalidateKB(aid)
	if req.Action == "publish" {
		services.IndexKnowledge(&item)
	}
	c.JSON(200, gin.H{"data": item})
}
