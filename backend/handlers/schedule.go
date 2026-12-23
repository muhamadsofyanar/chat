// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"encoding/json"
	"io"
	"log"
	"strconv"
	"strings"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type scheduleRecipient = services.MessageRecipient

// CreateSchedule menjadwalkan broadcast untuk waktu tertentu (multipart, bisa dengan lampiran).
func CreateSchedule(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	tid := currentTenantID(c)

	productIDRaw := strings.TrimSpace(c.PostForm("product_id"))
	message, productMediaType, productMediaPath, productFileName, productMimetype, productErr := productBroadcastPayload(id, productIDRaw, c.PostForm("message"))
	if productErr != nil {
		c.JSON(400, gin.H{"error": productErr.Error()})
		return
	}
	productID, productButtonsJSON, productButtonsErr := productBroadcastButtons(id, productIDRaw)
	if productButtonsErr != nil {
		c.JSON(400, gin.H{"error": productButtonsErr.Error()})
		return
	}
	manualFile, _ := c.FormFile("file")
	manualAudio := false
	if manualFile != nil {
		_, manualAudio = audioUploadType(manualFile.Filename, manualFile.Header.Get("Content-Type"))
	}
	if strings.TrimSpace(message) == "" && !manualAudio {
		c.JSON(400, gin.H{"error": "Pesan wajib diisi"})
		return
	}
	runAt, err := time.Parse(time.RFC3339, c.PostForm("run_at"))
	if err != nil {
		c.JSON(400, gin.H{"error": "Waktu jadwal tidak valid"})
		return
	}
	if !runAt.After(time.Now()) {
		c.JSON(400, gin.H{"error": "Waktu jadwal sudah lewat"})
		return
	}
	startBy, sendUntil, err := parseScheduleWindow(c, runAt, true)
	if err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	// target_type: "group" = post ke dalam grup (penerima = JID grup), selain itu nomor pribadi.
	targetType := "number"
	if c.PostForm("target_type") == "group" {
		targetType = "group"
	}

	var reqRecipients []scheduleRecipient
	if json.Unmarshal([]byte(c.PostForm("recipients")), &reqRecipients) != nil || len(reqRecipients) == 0 {
		c.JSON(400, gin.H{"error": "Penerima wajib diisi"})
		return
	}
	if len(reqRecipients) > 1000 {
		c.JSON(400, gin.H{"error": "Maksimal 1000 penerima per jadwal"})
		return
	}
	seen := map[string]bool{}
	clean := make([]scheduleRecipient, 0, len(reqRecipients))
	for _, r := range reqRecipients {
		var key string
		if targetType == "group" {
			// Penerima grup: kolom Number berisi JID grup. Jangan normalisasi sebagai nomor.
			key = strings.TrimSpace(r.Number)
			if key == "" || !services.IsGroupJID(key) || seen[key] {
				continue
			}
		} else {
			key = services.NormalizePhone(r.Number)
			if valid, _ := services.ValidatePhoneForWA(key); !valid || seen[key] {
				continue
			}
		}
		seen[key] = true
		clean = append(clean, scheduleRecipient{Number: key, Name: strings.TrimSpace(r.Name), Variables: r.Variables})
	}
	if len(clean) == 0 {
		if targetType == "group" {
			c.JSON(400, gin.H{"error": "Tidak ada grup valid"})
		} else {
			c.JSON(400, gin.H{"error": "Tidak ada nomor valid"})
		}
		return
	}
	if err := services.ValidateMessageRecipients(message, clean); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	minD, _ := strconv.Atoi(c.PostForm("min_delay"))
	maxD, _ := strconv.Atoi(c.PostForm("max_delay"))
	minD, maxD = normalizeBroadcastDelay(minD, maxD)
	restEvery, _ := strconv.Atoi(c.PostForm("rest_every"))
	restDuration, _ := strconv.Atoi(c.PostForm("rest_duration"))
	restEvery, restDuration = normalizeBroadcastRest(restEvery, restDuration)

	// Jadwal murni: simpan apa adanya tanpa gating consent/risiko. Pengaman tetap
	// berjalan saat jadwal dieksekusi (fireScheduled -> runBroadcast): opt-out
	// (STOP) dilewati, kuota & jeda dihormati.
	recJSON, err := json.Marshal(clean)
	if err != nil {
		c.JSON(500, gin.H{"error": "Gagal menyiapkan penerima"})
		return
	}

	s := models.ScheduledMessage{
		TenantID: tid, AgentID: id, RunAt: runAt, Message: message, TargetType: targetType,
		StartBy: startBy, SendUntil: sendUntil,
		ProductID: productID, ProductButtonsJSON: productButtonsJSON,
		Recipients: string(recJSON), RecipientCount: len(clean),
		MinDelay: minD, MaxDelay: maxD, RestEvery: restEvery, RestDuration: restDuration, Status: "scheduled",
	}
	if productMediaPath != "" {
		s.MediaType = productMediaType
		s.MediaPath = productMediaPath
		s.FileName = productFileName
		s.Mimetype = productMimetype
	}
	if fh := manualFile; fh != nil {
		if productMediaPath != "" {
			c.JSON(400, gin.H{"error": "Produk tidak bisa digabung dengan lampiran file manual"})
			return
		}
		f, e := fh.Open()
		if e != nil {
			c.JSON(400, gin.H{"error": "Gagal membaca lampiran"})
			return
		}
		defer f.Close()
		data, readErr := io.ReadAll(io.LimitReader(f, (64<<20)+1))
		if readErr != nil || len(data) > 64<<20 {
			c.JSON(413, gin.H{"error": "Lampiran maksimal 64 MB"})
			return
		}
		s.Mimetype = fh.Header.Get("Content-Type")
		if s.Mimetype == "" {
			s.Mimetype = "application/octet-stream"
		}
		s.FileName = fh.Filename
		s.VoiceNote = c.PostForm("voice_note") == "true"
		seconds, secondsErr := requestedAudioSeconds(c)
		if secondsErr != nil {
			c.JSON(400, gin.H{"error": secondsErr.Error()})
			return
		}
		s.AudioSeconds = seconds
		audioMIME, isAudio, audioErr := validateAudioUpload(fh.Filename, s.Mimetype, data, s.VoiceNote)
		if audioErr != nil {
			c.JSON(400, gin.H{"error": audioErr.Error()})
			return
		}
		s.MediaType = "document"
		if isAudio {
			s.MediaType = "audio"
			s.Mimetype = audioMIME
			if strings.TrimSpace(message) != "" {
				c.JSON(400, gin.H{"error": "Audio dan voice note tidak mendukung caption. Jadwalkan teks secara terpisah."})
				return
			}
			s.Message = "🎵 Audio"
			if s.VoiceNote {
				s.Message = "🎤 Voice note"
			}
		} else if strings.HasPrefix(s.Mimetype, "image/") {
			s.MediaType = "image"
		} else if strings.HasPrefix(s.Mimetype, "video/") {
			s.MediaType = "video"
		}
		s.MediaPath = storeMedia(id, data, s.Mimetype, fh.Filename)
		if s.MediaPath == "" {
			c.JSON(500, gin.H{"error": "Lampiran gagal disimpan"})
			return
		}
	}
	if c.PostForm("voice_note") == "true" && s.MediaType != "audio" {
		c.JSON(400, gin.H{"error": "Voice note membutuhkan file Ogg/Opus"})
		return
	}
	if err := database.DB.Create(&s).Error; err != nil {
		log.Printf("Gagal membuat jadwal agent %d: %v", id, err)
		c.JSON(500, gin.H{"error": "Gagal membuat jadwal"})
		return
	}
	c.JSON(200, gin.H{"data": s})
}

