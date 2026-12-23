// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func inboxJobs(id uint, account, sender string) *gorm.DB {
	return database.DB.Model(&models.InboxJob{}).Where("agent_id=? AND account=? AND sender=?", id, account, sender)
}
func ListInboxJobs(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	account := activeOrStoredAccount(id)
	sender := c.Query("sender")
	var jobs, history []models.InboxJob
	const active = "status IN ('scheduled','paused','sending')"
	db := inboxJobs(id, account, sender).Session(&gorm.Session{})
	if db.Where(active).Order("due_at,id").Find(&jobs).Error != nil ||
		db.Where("NOT ("+active+")").Order("updated_at DESC,id DESC").Limit(50).Find(&history).Error != nil {
		c.JSON(500, gin.H{"error": "Jadwal belum bisa dimuat."})
		return
	}
	jobs = append(jobs, history...)
	rows := make([]gin.H, 0, len(jobs))
	for _, j := range jobs {
		rows = append(rows, gin.H{"job": j, "can_edit": j.Kind == "manual" && (j.OwnerID == currentUserID(c) || isTenantAdmin(c))})
	}
	c.JSON(200, gin.H{"data": rows})
}

func ChangeInboxJob(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req inboxJobRequest
	account := activeOrStoredAccount(id)
	uid := currentUserID(c)
	if !bindInboxJob(c, &req) {
		return
	}
	if account == "" || uid == 0 || req.Sender == "" {
		c.JSON(400, gin.H{"error": "Periksa nomor dan jadwal."})
		return
	}
	if req.Action != "create" {
		q := inboxJobs(id, account, req.Sender).Where("id=? AND kind='manual'", req.ID)
		if !isTenantAdmin(c) {
			q = q.Where("owner_id=?", uid)
		}
		changes := map[string]any{}
		var next string
		switch req.Action {
		case "pause":
			next = "paused"
			q = q.Where("status='scheduled'")
		case "resume":
			next = "scheduled"
			var paused models.InboxJob
			q = q.Where("status='paused'")
			if q.Session(&gorm.Session{}).First(&paused).Error != nil {
				c.JSON(409, gin.H{"error": "Jadwal sudah berubah."})
				return
			}
			q = q.Where("due_at=?", paused.DueAt)
			if now := time.Now(); !paused.DueAt.After(now) {
				due, ok := nextInboxTime(paused, now)
				if !ok {
					c.JSON(409, gin.H{"error": "Waktu pengiriman sudah lewat."})
					return
				}
				changes["due_at"] = due
			}
			changes["reason"] = ""
		case "cancel":
			next = "cancelled"
			q = q.Where("status IN ('paused','scheduled')")
		default:
			c.JSON(400, gin.H{"error": "Tindakan tidak tersedia."})
			return
		}
		changes["status"] = next
		r := q.Updates(changes)
		if r.Error != nil || r.RowsAffected != 1 {
			c.JSON(409, gin.H{"error": "Jadwal sudah berubah atau waktunya lewat. Periksa kembali."})
			return
		}
		c.JSON(200, gin.H{"ok": true})
		return
	}
	if _, ok := directInboxPeer(c, id, req.Sender); !ok {
		return
	}
	req.Body = strings.TrimSpace(req.Body)
	if len(req.RequestID) < 8 || len(req.RequestID) > 96 || (req.Body == "" && req.File == nil && req.Location == nil) || utf8.RuneCountInString(req.Body) > 4096 || !req.DueAt.After(time.Now()) || req.DueAt.After(time.Now().AddDate(1, 0, 0)) {
		c.JSON(400, gin.H{"error": "Isi pesan dan pilih waktu mendatang dalam satu tahun."})
		return
	}
	if err := services.FollowUpRecipientAllowed(c.Request.Context(), id, req.Sender); err != nil {
		c.JSON(409, gin.H{"error": err.Error()})
		return
	}
	if services.WA(id).InboxBlocked(req.Sender) {
		c.JSON(409, gin.H{"error": "Kontak diblokir."})
		return
	}
	// Match the scheduler's clock, call jobs and MySQL loc=Local. SQLite
	// compares stored datetime strings before accounting for a UTC offset.
	j := models.InboxJob{AgentID: id, Account: account, Sender: req.Sender, OwnerID: uid, Body: req.Body, ContextToken: req.ContextToken, DueAt: req.DueAt.Local().Truncate(time.Second), Kind: "manual", Status: "scheduled", Token: services.FollowUpKey("inbox", fmt.Sprint(id), account, fmt.Sprint(uid), req.RequestID)}
	if req.ContextToken != "" && (req.Recurrence != "" || req.Location != nil || req.File != nil) {
		c.JSON(400, gin.H{"error": "Draf AI hanya untuk satu pesan teks."})
		return
	}
	j.Recurrence, j.TimeZone, j.RepeatUntil = req.Recurrence, req.TimeZone, req.RepeatUntil
	if j.Recurrence != "" {
		first := j.DueAt
		j.FirstDueAt = &first
	}
	if _, err := repeatZone(j); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	if j.Recurrence != "" {
		if _, ok := nextInboxTime(j, j.DueAt); !ok {
			c.JSON(400, gin.H{"error": "Pilih tanggal akhir yang mencakup setidaknya dua pengiriman."})
			return
		}
	}
	var a models.Agent
	if database.DB.First(&a, id).Error != nil || !inboxAuthorAllowed(database.DB, j, a) {
		c.JSON(409, gin.H{"error": "Percakapan sudah ditangani CS lain atau akses berubah."})
		return
	}
	if err := checkDraftContext(c.Request.Context(), j, a); err != nil {
		c.JSON(409, gin.H{"error": err.Error()})
		return
	}
	if err := prepareScheduledPayload(&j, req); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	r := database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&j)
	if r.Error != nil {
		if j.MediaPath != "" {
			_ = os.Remove(j.MediaPath)
		}
		c.JSON(500, gin.H{"error": "Jadwal belum tersimpan."})
		return
	}
	if r.RowsAffected == 0 {
		if j.MediaPath != "" {
			_ = os.Remove(j.MediaPath)
		}
		var old models.InboxJob
		if inboxJobs(id, account, req.Sender).Where("token=?", j.Token).First(&old).Error != nil || !sameInboxSeries(old, j) {
			c.JSON(409, gin.H{"error": "Permintaan sudah dipakai oleh jadwal lain."})
			return
		}
		j = old
	}
	c.JSON(200, gin.H{"data": j})
}

