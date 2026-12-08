// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"errors"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"time"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

var errCrawlBusy = errors.New("Masih ada proses pengambilan atau penyusunan bahan. Tunggu sampai selesai.")
var errCrawlPages = errors.New("Pilihan halaman sudah berubah. Muat ulang dan pilih halaman yang siap diproses.")

// All job starters lock the agent first, including starts against older jobs.
// The job claim and page queue are one transaction, so retries cannot spawn two workers.
func claimCrawlTraining(agentID, jobID uint, pageIDs []uint) error {
	return database.DB.Transaction(func(tx *gorm.DB) error {
		var agent models.Agent
		if err := tx.Select("id").Clauses(clause.Locking{Strength: "UPDATE"}).First(&agent, agentID).Error; err != nil {
			return err
		}
		var running int64
		if err := tx.Model(&models.CrawlJob{}).Where("agent_id = ? AND status IN ?", agentID, []string{"pending", "crawling", "training", "stopping"}).Count(&running).Error; err != nil {
			return err
		}
		if running > 0 {
			return errCrawlBusy
		}
		ids := map[uint]bool{}
		for _, id := range pageIDs {
			ids[id] = true
		}
		if len(ids) == 0 || len(ids) > 200 {
			return errCrawlPages
		}
		var available []models.CrawlPage
		query := tx.Model(&models.CrawlPage{}).Where("agent_id = ? AND job_id = ? AND id IN ? AND char_count > 0 AND status IN ?", agentID, jobID, pageIDs, []string{"crawled", "failed"})
		if err := query.Find(&available).Error; err != nil {
			return err
		}
		if len(available) != len(ids) {
			return errCrawlPages
		}
		for _, page := range available {
			if services.CrawlContentIssue(page.Content) != "" {
				return errCrawlPages
			}
		}
		claim := tx.Model(&models.CrawlJob{}).Where("agent_id = ? AND id = ? AND status IN ?", agentID, jobID, []string{"done", "failed"}).Updates(map[string]any{"status": "training", "error": "", "persona_updated": false, "persona_error": "", "finished_at": nil})
		if claim.Error != nil {
			return claim.Error
		}
		if claim.RowsAffected != 1 {
			return errCrawlBusy
		}
		return tx.Model(&models.CrawlPage{}).
			Where("agent_id = ? AND job_id = ? AND id IN ?", agentID, jobID, pageIDs).
			Updates(map[string]any{"status": "queued", "error": "", "trained_at": nil}).Error
	})
}

// Old jobs need no migration/backfill. Count actual unique drafts from this
// job's source URLs and time window, not model proposals or merged duplicates.
func withCrawlDraftCount(job models.CrawlJob) models.CrawlJob {
	urls := database.DB.Model(&models.CrawlPage{}).Select("url").Where("job_id = ? AND agent_id = ?", job.ID, job.AgentID)
	database.DB.Model(&models.Knowledge{}).Where("agent_id = ? AND source = ? AND review_status = ? AND created_at >= ? AND source_url IN (?)", job.AgentID, "web", "draft", job.CreatedAt, urls).Count(&job.DraftCount)
	return job
}

func finishCrawlTraining(jobID uint, status, message string) error {
	return database.DB.Transaction(func(tx *gorm.DB) error {
		// Pages and the terminal job status become visible together. Otherwise
		// polling could stop at done while pages still appear queued.
		if err := tx.Model(&models.CrawlPage{}).Where("job_id = ? AND status = ?", jobID, "queued").Update("status", "crawled").Error; err != nil {
			return err
		}
		if err := tx.Model(&models.CrawlPage{}).Where("job_id = ? AND status = ?", jobID, "training").Updates(map[string]any{"status": "failed", "error": "Penyusunan terhenti. Halaman dapat dicoba ulang."}).Error; err != nil {
			return err
		}
		return tx.Model(&models.CrawlJob{}).Where("id = ?", jobID).Updates(map[string]any{"status": status, "error": message, "finished_at": time.Now()}).Error
	})
}
