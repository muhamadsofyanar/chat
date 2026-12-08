// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"log"
	"time"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

func (w *waInstance) persistHistoryIntent(sender string) error {
	if database.DB == nil {
		return nil
	}
	row := models.HistorySyncJob{AgentID: w.agentID, Sender: sender, State: "running", StartedAt: time.Now()}
	return database.DB.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "agent_id"}}, DoUpdates: clause.Assignments(map[string]any{
		"sender": sender, "state": "running", "pages_completed": 0, "attempts": 0, "last_error": "", "started_at": row.StartedAt, "finished_at": nil,
	})}).Create(&row).Error
}

func (w *waInstance) finishHistoryJob(sender string) {
	if database.DB == nil {
		return
	}
	w.mu.Lock()
	status := w.historyStatus
	w.mu.Unlock()
	if status.State != "completed" && status.State != "failed" {
		return
	}
	state := "completed"
	if status.State == "failed" {
		state = "failed"
	}
	_ = database.DB.Model(&models.HistorySyncJob{}).Where("agent_id = ? AND sender = ?", w.agentID, sender).Updates(map[string]any{"state": state, "last_error": status.Error, "finished_at": time.Now()}).Error
}

// Retry only interrupted work, at most twice. Device failures remain visible and
// require an operator retry instead of an endless background request loop.
func (w *waInstance) ResumeInterruptedHistorySync() {
	if database.DB == nil {
		return
	}
	var job models.HistorySyncJob
	if database.DB.Where("agent_id = ? AND state = ?", w.agentID, "running").First(&job).Error != nil {
		return
	}
	if job.Attempts >= 2 {
		_ = database.DB.Model(&job).Updates(map[string]any{"state": "failed", "last_error": "Sinkronisasi terhenti berulang. Silakan coba lagi dari Inbox.", "finished_at": time.Now()}).Error
		return
	}
	if !w.historyRequestMu.TryLock() {
		return
	}
	defer w.historyRequestMu.Unlock()
	w.mu.Lock()
	client := w.client
	w.mu.Unlock()
	if client == nil || !client.IsConnected() || !client.IsLoggedIn() {
		return
	}
	result := database.DB.Model(&models.HistorySyncJob{}).Where("agent_id = ? AND state = ? AND attempts = ?", w.agentID, "running", job.Attempts).Update("attempts", gorm.Expr("attempts + 1"))
	if result.Error != nil || result.RowsAffected == 0 {
		return
	}
	if err := w.requestDeepHistorySyncLocked(job.Sender); err != nil {
		log.Printf("History recovery agent %d belum selesai", w.agentID)
	}
}
