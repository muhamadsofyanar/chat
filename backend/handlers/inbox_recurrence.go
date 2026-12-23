// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"errors"
	"time"
	_ "time/tzdata"

	"gorm.io/gorm"
	"wa-assistant/backend/models"
)

// RepeatUntil is an inclusive calendar date in the operator's IANA zone.
// Anchor every occurrence to the first day/time, so Jan 31 -> Feb 28 -> Mar 31.
func repeatZone(j models.InboxJob) (*time.Location, error) {
	invalid := errors.New("Periksa pengulangan, zona waktu, dan tanggal akhir.")
	if j.Recurrence == "" {
		if j.TimeZone != "" || j.RepeatUntil != "" {
			return nil, invalid
		}
		return nil, nil
	}
	if j.Kind != "manual" || j.ContextToken != "" {
		return nil, errors.New("Draf AI dan balasan panggilan hanya bisa dikirim sekali.")
	}
	switch j.Recurrence {
	case "daily", "weekly", "monthly":
	default:
		return nil, invalid
	}
	if j.FirstDueAt == nil || j.TimeZone == "" || j.TimeZone == "Local" || len(j.TimeZone) > 64 {
		return nil, invalid
	}
	zone, err := time.LoadLocation(j.TimeZone)
	if err != nil {
		return nil, invalid
	}
	if _, err = time.Parse(time.DateOnly, j.RepeatUntil); err != nil || j.RepeatUntil < j.FirstDueAt.In(zone).Format(time.DateOnly) {
		return nil, invalid
	}
	return zone, nil
}

func nextInboxTime(j models.InboxJob, after time.Time) (time.Time, bool) {
	loc, err := repeatZone(j)
	if err != nil || loc == nil {
		return time.Time{}, false
	}
	start := j.FirstDueAt.In(loc)
	if after.Before(j.DueAt) {
		after = j.DueAt
	}
	now := after.In(loc)
	y, m, d := start.Date()
	hour, minute, sec := start.Clock()
	// Jump directly to the current period even after a long outage.
	step := 1
	if j.Recurrence == "weekly" {
		step = 7
	}
	day := func(t time.Time) time.Time { return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC) }
	offset := int(day(now).Unix()-day(start).Unix()) / 86400 / step
	if j.Recurrence == "monthly" {
		offset = 12*(now.Year()-y) + int(now.Month()-m)
	}
	for ; ; offset++ {
		var date time.Time
		if j.Recurrence == "monthly" {
			month := m + time.Month(offset)
			last := time.Date(y, month+1, 0, 0, 0, 0, 0, time.UTC).Day()
			date = time.Date(y, month, min(d, last), 0, 0, 0, 0, time.UTC)
		} else {
			date = time.Date(y, m, d+offset*step, 0, 0, 0, 0, time.UTC)
		}
		if date.Format(time.DateOnly) > j.RepeatUntil || date.Year() > 9999 {
			return time.Time{}, false
		}
		candidate := time.Date(date.Year(), date.Month(), date.Day(), hour, minute, sec, 0, loc)
		// Skip a wall-clock time that does not exist during a DST jump.
		if candidate.Hour() != hour || candidate.Minute() != minute || candidate.Day() != date.Day() {
			continue
		}
		if candidate.After(after) {
			return candidate.Local(), true
		}
	}
}

// One row represents the whole series. Guard transitions by due time as well
// as status so a stale worker cannot consume a later occurrence.
func skipInboxOccurrence(j models.InboxJob, now time.Time) map[string]any {
	if due, ok := nextInboxTime(j, now); ok {
		return map[string]any{"status": j.Status, "due_at": due, "reason": "Pengiriman sebelumnya terlewat."}
	}
	return map[string]any{"status": "expired", "reason": "Periode pengulangan berakhir."}
}

func advanceMissedInboxJobs(db *gorm.DB, now time.Time) error {
	var rows []models.InboxJob
	err := db.Where("recurrence<>'' AND ((status='paused' AND due_at<=?) OR (status='scheduled' AND due_at<?))", now, now.Add(-15*time.Minute)).Find(&rows).Error
	if err != nil {
		return err
	}
	for _, j := range rows {
		changes := skipInboxOccurrence(j, now)
		if err := db.Model(&models.InboxJob{}).Where("id=? AND status=? AND due_at=?", j.ID, j.Status, j.DueAt).Updates(changes).Error; err != nil {
			return err
		}
	}
	return nil
}