func sameInboxSeries(old, j models.InboxJob) bool {
	first := old.DueAt
	if old.FirstDueAt != nil {
		first = *old.FirstDueAt
	}
	return old.MediaType == j.MediaType && old.MediaHash == j.MediaHash && old.FileName == j.FileName && old.Mimetype == j.Mimetype && old.LocationJSON == j.LocationJSON &&
		old.Body == j.Body && old.ContextToken == j.ContextToken && first.Equal(j.DueAt) && old.Recurrence == j.Recurrence && old.TimeZone == j.TimeZone && old.RepeatUntil == j.RepeatUntil
}

func startInboxScheduler(ctx context.Context) {
	tick := time.NewTicker(10 * time.Second)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-tick.C:
			safeRun("inboxScheduler", func() { processInboxJobs(ctx, now) })
		}
	}
}

func processInboxJobs(ctx context.Context, now time.Time) {
	db := database.DB.WithContext(ctx)
	if err := db.Model(&models.InboxJob{}).Where("status='sending' AND updated_at<?", now.Add(-5*time.Minute)).Updates(map[string]any{"status": "uncertain", "reason": "Periksa chat sebelum mengirim lagi."}).Error; err != nil {
		logIfErr(err, "pemulihan jadwal Inbox")
		return
	}
	if err := advanceMissedInboxJobs(db, now); err != nil {
		logIfErr(err, "pengulangan jadwal Inbox")
		return
	}
	if err := db.Model(&models.InboxJob{}).Where("recurrence='' AND ((status='paused' AND due_at<=?) OR (status='scheduled' AND (due_at<? OR (kind<>'manual' AND due_at<?))))", now, now.Add(-15*time.Minute), now.Add(-2*time.Minute)).Updates(map[string]any{"status": "expired", "reason": "Batas waktu pengiriman lewat."}).Error; err != nil {
		logIfErr(err, "kedaluwarsa jadwal Inbox")
		return
	}
	// Offline numbers must not occupy all available slots on every tick.
	var agents []uint
	due := db.Model(&models.InboxJob{}).Where("status='scheduled' AND due_at<=?", now).Session(&gorm.Session{})
	if err := due.Distinct("agent_id").Pluck("agent_id", &agents).Error; err != nil {
		logIfErr(err, "daftar nomor terjadwal")
		return
	}
	for _, id := range agents {
		if ctx.Err() != nil {
			return
		}
		device := services.WA(id)
		if !device.IsConnected() {
			continue
		}
		var jobs []models.InboxJob
		if err := due.Where("agent_id=?", id).Order("due_at,id").Limit(25).Find(&jobs).Error; err != nil {
			logIfErr(err, "ambil jadwal Inbox")
			continue
		}
		for _, j := range jobs {
			if ctx.Err() != nil || !device.IsConnected() {
				break
			}
			func() {
				defer device.HoldAccount()()
				if !device.IsConnected() {
					return
				}
				runInboxJob(ctx, j, senderFor(id, device), device.InboxBlockStatus)
			}()
		}
	}
}