// ListSchedules = daftar jadwal agent.
func ListSchedules(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var ss []models.ScheduledMessage
	query := database.DB.Omit("Recipients").Where("agent_id = ?", id)
	if c.Query("from") != "" || c.Query("until") != "" {
		// Local midnight boundaries for the visible calendar, including adjacent
		// weeks. Allow six weeks plus daylight saving changes, end exclusive.
		from, fromErr := time.Parse(time.RFC3339, c.Query("from"))
		until, untilErr := time.Parse(time.RFC3339, c.Query("until"))
		if fromErr != nil || untilErr != nil || !until.After(from) || until.Sub(from) > 43*24*time.Hour {
			c.JSON(400, gin.H{"error": "Rentang tanggal kalender tidak valid"})
			return
		}
		query = query.Where("run_at >= ? AND run_at < ?", from, until).Order("run_at, id")
	} else {
		// Keep the existing ordering and limit for clients without a calendar.
		query = query.Order("status = 'scheduled' DESC, CASE WHEN status = 'scheduled' THEN run_at END, run_at DESC, id DESC").Limit(300)
	}
	if err := query.Find(&ss).Error; err != nil {
		c.JSON(500, gin.H{"error": "Jadwal belum dapat dimuat"})
		return
	}
	for i := range ss {
		if ss[i].StartBy == nil {
			start := startDeadline(ss[i].RunAt, nil)
			ss[i].StartBy = &start
		}
	}
	c.JSON(200, gin.H{"data": ss})
}

