// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"strings"
	"time"

	"gorm.io/gorm"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

var statusSchedulerWake = make(chan struct{}, 1)

func wakeStatusScheduler() {
	select {
	case statusSchedulerWake <- struct{}{}:
	default:
	}
}

// Stories have their own lifecycle so a media upload cannot hold up broadcasts
// or follow-ups. Periodic polling also recovers missed wakes and offline devices.
func startStatusSchedulerCtx(ctx context.Context) {
	go func() {
		ticker := time.NewTicker(15 * time.Second)
		defer ticker.Stop()
		for {
			if ctx.Err() != nil {
				return
			}
			safeRun("processDueStatuses", func() {
				dispatchDueStatuses(ctx, database.DB, time.Now(), func(id uint) bool { return services.WA(id).IsConnected() }, sendScheduledStatus)
			})
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
			case <-statusSchedulerWake:
			}
		}
	}()
}

func dispatchDueStatuses(ctx context.Context, db *gorm.DB, now time.Time, connected func(uint) bool, send func(context.Context, models.ScheduledStatus) error) {
	if err := expireWaiting(db.WithContext(ctx), &models.ScheduledStatus{}, now); err != nil {
		if ctx.Err() == nil {
			log.Printf("Pemeriksaan batas jadwal Status gagal: %v", err)
		}
		return
	}
	var agentIDs []uint
	if err := db.WithContext(ctx).Model(&models.ScheduledStatus{}).Where("status = ? AND run_at <= ?", "scheduled", now).Distinct("agent_id").Pluck("agent_id", &agentIDs).Error; err != nil {
		if ctx.Err() == nil {
			log.Printf("Status scheduler daftar nomor gagal: %v", err)
		}
		return
	}
	var ready []uint
	for _, id := range agentIDs {
		if connected(id) {
			ready = append(ready, id)
		}
	}
	if len(ready) == 0 {
		return
	}
	var due []models.ScheduledStatus
	// Offline backlogs must not occupy the batch limit ahead of healthy senders.
	if err := db.WithContext(ctx).Where("status = ? AND run_at <= ? AND agent_id IN ?", "scheduled", now, ready).Order("run_at, id").Limit(100).Find(&due).Error; err != nil {
		if ctx.Err() == nil {
			log.Printf("Status scheduler query gagal: %v", err)
		}
		return
	}
	for _, s := range due {
		if ctx.Err() != nil {
			return
		}
		if !connected(s.AgentID) {
			continue
		}
		// Cancellation and other workers compete for this exact transition. A
		// successful UPDATE with zero rows is not ownership of the job.
		claim := db.WithContext(ctx).Model(&models.ScheduledStatus{}).Where("id = ? AND status = ?", s.ID, "scheduled").Updates(map[string]any{"status": "running", "error": ""})
		if claim.Error != nil {
			log.Printf("Status %d gagal diambil: %v", s.ID, claim.Error)
			continue
		}
		if claim.RowsAffected != 1 {
			continue
		}
		deadline := startDeadline(s.RunAt, s.StartBy)
		s.StartBy = &deadline
		if !time.Now().Before(deadline) {
			finishScheduledStatus(db, s.ID, models.BroadcastExpired, lateStartReason)
			continue
		}
		if !connected(s.AgentID) || ctx.Err() != nil {
			finishScheduledStatus(db, s.ID, "scheduled", "")
			continue
		}
		log.Printf("[status-story] id=%d agent=%d tahap=mengirim media=%s terlambat_detik=%d", s.ID, s.AgentID, s.MediaType, max(0, int(now.Sub(s.RunAt).Seconds())))
		err := callStatusSender(ctx, s, send)
		state, detail := "done", ""
		if err != nil {
			state, detail = "failed", err.Error()
			var uncertain *services.StatusSendUncertainError
			if errors.As(err, &uncertain) {
				state = "interrupted"
			} else if errors.Is(err, services.ErrScheduleExpired) {
				state, detail = models.BroadcastExpired, lateStartReason
			}
			log.Printf("[status-story] id=%d agent=%d tahap=%s error=%v", s.ID, s.AgentID, state, err)
		}
		finishScheduledStatus(db, s.ID, state, detail)
	}
}

func callStatusSender(ctx context.Context, s models.ScheduledStatus, send func(context.Context, models.ScheduledStatus) error) (err error) {
	defer func() {
		if recovered := recover(); recovered != nil {
			log.Printf("[status-story] id=%d panic=%v", s.ID, recovered)
			err = &services.StatusSendUncertainError{Err: fmt.Errorf("pengiriman terhenti")}
		}
	}()
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	if !time.Now().Before(startDeadline(s.RunAt, s.StartBy)) {
		return services.ErrScheduleExpired
	}
	return send(ctx, s)
}

func finishScheduledStatus(db *gorm.DB, id uint, state, detail string) {
	// Final bookkeeping must still run when the application's send context was
	// cancelled. A failed write leaves running for startup review, never resend.
	result := db.Model(&models.ScheduledStatus{}).Where("id = ? AND status = ?", id, "running").Updates(map[string]any{"status": state, "error": detail})
	if result.Error != nil || result.RowsAffected != 1 {
		log.Printf("[status-story] id=%d hasil=%s pencatatan_gagal=%v rows=%d", id, state, result.Error, result.RowsAffected)
		return
	}
	log.Printf("[status-story] id=%d hasil=%s", id, state)
}

func readScheduledStatusMedia(s models.ScheduledStatus) ([]byte, error) {
	if s.MediaType == "" {
		if s.MediaPath != "" || s.Mimetype != "" {
			return nil, fmt.Errorf("data lampiran tidak lengkap; buat ulang status dengan media yang benar")
		}
		return nil, nil
	}
	if (s.MediaType != "image" && s.MediaType != "video") || s.MediaPath == "" {
		return nil, fmt.Errorf("lampiran status tidak tersedia; unggah ulang media")
	}
	if (s.MediaType == "video" && s.Mimetype != "video/mp4") || (s.MediaType == "image" && !strings.HasPrefix(s.Mimetype, "image/")) {
		return nil, fmt.Errorf("jenis lampiran tidak sesuai data status; unggah ulang media")
	}
	f, err := os.Open(s.MediaPath)
	if err != nil {
		return nil, fmt.Errorf("file media tidak ditemukan atau tidak dapat dibaca; unggah ulang media")
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, services.StatusVideoMaxBytes+1))
	if err != nil || len(data) == 0 || len(data) > services.StatusVideoMaxBytes {
		return nil, fmt.Errorf("file media kosong, terlalu besar, atau tidak dapat dibaca")
	}
	return data, nil
}

func sendScheduledStatus(ctx context.Context, s models.ScheduledStatus) error {
	defer services.WA(s.AgentID).HoldAccount()()
	var owned int64
	if err := database.DB.Model(&models.ScheduledStatus{}).Where("agent_id = ? AND id = ? AND status = ?", s.AgentID, s.ID, "running").Count(&owned).Error; err != nil || owned != 1 {
		return services.ErrWAAccountChanged
	}
	data, err := readScheduledStatusMedia(s)
	if err != nil {
		return err
	}
	return services.WA(s.AgentID).PostStatusBefore(ctx, s.Text, s.Mimetype, data, startDeadline(s.RunAt, s.StartBy))
}