func inboxAuthorAllowed(db *gorm.DB, j models.InboxJob, a models.Agent) bool {
	var count int64
	if j.OwnerID == 0 || conversationUsers(db, a).Where("users.id=?", j.OwnerID).Count(&count).Error != nil || count != 1 {
		return false
	}
	// Match the manual reply rules even for admins. A different CS may
	// have picked up the conversation since the schedule was created.
	var work models.ConversationWork
	if db.Where("agent_id=? AND sender=? AND status='open'", j.AgentID, j.Sender).Limit(1).Find(&work).Error != nil {
		return false
	}
	owner := effectiveConversationOwner(db, a, work)
	if owner == 0 {
		var handoff models.Handoff
		if db.Where("agent_id=? AND sender=?", j.AgentID, j.Sender).Limit(1).Find(&handoff).Error != nil {
			return false
		}
		owner = effectiveConversationOwner(db, a, models.ConversationWork{AssignedUserID: handoff.AssignedUserID})
	}
	return owner == 0 || owner == j.OwnerID
}

func checkDraftContext(ctx context.Context, j models.InboxJob, a models.Agent) error {
	if j.ContextToken == "" {
		return nil
	}
	if !j.CreatedAt.IsZero() {
		if bought, err := orderedSince(database.DB.WithContext(ctx), a.TenantID, j.AgentID, j.Sender, j.CreatedAt); err != nil || bought {
			return errors.New("Periksa pesanan terbaru sebelum mengirim draf AI.")
		}
		if activeConversation(j.AgentID, j.Sender) {
			return errors.New("Chat sedang aktif. Tinjau ulang draf AI.")
		}
	}
	latest, err := services.ReadFollowUpContext(ctx, j.AgentID, j.Sender)
	if !a.AIEnabled || err != nil {
		return errors.New("Draf AI belum bisa diperiksa.")
	}
	revision, err := followUpRevision(ctx, a, j.Sender, latest.Token)
	if err != nil || revision != j.ContextToken {
		return errors.New("Chat, pengaturan AI, atau informasi bisnis berubah. Tinjau ulang draf.")
	}
	return nil
}

type blockStatus func(context.Context, string) (bool, error)

func checkInboxJob(ctx context.Context, j models.InboxJob, account string, blocked blockStatus) error {
	db := database.DB.WithContext(ctx)
	var a models.Agent
	if account == "" || j.Account != account || j.Sender == account || services.IsWhatsAppServiceSender(j.Sender) || db.First(&a, j.AgentID).Error != nil || agentAccount(a) != account {
		return errors.New("Nomor WhatsApp berubah.")
	}
	if j.Recurrence != "" {
		loc, err := repeatZone(j)
		if err != nil {
			return err
		}
		if time.Now().In(loc).Format(time.DateOnly) > j.RepeatUntil {
			return errors.New("Periode pengulangan berakhir.")
		}
	}
	ttl := 15 * time.Minute
	if j.Kind == "manual" {
		if err := checkDraftContext(ctx, j, a); err != nil {
			return err
		}
		if !inboxAuthorAllowed(db, j, a) {
			return errors.New("Izin pengirim atau penanggung jawab berubah.")
		}
	} else {
		ttl = 2 * time.Minute
		if !callReplyAllowed(db, j) {
			return errors.New("Panggilan sudah ditangani atau pengaturan berubah.")
		}
	}
	if time.Since(j.DueAt) > ttl {
		return errors.New("Batas waktu pengiriman lewat.")
	}
	if err := services.FollowUpRecipientAllowed(ctx, j.AgentID, j.Sender); err != nil {
		return err
	}
	if b, e := blocked(ctx, j.Sender); e != nil || b {
		return errors.New("Nomor diblokir atau statusnya tidak tersedia.")
	}
	return nil
}