// CancelSchedule membatalkan jadwal yang belum jalan.
func CancelSchedule(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	q := database.DB.Model(&models.ScheduledMessage{}).
		Where("id = ? AND agent_id = ? AND status = ?", c.Param("sid"), id, "scheduled").
		Update("status", "cancelled")
	if q.Error != nil {
		c.JSON(500, gin.H{"error": "Jadwal belum dapat dibatalkan"})
		return
	}
	if q.RowsAffected != 1 {
		c.JSON(409, gin.H{"error": "Jadwal sudah diproses atau tidak tersedia. Muat ulang kalender."})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

// StartScheduler memeriksa jadwal Blast dan Status tiap 15 detik, serta follow-up tiap menit.
func StartScheduler() {
	StartSchedulerCtx(context.Background())
}

// StartSchedulerCtx adalah versi lifecycle-aware dari scheduler; berhenti saat ctx dibatalkan.
func StartSchedulerCtx(ctx context.Context) {
	startStatusSchedulerCtx(ctx)
	go startInboxScheduler(ctx)
	go func() {
		safeRun("processDueSchedules", processDueSchedules)
		go safeRun("processDueFollowUps", processDueFollowUps)
		blast := time.NewTicker(15 * time.Second)
		defer blast.Stop()
		followUp := time.NewTicker(time.Minute)
		defer followUp.Stop()
		for {
			select {
			case <-ctx.Done():
				log.Println("Scheduler berhenti")
				return
			case <-blast.C:
				safeRun("processDueSchedules", processDueSchedules)
			case <-followUp.C:
				// Follow-up dijalankan terpisah agar tak menahan jadwal.
				go safeRun("processDueFollowUps", processDueFollowUps)
			}
		}
	}()
}

func processDueSchedules() {
	dispatchDueSchedules(time.Now(), func(id uint) bool { return services.WA(id).IsConnected() }, fireScheduled)
}

func dispatchDueSchedules(now time.Time, connected func(uint) bool, fire func(models.ScheduledMessage)) {
	if err := expireWaiting(database.DB, &models.ScheduledMessage{}, now); err != nil {
		log.Printf("Pemeriksaan batas jadwal gagal: %v", err)
		return
	}
	if err := expireIdleBlasts(database.DB, now); err != nil {
		log.Printf("Pemeriksaan batas antrean Blast gagal: %v", err)
	}
	var due []models.ScheduledMessage
	if err := database.DB.Where("status = ? AND run_at <= ?", "scheduled", now).Order("run_at, id").Find(&due).Error; err != nil {
		log.Printf("Scheduler query error: %v", err)
		return
	}
	for _, s := range due {
		if !connected(s.AgentID) {
			continue // WA belum tersambung -> tunda, coba lagi selama masih dalam batas waktu
		}
		fire(s)
	}
}

// fireScheduled membuat broadcast dari jadwal lalu menjalankannya.
func fireScheduled(s models.ScheduledMessage) {
	fireScheduledUsing(s, startBroadcastWorker)
}

func fireScheduledUsing(s models.ScheduledMessage, start func(uint, uint, int, int)) {
	deadline := startDeadline(s.RunAt, s.StartBy)
	if !time.Now().Before(deadline) {
		if err := expireWaiting(database.DB.Where("id = ? AND agent_id = ?", s.ID, s.AgentID), &models.ScheduledMessage{}, time.Now()); err != nil {
			log.Printf("Jadwal %d belum dapat ditandai kedaluwarsa: %v", s.ID, err)
		}
		return
	}
	var recs []scheduleRecipient
	if err := json.Unmarshal([]byte(s.Recipients), &recs); err != nil {
		log.Printf("Scheduler gagal parse penerima jadwal %d: %v", s.ID, err)
		_ = database.DB.Model(&models.ScheduledMessage{}).Where("id = ? AND status = ?", s.ID, "scheduled").Update("status", "failed").Error
		return
	}

	b := models.Broadcast{
		TenantID: s.TenantID, AgentID: s.AgentID, Message: s.Message, Status: "pending", TargetType: s.TargetType,
		ProductID: s.ProductID, ProductButtonsJSON: s.ProductButtonsJSON,
		MediaType: s.MediaType, MediaPath: s.MediaPath, FileName: s.FileName, Mimetype: s.Mimetype,
		VoiceNote: s.VoiceNote, AudioSeconds: s.AudioSeconds,
		ConsentCategory: s.ConsentCategory, ConsentSource: s.ConsentSource,
		RiskLevel: s.RiskLevel, RiskReasons: s.RiskReasons, RiskAcknowledged: s.RiskAcknowledged,
		OverrideReason: s.OverrideReason, OverrideBy: s.OverrideBy, OverrideAt: s.OverrideAt,
		MinDelay: s.MinDelay, MaxDelay: s.MaxDelay, RestEvery: s.RestEvery, RestDuration: s.RestDuration,
	}
	var recipients []models.BroadcastRecipient
	for _, r := range recs {
		recipients = append(recipients, models.BroadcastRecipient{AgentID: s.AgentID, Number: r.Number, Name: r.Name, Variables: r.Variables, Status: "pending"})
	}
	b.Total = len(recipients)
	// Claim and link atomically. A second scheduler can see the same due row
	// but cannot create another campaign, including across a process restart.
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		claim := tx.Model(&models.ScheduledMessage{}).
			Where("id = ? AND agent_id = ? AND status = ? AND broadcast_id IS NULL", s.ID, s.AgentID, "scheduled").Update("status", "running")
		if claim.Error != nil || claim.RowsAffected == 0 {
			return claim.Error
		}
		if !time.Now().Before(deadline) {
			return tx.Model(&models.ScheduledMessage{}).Where("id = ?", s.ID).
				Updates(map[string]any{"status": models.BroadcastExpired, "error": lateStartReason}).Error
		}
		if err := tx.Create(&b).Error; err != nil {
			return err
		}
		for i := range recipients {
			recipients[i].BroadcastID = b.ID
		}
		if len(recipients) > 0 {
			if err := tx.Create(&recipients).Error; err != nil {
				return err
			}
		}
		return tx.Model(&models.ScheduledMessage{}).Where("id = ?", s.ID).Update("broadcast_id", b.ID).Error
	})
	if err != nil {
		log.Printf("Scheduler gagal menjalankan jadwal %d: %v", s.ID, err)
		return
	}
	if b.ID == 0 {
		return
	}

	start(b.ID, s.AgentID, s.MinDelay, s.MaxDelay)
}

// CleanupStuckSchedules menandai jadwal yang "running" saat server mati sebagai interrupted.
func CleanupStuckSchedules() {
	if err := database.DB.Model(&models.ScheduledMessage{}).Where("status = ?", "running").Update("status", "interrupted").Error; err != nil {
		log.Printf("Cleanup stuck schedule gagal: %v", err)
	}
	if err := database.DB.Model(&models.ScheduledStatus{}).Where("status = ?", "running").Updates(map[string]any{"status": "interrupted", "error": "Proses terhenti sebelum hasil pengiriman tersimpan. Periksa Status WhatsApp sebelum membuat kiriman ulang."}).Error; err != nil {
		log.Printf("Cleanup stuck status gagal: %v", err)
	}
}
