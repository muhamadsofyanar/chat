// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"errors"
	"log"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"gorm.io/gorm"
)

// Local safeguards, independent of WhatsApp's account restrictions. A single
// agent lock serializes blast attempts. Rebuild the window from persisted
// outcomes so a new campaign or a restart cannot reset it.
const (
	blastLookback             = 15 * time.Minute
	blastSampleSize           = 10
	holdFailures    blastHold = "safety_failures"
	holdStops       blastHold = "safety_stops"
	holdUnknown     blastHold = "safety_uncertain"
	holdUnavailable blastHold = "safety_unavailable"
)

type blastHold string

func (h blastHold) Error() string {
	switch h {
	case holdStops:
		return "Beberapa penerima meminta berhenti. Tinjau izin kontak sebelum melanjutkan Blast."
	case holdFailures:
		return "Beberapa pengiriman gagal. Periksa nomor pengirim dan daftar penerima."
	case holdUnknown:
		return "Ada pengiriman yang belum terkonfirmasi. Periksa riwayat sebelum melanjutkan Blast."
	default:
		return "Perlindungan Blast belum dapat diperiksa. Coba lagi nanti."
	}
}

type blastProtection struct {
	Reason    blastHold  `json:"reason,omitempty"`
	ReviewAt  *time.Time `json:"review_at,omitempty"`
	Samples   int        `json:"samples"`
	Failed    int        `json:"failed"`
	Uncertain int        `json:"uncertain"`
	Stops     int        `json:"stops"`
}

func senderBlastProtection(db *gorm.DB, agentID uint, account string, now time.Time) blastProtection {
	// Read at most ten outcomes. Exclude skipped rows, validation errors
	// without an attempt and messages already being prepared.
	var rows []struct {
		AttemptedAt time.Time
		Status      string
		Number      string
	}
	err := db.Model(&models.BroadcastRecipient{}).
		Select("attempted_at,status,number").
		Where("agent_id = ? AND account = ? AND attempted_at > ? AND status IN ?", agentID, account, now.Add(-blastLookback), []string{"sent", "failed", "uncertain"}).
		Order("attempted_at DESC, id DESC").Limit(blastSampleSize).Scan(&rows).Error
	if err != nil {
		return blastProtection{Reason: holdUnavailable}
	}
	numbers := make([]string, 0, len(rows))
	for _, r := range rows {
		if r.Status == "sent" && !services.IsGroupJID(r.Number) {
			numbers = append(numbers, r.Number)
		}
	}
	// Only count a request to stop once, after an actual send.
	stops := map[string]time.Time{}
	if len(numbers) > 0 {
		var withdrawals []models.OptOut
		if err := db.Select("sender,created_at").Where("agent_id = ? AND sender IN ? AND created_at > ?", agentID, numbers, now.Add(-blastLookback)).Find(&withdrawals).Error; err != nil {
			return blastProtection{Reason: holdUnavailable}
		}
		for _, stop := range withdrawals {
			stops[stop.Sender] = stop.CreatedAt
		}
	}
	p := blastProtection{Samples: len(rows)}
	// The latest expiry of the active rules is the earliest time to
	// re-evaluate. A late acknowledgement can clear uncertainty sooner.
	hold := func(reason blastHold, at time.Time) {
		until := at.Add(blastLookback)
		if p.ReviewAt == nil || until.After(*p.ReviewAt) {
			p.Reason, p.ReviewAt = reason, &until
		}
	}

	for i, r := range rows {
		switch r.Status {
		case "uncertain":
			p.Uncertain++
			hold(holdUnknown, r.AttemptedAt)
		case "failed":
			p.Failed++
			if (i == 2 && p.Failed == 3) || p.Failed == 4 {
				hold(holdFailures, r.AttemptedAt)
			}
		case "sent":
			if stop, ok := stops[r.Number]; ok && !stop.Before(r.AttemptedAt) {
				delete(stops, r.Number)
				p.Stops++
				if p.Stops == 2 {
					hold(holdStops, r.AttemptedAt)
				}
			}
		}
	}
	return p
}

