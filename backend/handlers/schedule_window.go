// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"errors"
	"log"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

const (
	defaultStartGrace = 15 * time.Minute
	lateStartReason   = "Batas mulai terlewat. Pengiriman tidak dijalankan."
	lateResumeReason  = "Batas mulai atau lanjut terlewat. Penerima yang masih menunggu dilewati."
	lateEndReason     = "Batas akhir pengiriman tercapai. Penerima yang masih menunggu dilewati."
)

// A missing deadline is a legacy schedule, not permission to send an old
// campaign as soon as the server or phone comes back online.
func startDeadline(runAt time.Time, startBy *time.Time) time.Time {
	if startBy != nil {
		return *startBy
	}
	return runAt.Add(defaultStartGrace)
}

func parseScheduleWindow(c *gin.Context, runAt time.Time, blast bool) (*time.Time, *time.Time, error) {
	grace := defaultStartGrace
	if raw, ok := c.GetPostForm("late_minutes"); ok {
		minutes, err := strconv.Atoi(strings.TrimSpace(raw))
		if err != nil || minutes < 1 || minutes > 1440 {
			return nil, nil, errors.New("Toleransi keterlambatan harus 1 sampai 1.440 menit.")
		}
		grace = time.Duration(minutes) * time.Minute
	}
	start := runAt.Add(grace)
	var end *time.Time
	if raw := strings.TrimSpace(c.PostForm("send_until")); raw != "" {
		at, err := time.Parse(time.RFC3339, raw)
		if !blast || err != nil || !at.After(runAt) {
			return nil, nil, errors.New("Batas akhir pengiriman Blast harus setelah waktu mulai.")
		}
		end = &at
		if at.Before(start) {
			start = at
		}
	}
	return &start, end, nil
}

// Sweep before filtering online devices. Compare native timestamps (also on
// MySQL) and let cancellation and dispatch compete for the same scheduled row.
func expireWaiting(db *gorm.DB, model any, now time.Time) error {
	return db.Model(model).Where("status = ? AND (start_by <= ? OR (start_by IS NULL AND run_at <= ?))",
		"scheduled", now, now.Add(-defaultStartGrace)).
		Updates(map[string]any{"status": models.BroadcastExpired, "error": lateStartReason}).Error
}

// The start limit applies to a new worker, including one restored after a
// restart. Once sending has begun only the optional campaign end applies.
type blastWindow struct {
	startBy   time.Time
	sendUntil time.Time
}

func loadBlastWindow(db *gorm.DB, id uint) (blastWindow, error) {
	var s models.ScheduledMessage
	res := db.Select("run_at", "start_by", "send_until").Where("broadcast_id = ?", id).Limit(1).Find(&s)
	if res.Error != nil || res.RowsAffected == 0 {
		return blastWindow{}, res.Error
	}
	w := blastWindow{startBy: startDeadline(s.RunAt, s.StartBy)}
	if s.SendUntil != nil {
		w.sendUntil = *s.SendUntil
	}
	return w, nil
}

func (w blastWindow) expiredReason(now time.Time) string {
	if !w.sendUntil.IsZero() && !now.Before(w.sendUntil) {
		return lateEndReason
	}
	if !w.startBy.IsZero() && !now.Before(w.startBy) {
		return lateResumeReason
	}
	return ""
}

func (w blastWindow) check() error {
	if w.expiredReason(time.Now()) != "" {
		return services.ErrScheduleExpired
	}
	return nil
}

// Only the worker itself may expire a running campaign. Lock the campaign
// before its recipients, exactly as in SendRecipient. Preserve every terminal
// and in-flight delivery, including uncertain submissions and late receipts.
func expireLinkedBlast(db *gorm.DB, id uint, reason string, running bool) error {
	states := []string{models.BroadcastPending, models.BroadcastResuming, models.BroadcastInterrupted, models.BroadcastWARestricted}
	if running {
		states = append(states, models.BroadcastRunning)
	}
	return db.Transaction(func(tx *gorm.DB) error {
		q := tx.Model(&models.Broadcast{}).
			Where("id = ? AND status IN ? AND COALESCE(pause_reason, '') <> ?", id, states, "account_changed").
			Updates(map[string]any{"status": models.BroadcastExpired, "pause_reason": "schedule_expired"})
		if q.Error != nil || q.RowsAffected == 0 {
			return q.Error
		}
		if err := tx.Model(&models.BroadcastRecipient{}).Where("broadcast_id = ? AND status = ?", id, "pending").
			Updates(map[string]any{"status": "skipped", "error": reason, "delivery_status": ""}).Error; err != nil {
			return err
		}
		if err := gateway.RefreshCounts(tx, id); err != nil {
			return err
		}
		return tx.Model(&models.ScheduledMessage{}).Where("broadcast_id = ?", id).
			Updates(map[string]any{"status": models.BroadcastExpired, "error": reason}).Error
	})
}

// The caller may own a running campaign only after claiming it or while
// recovering a worker left behind by a previous process.
func (w blastWindow) stopIfLate(id uint, ownsRunning bool) bool {
	reason := w.expiredReason(time.Now())
	if reason == "" {
		return false
	}
	if err := expireLinkedBlast(database.DB, id, reason, ownsRunning); err != nil {
		log.Printf("Batas jadwal Blast %d belum tercatat: %v", id, err)
	} else if isBroadcastCancelRequested(id) {
		// Cancellation may have won the conditional update at this checkpoint.
		finalizeCancelledBroadcast(id)
	}
	return true
}

// An interrupted or queued campaign may have no live worker. Also release
// remaining recipients when its start/resume window has elapsed offline.
func expireIdleBlasts(db *gorm.DB, now time.Time) error {
	var jobs []models.ScheduledMessage
	err := db.Table("scheduled_messages s").
		Select("s.broadcast_id, s.start_by, s.run_at, s.send_until").
		Joins("JOIN broadcasts b ON b.id = s.broadcast_id AND b.agent_id = s.agent_id").
		Where("b.status IN ? AND COALESCE(b.pause_reason, '') <> ?", []string{models.BroadcastPending, models.BroadcastResuming, models.BroadcastInterrupted, models.BroadcastWARestricted}, "account_changed").
		Where("s.start_by <= ? OR (s.start_by IS NULL AND s.run_at <= ?)", now, now.Add(-defaultStartGrace)).
		Order("s.run_at, s.id").Limit(100).Find(&jobs).Error
	if err != nil {
		return err
	}
	for _, job := range jobs {
		reason := lateResumeReason
		if job.SendUntil != nil && !now.Before(*job.SendUntil) {
			reason = lateEndReason
		}
		if err := expireLinkedBlast(db, *job.BroadcastID, reason, false); err != nil {
			return err
		}
	}
	return nil
}