func runInboxJob(parent context.Context, j models.InboxJob, s gateway.Sender, blocked blockStatus) {
	timeout := 30 * time.Second
	if j.MediaPath != "" {
		timeout = 2 * time.Minute
	}
	ctx, cancel := context.WithTimeout(parent, timeout)
	defer cancel()
	scoped := func() *gorm.DB {
		q := inboxJobs(j.AgentID, j.Account, j.Sender).Where("id=? AND token=?", j.ID, j.Token)
		if j.Recurrence != "" {
			q = q.Where("due_at=?", j.DueAt)
		}
		return q
	}
	claim := scoped().Where("status='scheduled' AND due_at<=?", time.Now()).Update("status", "sending")
	if claim.Error != nil || claim.RowsAffected != 1 {
		return
	}
	// A batch can cross the grace period while earlier chats are sending.
	// Skip only this occurrence before reserving a delivery.
	if now := time.Now(); j.Recurrence != "" && now.Sub(j.DueAt) > 15*time.Minute {
		logIfErr(scoped().Where("status='sending'").Updates(skipInboxOccurrence(j, now)).Error, "jadwal Inbox terlewat")
		return
	}
	finish := func(status, reason string) {
		changes := map[string]any{"status": status, "reason": reason}
		if status == "sent" && j.Recurrence != "" {
			sentAt := time.Now()
			changes["sent_count"] = j.SentCount + 1
			changes["last_sent_at"] = sentAt
			if due, ok := nextInboxTime(j, sentAt); ok {
				changes["due_at"] = due
				changes["status"] = "scheduled"
			}
		}
		logIfErr(scoped().Where("status='sending'").Updates(changes).Error, "status jadwal Inbox")
	}
	check := func() error { return checkInboxJob(ctx, j, s.Account, blocked) }
	if err := check(); err != nil {
		finish("cancelled", err.Error())
		return
	}
	body := j.Body
	if j.Kind == "missed" {
		var stillValid func() bool
		body, stillValid = adaptiveMissedReply(ctx, j)
		check = func() error {
			if !stillValid() {
				return errors.New("Konteks panggilan berubah.")
			}
			return checkInboxJob(ctx, j, s.Account, blocked)
		}
		if err := check(); err != nil {
			finish("cancelled", err.Error())
			return
		}
	}
	key := j.Token
	if j.Recurrence != "" {
		key = services.FollowUpKey(j.Token, j.DueAt.UTC().Format(time.RFC3339))
	}
	msg := services.Outbound{To: j.Sender, Type: "text", Text: body, Immediate: true, Automatic: j.Kind != "manual", BeforeSend: check}
	if err := loadScheduledPayload(j, &msg); err != nil {
		finish("failed", err.Error())
		return
	}
	fingerprint := []string{j.Sender, body}
	if j.MediaType != "" {
		fingerprint = append(fingerprint, j.MediaType, j.MediaHash, j.FileName, j.Mimetype, j.LocationJSON)
	}
	req, err := gateway.NewRequest(j.AgentID, "inbox_job", key, fingerprint)
	if err != nil {
		finish("failed", "Permintaan tidak valid.")
		return
	}
	result, err := s.SendWithReservation(ctx, req, msg, func(tx *gorm.DB, d models.GatewayDelivery) error {
		r := tx.Model(&models.InboxJob{}).Where("id=? AND agent_id=? AND account=? AND status='sending'", j.ID, j.AgentID, j.Account).Update("wa_msg_id", d.MessageID)
		if r.Error != nil {
			return r.Error
		}
		if r.RowsAffected != 1 {
			return gateway.ErrAlreadyClaimed
		}
		return nil
	})
	if err != nil && result.MessageID == "" {
		finish("failed", "Pengiriman dihentikan sebelum pesan dikirim.")
		return
	}
	if err != nil || result.MessageID == "" {
		finish("uncertain", "Periksa chat sebelum mengirim lagi.")
		return
	}
	now := time.Now()
	if j.Kind == "manual" {
		pauseAIForManualReply(j.AgentID, j.Sender)
	}
	row := models.ChatHistory{AgentID: j.AgentID, Sender: j.Sender, Reply: body, FromHuman: j.Kind == "manual", WAMsgID: result.MessageID, DeliveryStatus: "sent", CreatedAt: now}
	row.MediaType, row.MediaPath, row.Mimetype, row.FileName = j.MediaType, j.MediaPath, j.Mimetype, j.FileName
	if row.MediaPath != "" {
		_ = os.Chtimes(row.MediaPath, now, now)
		if row.Reply == "" {
			row.Reply = mediaPlaceholder(j.MediaType, j.FileName)
			if j.MediaType == "audio" {
				row.Reply = "🎵 Audio"
			}
		}
	}
	err = database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error
	if err != nil {
		finish("sent", "Terkirim. Riwayat belum tersimpan.")
		return
	}
	reconcileBufferedReceipt(j.AgentID, result.MessageID)
	recordConversationResponse(j.AgentID, j.Sender, now, j.Kind == "manual")
	touchInboxLastMsg(j.AgentID, j.Sender, now)
	publishInboxEvent(j.AgentID, j.Sender, "message")
	finish("sent", "")
}