func poolBlastHold(db *gorm.DB, pool []uint) blastHold {
	now := time.Now()
	for _, id := range pool {
		if reason := senderBlastProtection(db, id, activeOrStoredAccount(id), now).Reason; reason != "" {
			return reason
		}
	}
	return ""
}

var (
	errBlastStop    = errors.New("opt-out")
	errBlastConsent = errors.New("izin kontak tidak aktif")
)

// Also run after media preparation and before each optional product action.
// A STOP on any sender in the pool applies to the entire campaign.
func checkBlastRecipient(db *gorm.DB, b models.Broadcast, pool []uint, number string) error {
	if b.TargetType == "group" {
		return nil
	}
	var stopped int64
	if err := db.Model(&models.OptOut{}).Where("agent_id IN ? AND sender = ?", pool, number).Count(&stopped).Error; err != nil {
		return holdUnavailable
	}
	if stopped > 0 {
		return errBlastStop
	}
	var n int64
	q := db.Model(&models.ContactConsent{}).Where("number = ?", number)
	if b.ConsentCategory != "" {
		q = q.Where("agent_id = ? AND category = ? AND revoked_at IS NULL", b.AgentID, b.ConsentCategory)
	} else {
		// Uncategorized campaigns must still honor explicit withdrawals.
		q = q.Where("agent_id IN ? AND revoked_at IS NOT NULL", pool)
	}
	if err := q.Count(&n).Error; err != nil {
		return holdUnavailable
	}
	if (b.ConsentCategory != "" && n == 0) || (b.ConsentCategory == "" && n > 0) {
		return errBlastConsent
	}
	return nil
}

func skipBlockedRecipient(id uint, err error) bool {
	if !errors.Is(err, errBlastStop) && !errors.Is(err, errBlastConsent) {
		return false
	}
	markRecipient(id, "skipped", err.Error())
	return true
}

func blastHoldForError(err error) blastHold {
	var reason blastHold
	switch {
	case errors.As(err, &reason):
		return reason
	case errors.Is(err, gateway.ErrUnknown):
		return holdUnknown
	case errors.Is(err, gateway.ErrStore):
		return holdUnavailable
	}
	return ""
}

// Safety pauses require manual review, even across a process restart. Never
// overwrite cancellation, expiry, or an account-change hold.
func pauseProtectedBlast(id uint, reason blastHold) {
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		r := tx.Model(&models.Broadcast{}).
			Where("id = ? AND status = ? AND COALESCE(pause_reason, '') <> ?", id, models.BroadcastRunning, "account_changed").
			Updates(map[string]any{"status": models.BroadcastInterrupted, "pause_reason": string(reason), "paused_at": time.Now(), "pause_code": 0})
		if r.Error != nil || r.RowsAffected == 0 {
			return r.Error
		}
		return tx.Model(&models.ScheduledMessage{}).
			Where("broadcast_id = ? AND status = ?", id, models.BroadcastRunning).Update("status", models.BroadcastInterrupted).Error
	})
	if err != nil {
		log.Printf("Blast %d gagal menyimpan jeda perlindungan: %v", id, err)
	}
	refreshBroadcastCounts(id)
	if isBroadcastCancelRequested(id) {
		finalizeCancelledBroadcast(id)
	}
}

// The shared stop flag takes effect before storing quarantine details.
// A worker already waiting for a connection or preparing media checks it too.
func (c *broadcastCampaign) stopForRestriction(agentID uint, err error) bool {
	action, code := classifyBroadcastSendError(err)
	if action != broadcastErrorWARestricted {
		return false
	}
	c.deviceBlocked.Store(true)
	c.halted.Store(true)
	if errors.Is(err, services.ErrWARestricted) {
		return true
	}
	reason := quarantineHard
	if code == 429 {
		reason = quarantineSoft
	}
	c.quarantine(agentID, reason, code)
	return true
}

func (c *broadcastCampaign) hold(reason blastHold) {
	c.protection.CompareAndSwap(nil, &reason)
	c.halted.Store(true)
}
