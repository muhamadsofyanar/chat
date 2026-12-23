// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math/rand"
	"os"
	"runtime/debug"
	"strconv"
	"strings"
	"sync"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// minBroadcastDelay = jeda minimum antar pesan (detik) yang dipaksakan demi keamanan nomor,
// berapa pun yang dikirim pengguna.
const minBroadcastDelay = 8

// Satu koneksi WhatsApp hanya boleh menjalankan satu worker Blast pada satu waktu.
// Broadcast berbeda tetap bisa berjalan paralel untuk agent/nomor yang berbeda,
// sementara antrean pada agent yang sama diproses serial agar jeda tidak saling
// menimpa dan urutan status penerima tetap deterministik.
var broadcastAgentLocks sync.Map // map[uint]*sync.Mutex

func broadcastAgentLock(agentID uint) *sync.Mutex {
	lock, _ := broadcastAgentLocks.LoadOrStore(agentID, &sync.Mutex{})
	return lock.(*sync.Mutex)
}

func startBroadcastWorker(broadcastID, agentID uint, minD, maxD int) {
	services.Go("runBroadcast", func() {
		runBroadcast(broadcastID, agentID, minD, maxD)
	})
}

func startResumeBroadcastWorker(broadcastID, agentID uint) {
	services.Go("resumeBroadcast", func() {
		resumeBroadcast(broadcastID, agentID)
	})
}

type broadcastSendErrorAction string

const (
	broadcastErrorFailed       broadcastSendErrorAction = "failed"
	broadcastErrorInterrupted  broadcastSendErrorAction = "interrupted"
	broadcastErrorWARestricted broadcastSendErrorAction = "wa_restricted"
)

// Kode server WhatsApp yang menandakan nomor/pengiriman sedang dibatasi
// (bukan gagal per-penerima). Worker rotasi mengkarantina nomor & failover.
var waRestrictionCodes = map[int]bool{
	401: true, // unauthorized / sesi bermasalah
	403: true, // forbidden
	429: true, // rate limited
	463: true, // pengiriman dibatasi (anti-spam WA)
}

func classifyBroadcastSendError(err error) (broadcastSendErrorAction, int) {
	if errors.Is(err, services.ErrWARestricted) {
		return broadcastErrorWARestricted, 0
	}
	if errors.Is(err, services.ErrWAOffline) {
		return broadcastErrorInterrupted, 0
	}
	if err == nil || recipientRejected(err) {
		return broadcastErrorFailed, 0
	}
	if code, ok := services.WAServerErrorCode(err); ok {
		if waRestrictionCodes[code] {
			return broadcastErrorWARestricted, code
		}
	}
	msg := strings.ToLower(err.Error())
	// Putus koneksi / sesi hilang / banned logout — hentikan nomor, jangan mark failed massal.
	for _, needle := range []string{
		"tidak terhubung", "belum login", "belum tersambung", "belum terhubung",
		"logged out", "not connected", "disconnected", "connection closed",
		"websocket", "no websocket",
	} {
		if strings.Contains(msg, needle) {
			return broadcastErrorInterrupted, 0
		}
	}
	// Restriksi/ban yang muncul sebagai teks error (tanpa kode whatsmeow).
	for _, needle := range []string{
		"rate limit", "rate-limit", "too many", "restricted", "forbidden",
		"banned", "blocked from sending", "spam", "not allowed to send",
	} {
		if strings.Contains(msg, needle) {
			return broadcastErrorWARestricted, 0
		}
	}
	return broadcastErrorFailed, 0
}

// CreateBroadcast membuat kampanye broadcast (multipart: bisa dengan lampiran) & menjalankannya di background.
func verifiedGroupRecipients(input []broadcastGuardRecipient, groups []services.WAGroup) ([]broadcastGuardRecipient, error) {
	joined := make(map[string]string, len(groups))
	for _, g := range groups {
		joined[g.JID] = g.Name
	}
	seen := make(map[string]bool)
	var accepted []broadcastGuardRecipient
	for _, r := range input {
		jid := strings.TrimSpace(r.Number)
		name, found := joined[jid]
		if !found || !services.IsGroupJID(jid) || len(jid) > 64 {
			return nil, fmt.Errorf("grup tidak tersedia untuk nomor ini, perbarui pilihan grup")
		}
		if !seen[jid] {
			r.Number, r.Name = jid, name
			accepted = append(accepted, r)
			seen[jid] = true
		}
	}
	return accepted, nil
}

func CreateBroadcast(c *gin.Context) {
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
	if productIDRaw != "" && (strings.TrimSpace(c.PostForm("contact_name")) != "" || strings.TrimSpace(c.PostForm("contact_number")) != "") {
		c.JSON(400, gin.H{"error": "Produk tidak bisa digabung dengan kartu kontak"})
		return
	}
	var reqRecipients []broadcastGuardRecipient
	if err := json.Unmarshal([]byte(c.PostForm("recipients")), &reqRecipients); err != nil || len(reqRecipients) == 0 {
		c.JSON(400, gin.H{"error": "Penerima wajib diisi"})
		return
	}
	if !services.WA(id).IsConnected() {
		c.JSON(400, gin.H{"error": "WhatsApp belum tersambung"})
		return
	}

	// Rotasi nomor dari form web. Nomor utama selalu menjadi anggota pertama;
	// nomor tambahan wajib milik tenant yang sama dan sedang tersambung.
	pool := []uint{id}
	seenAgents := map[uint]bool{id: true}
	if rawAgentIDs := strings.TrimSpace(c.PostForm("agent_ids")); rawAgentIDs != "" {
		var requestedAgentIDs []uint
		if err := json.Unmarshal([]byte(rawAgentIDs), &requestedAgentIDs); err != nil {
			c.JSON(400, gin.H{"error": "Daftar nomor rotasi tidak valid"})
			return
		}
		for _, aid := range requestedAgentIDs {
			if aid == 0 || seenAgents[aid] {
				continue
			}
			if !validateRotationAgent(c, aid) {
				return
			}
			if !services.WA(aid).IsConnected() {
				c.JSON(409, gin.H{"error": "Semua nomor rotasi harus tersambung sebelum Blast dimulai"})
				return
			}
			seenAgents[aid] = true
			pool = append(pool, aid)
		}
	}
	target := strings.TrimSpace(c.PostForm("target_type"))
	if target == "" {
		target = "number"
	}
	if target != "group" && target != "number" {
		c.JSON(400, gin.H{"error": "Jenis tujuan tidak dikenal"})
		return
	}
	if target == "group" && (len(pool) != 1 || c.PostForm("contact_number") != "" || c.PostForm("contact_name") != "") {
		c.JSON(400, gin.H{"error": "Blast grup memakai satu pengirim tanpa kartu kontak."})
		return
	}
	if broadcastBlocked(pool, target == "group") {
		c.JSON(409, gin.H{"error": services.ErrWARestricted.Error()})
		return
	}
	if reason := poolBlastHold(database.DB, pool); reason != "" {
		c.JSON(409, gin.H{"error": reason.Error(), "pause_reason": reason})
		return
	}
	var paused int64
	database.DB.Model(&models.Broadcast{}).
		Where("agent_id = ? AND status = ?", id, models.BroadcastWARestricted).Count(&paused)
	if paused > 0 {
		c.JSON(409, gin.H{"error": "Ada broadcast yang dijeda oleh WhatsApp. Lanjutkan atau batalkan broadcast tersebut terlebih dahulu."})
		return
	}
	if len(reqRecipients) > 1000 {
		c.JSON(400, gin.H{"error": "Maksimal 1000 penerima per broadcast"})
		return
	}

	minD, _ := strconv.Atoi(c.PostForm("min_delay"))
	maxD, _ := strconv.Atoi(c.PostForm("max_delay"))
	minD, maxD = normalizeBroadcastDelay(minD, maxD)
	restEvery, _ := strconv.Atoi(c.PostForm("rest_every"))
	restDuration, _ := strconv.Atoi(c.PostForm("rest_duration"))
	restEvery, restDuration = normalizeBroadcastRest(restEvery, restDuration)

	b := models.Broadcast{}

	b.TargetType = target
	var guardRecipients []broadcastGuardRecipient
	if target == "group" {
		if len(reqRecipients) > 200 {
			c.JSON(400, gin.H{"error": "Maksimal 200 grup per blast."})
			return
		}
		groups, err := services.WA(id).GetGroups()
		if err != nil {
			c.JSON(502, gin.H{"error": "Gagal memeriksa keanggotaan grup. Muat ulang daftar grup."})
			return
		}
		guardRecipients, err = verifiedGroupRecipients(reqRecipients, groups)
		if err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
	} else {
		for _, r := range reqRecipients {
			if strings.Contains(r.Number, "@g.us") {
				c.JSON(400, gin.H{"error": "Gunakan tujuan Grup WhatsApp untuk alamat grup."})
				return
			}
		}
		guardRecipients = normalizeGuardRecipients(reqRecipients)
	}
	if len(guardRecipients) == 0 {
		c.JSON(400, gin.H{"error": "Tidak ada nomor valid"})
		return
	}
	if err := services.ValidateMessageRecipients(message, guardRecipients); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	// The worker rechecks protections and withdrawals immediately before
	// delivery, including for campaigns created earlier or by the scheduler.
	b.TenantID = tid
	b.AgentID = id
	b.Message = message
	b.ProductID = productID
	b.ProductButtonsJSON = productButtonsJSON
	b.Status = "pending"
	b.Total = len(guardRecipients)
	b.MinDelay = minD
	b.MaxDelay = maxD
	b.RestEvery = restEvery
	b.RestDuration = restDuration
	if productMediaPath != "" {
		b.MediaType = productMediaType
		b.MediaPath = productMediaPath
		b.FileName = productFileName
		b.Mimetype = productMimetype
	}
	if len(pool) > 1 {
		poolJSON, err := json.Marshal(pool)
		if err != nil {
			c.JSON(500, gin.H{"error": "Gagal menyiapkan rotasi nomor"})
			return
		}
		b.AgentIDs = string(poolJSON)
	}

	// Simpan lampiran kalau ada.
	if fh := manualFile; fh != nil {
		if productMediaPath != "" {
			c.JSON(400, gin.H{"error": "Produk tidak bisa digabung dengan lampiran file manual"})
			return
		}
		if f, ferr := fh.Open(); ferr == nil {
			defer f.Close()
			data, readErr := io.ReadAll(io.LimitReader(f, (64<<20)+1))
			if readErr != nil || len(data) > 64<<20 {
				c.JSON(413, gin.H{"error": "Lampiran maksimal 64 MB"})
				return
			}
			b.Mimetype = fh.Header.Get("Content-Type")
			if b.Mimetype == "" {
				b.Mimetype = "application/octet-stream"
			}
			b.FileName = fh.Filename
			b.VoiceNote = c.PostForm("voice_note") == "true"
			seconds, secondsErr := requestedAudioSeconds(c)
			if secondsErr != nil {
				c.JSON(400, gin.H{"error": secondsErr.Error()})
				return
			}
			b.AudioSeconds = seconds
			audioMIME, isAudio, audioErr := validateAudioUpload(fh.Filename, b.Mimetype, data, b.VoiceNote)
			if audioErr != nil {
				c.JSON(400, gin.H{"error": audioErr.Error()})
				return
			}
			b.MediaType = "document"
			if isAudio {
				b.MediaType = "audio"
				b.Mimetype = audioMIME
				if strings.TrimSpace(message) != "" {
					c.JSON(400, gin.H{"error": "Audio dan voice note tidak mendukung caption. Kirim teks sebagai Blast terpisah."})
					return
				}
				b.Message = "🎵 Audio"
				if b.VoiceNote {
					b.Message = "🎤 Voice note"
				}
			} else if strings.HasPrefix(b.Mimetype, "image/") {
				b.MediaType = "image"
			} else if strings.HasPrefix(b.Mimetype, "video/") {
				b.MediaType = "video"
			}
			b.MediaPath = storeMedia(id, data, b.Mimetype, fh.Filename)
			if b.MediaPath == "" {
				c.JSON(500, gin.H{"error": "Lampiran gagal disimpan"})
				return
			}
		} else {
			c.JSON(400, gin.H{"error": "Gagal membaca lampiran"})
			return
		}
	}
	if c.PostForm("voice_note") == "true" && b.MediaType != "audio" {
		c.JSON(400, gin.H{"error": "Voice note membutuhkan file Ogg/Opus"})
		return
	}
	// Kartu kontak adalah jenis lampiran tersendiri dan hanya dipakai jika tidak
	// ada file. Sebelumnya form web mengirim field ini tetapi backend mengabaikannya.
	if b.MediaType == "" {
		contactName := strings.TrimSpace(c.PostForm("contact_name"))
		contactNumber := services.NormalizePhone(c.PostForm("contact_number"))
		if contactName != "" || contactNumber != "" {
			if contactName == "" {
				c.JSON(400, gin.H{"error": "Nama kartu kontak wajib diisi"})
				return
			}
			if ok, reason := services.ValidatePhoneForWA(contactNumber); !ok {
				c.JSON(400, gin.H{"error": "Nomor kartu kontak tidak valid: " + reason})
				return
			}
			b.MediaType = "contact"
			b.ContactName = contactName
			b.ContactNumber = contactNumber
		}
	}

	recipients := make([]models.BroadcastRecipient, 0, len(guardRecipients))
	for _, r := range guardRecipients {
		recipients = append(recipients, models.BroadcastRecipient{
			Number: r.Number, Name: r.Name, Variables: r.Variables, AgentID: stickyAgent(r.Number, pool), Status: "pending",
		})
	}

	if err := database.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&b).Error; err != nil {
			return err
		}
		for i := range recipients {
			recipients[i].BroadcastID = b.ID
		}
		return tx.Create(&recipients).Error
	}); err != nil {
		log.Printf("Gagal Create Broadcast: %v", err)
		c.JSON(500, gin.H{"error": "Broadcast belum bisa dibuat"})
		return
	}

	startBroadcastWorker(b.ID, id, minD, maxD)
	c.JSON(200, gin.H{"data": b})
}

// TestBroadcastRotation memverifikasi pool dan mensimulasikan failover dengan algoritma
// sticky assignment yang sama seperti worker produksi. Tidak membuat broadcast dan tidak
// mengirim pesan WhatsApp, sehingga aman dijalankan kapan saja dari dashboard.
func TestBroadcastRotation(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		AgentIDs []uint `json:"agent_ids"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Daftar nomor rotasi tidak valid"})
		return
	}

	pool := []uint{id}
	seen := map[uint]bool{id: true}
	for _, aid := range req.AgentIDs {
		if aid == 0 || seen[aid] {
			continue
		}
		if !validateRotationAgent(c, aid) {
			return
		}
		seen[aid] = true
		pool = append(pool, aid)
	}
	if len(pool) < 2 {
		c.JSON(400, gin.H{"error": "Pilih minimal satu nomor tambahan untuk simulasi peralihan"})
		return
	}
	for _, aid := range pool {
		if !services.WA(aid).IsConnected() {
			c.JSON(409, gin.H{"error": "Semua nomor harus tersambung saat simulasi peralihan"})
			return
		}
	}

	const sampleSize = 60
	failedAgentID := pool[0]
	initial, after, reassigned := rotationSimulationCounts(pool, sampleSize)

	agents := make([]gin.H, 0, len(pool))
	for _, aid := range pool {
		var agent models.Agent
		if err := database.DB.Select("id", "name", "number").First(&agent, aid).Error; err != nil {
			c.JSON(500, gin.H{"error": "Belum bisa membaca data nomor pengirim"})
			return
		}
		agents = append(agents, gin.H{
			"id": aid, "name": agent.Name, "number": agent.Number,
			"initial_count": initial[aid], "after_failover_count": after[aid],
			"simulated_failed": aid == failedAgentID,
		})
	}
	c.JSON(200, gin.H{"data": gin.H{
		"pool_size": len(pool), "sample_size": sampleSize,
		"failed_agent_id": failedAgentID, "reassigned": reassigned,
		"messages_sent": 0, "agents": agents,
	}})
}

// CancelBroadcast membatalkan broadcast yang belum selesai.
// Dua tahap: running -> cancel_requested -> (worker cek) -> cancelled.
// Pending/interrupted langsung finalize karena tidak ada worker aktif.
func CancelBroadcast(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	bid, err := strconv.Atoi(c.Param("bid"))
	if err != nil || bid <= 0 {
		c.JSON(400, gin.H{"error": "ID broadcast tidak valid"})
		return
	}
	var b models.Broadcast
	if database.DB.Where("id = ? AND agent_id = ?", bid, id).First(&b).Error != nil {
		c.JSON(404, gin.H{"error": "Broadcast tidak ditemukan"})
		return
	}
	switch b.Status {
	case "done", "failed", models.BroadcastCancelled, models.BroadcastExpired:
		c.JSON(400, gin.H{"error": "Broadcast sudah selesai dan tidak bisa dibatalkan"})
		return
	}
	// Kalau tidak ada worker aktif, finalize langsung.
	if b.Status == models.BroadcastPending || b.Status == models.BroadcastInterrupted || b.Status == models.BroadcastWARestricted {
		finalizeCancelledBroadcast(b.ID)
		c.JSON(200, gin.H{"message": "Broadcast dibatalkan", "status": models.BroadcastCancelled})
		return
	}
	// Kalau running, minta worker berhenti di checkpoint.
	res := database.DB.Model(&models.Broadcast{}).
		Where("id = ? AND agent_id = ? AND status IN ?", b.ID, id, []string{models.BroadcastRunning, models.BroadcastResuming}).
		Update("status", models.BroadcastCancelRequested)
	if res.Error != nil {
		c.JSON(500, gin.H{"error": "Gagal membatalkan broadcast"})
		return
	}
	if res.RowsAffected == 0 {
		c.JSON(409, gin.H{"error": "Broadcast sudah berubah status. Silakan refresh."})
		return
	}
	c.JSON(200, gin.H{
		"message": "Permintaan cancel diterima. Broadcast akan berhenti setelah proses saat ini selesai.",
		"status":  models.BroadcastCancelRequested,
	})
}

// ResumeBroadcast melanjutkan broadcast yang terhenti atau dijeda WhatsApp. Transisi atomik mencegah
// dua klik menjalankan dua worker. Worker mencoba penerima pending pertama; jika berhasil,
// antrean berikutnya otomatis diteruskan, jika 463 muncul lagi broadcast kembali dijeda.
func ResumeBroadcast(c *gin.Context) {
	resumeBroadcastUsing(c, anyAgentConnected, func(b models.Broadcast) {
		minD, maxD := normalizeBroadcastDelay(b.MinDelay, b.MaxDelay)
		startBroadcastWorker(b.ID, b.AgentID, minD, maxD)
	})
}

func resumeBroadcastUsing(c *gin.Context, connected func([]uint) bool, start func(models.Broadcast)) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	bid, err := strconv.Atoi(c.Param("bid"))
	if err != nil || bid <= 0 {
		c.JSON(400, gin.H{"error": "ID broadcast tidak valid"})
		return
	}
	var b models.Broadcast
	if database.DB.Where("id = ? AND agent_id = ?", bid, id).First(&b).Error != nil {
		c.JSON(404, gin.H{"error": "Broadcast tidak ditemukan"})
		return
	}
	if b.PauseReason == "account_changed" {
		c.JSON(409, gin.H{"error": changedAccountReason + " Buat Blast baru setelah memeriksa penerima."})
		return
	}
	if b.Status == models.BroadcastExpired {
		c.JSON(409, gin.H{"error": "Jadwal sudah kedaluwarsa. Buat jadwal baru jika masih diperlukan."})
		return
	}
	if b.Status != models.BroadcastWARestricted && b.Status != models.BroadcastInterrupted {
		c.JSON(409, gin.H{"error": "Hanya Blast yang dijeda atau terhenti yang bisa dilanjutkan"})
		return
	}
	window, err := loadBlastWindow(database.DB, b.ID)
	if err != nil {
		c.JSON(503, gin.H{"error": "Batas waktu pengiriman belum bisa diperiksa."})
		return
	}
	if reason := window.expiredReason(time.Now()); reason != "" {
		if err := expireLinkedBlast(database.DB, b.ID, reason, false); err != nil {
			c.JSON(503, gin.H{"error": "Batas waktu pengiriman belum bisa diperbarui."})
			return
		}
		c.JSON(409, gin.H{"error": reason})
		return
	}
	pool := parseAgentPool(b)
	if broadcastBlocked(pool, b.TargetType == "group") {
		c.JSON(409, gin.H{"error": services.ErrWARestricted.Error()})
		return
	}
	if reason := poolBlastHold(database.DB, pool); reason != "" {
		c.JSON(409, gin.H{"error": reason.Error(), "pause_reason": reason})
		return
	}
	if !connected(pool) {
		c.JSON(409, gin.H{"error": "Hubungkan minimal satu nomor pengirim untuk melanjutkan Blast"})
		return
	}
	var pending int64
	if err := database.DB.Model(&models.BroadcastRecipient{}).
		Where("broadcast_id = ? AND status = ?", b.ID, "pending").Count(&pending).Error; err != nil {
		c.JSON(500, gin.H{"error": "Belum bisa memeriksa sisa antrean Blast"})
		return
	}
	if pending == 0 {
		c.JSON(409, gin.H{"error": "Tidak ada penerima yang menunggu"})
		return
	}
	res := database.DB.Model(&models.Broadcast{}).
		Where("id = ? AND agent_id = ? AND status = ? AND COALESCE(pause_reason, '') <> ?", b.ID, id, b.Status, "account_changed").
		Updates(map[string]any{
			"status": models.BroadcastResuming, "pause_reason": broadcastManualResumeReason, "pause_code": 0, "paused_at": nil,
		})
	if res.Error != nil {
		c.JSON(500, gin.H{"error": "Broadcast belum bisa dilanjutkan"})
		return
	}
	if res.RowsAffected == 0 {
		c.JSON(409, gin.H{"error": "Broadcast sedang diproses. Silakan refresh."})
		return
	}
	_ = database.DB.Model(&models.ScheduledMessage{}).Where("broadcast_id = ? AND status <> ?", b.ID, models.BroadcastExpired).
		Update("status", models.BroadcastResuming).Error
	start(b)
	c.JSON(200, gin.H{
		"message": "Mencoba melanjutkan broadcast", "status": models.BroadcastResuming, "pending": pending,
	})
}

// isBroadcastCancelRequested cek apakah broadcast sudah diminta cancel.
func isBroadcastCancelRequested(broadcastID uint) bool {
	var status string
	if err := database.DB.Model(&models.Broadcast{}).
		Where("id = ?", broadcastID).Select("status").Scan(&status).Error; err != nil {
		log.Printf("Gagal cek status cancel broadcast %d: %v", broadcastID, err)
		return false
	}
	return status == models.BroadcastCancelRequested || status == models.BroadcastCancelled
}

// finalizeCancelledBroadcast menandai recipient pending sebagai skipped,
// lalu set status broadcast final jadi cancelled.
func finalizeCancelledBroadcast(broadcastID uint) {
	database.DB.Model(&models.BroadcastRecipient{}).
		Where("broadcast_id = ? AND status = ?", broadcastID, "pending").
		Updates(map[string]any{"status": "skipped", "error": "broadcast dibatalkan user"})
	var sent, failed, skipped int64
	database.DB.Model(&models.BroadcastRecipient{}).Where("broadcast_id = ? AND status = ?", broadcastID, "sent").Count(&sent)
	database.DB.Model(&models.BroadcastRecipient{}).Where("broadcast_id = ? AND status = ?", broadcastID, "failed").Count(&failed)
	database.DB.Model(&models.BroadcastRecipient{}).Where("broadcast_id = ? AND status = ?", broadcastID, "skipped").Count(&skipped)
	finishBroadcast(broadcastID, models.BroadcastCancelled, int(sent), int(failed), int(skipped))
}

// Interrupt a long rest promptly without treating expiration as a cancellation.
func sleepBroadcastDelay(broadcastID uint, d int, window blastWindow, campaign *broadcastCampaign) bool {
	for i := 0; i < d; i++ {
		if (campaign != nil && campaign.halted.Load()) || window.check() != nil || isBroadcastCancelRequested(broadcastID) {
			return false
		}
		time.Sleep(1 * time.Second)
	}
	return true
}

// ResumeBroadcasts melanjutkan broadcast yang masih punya penerima "pending"
// (mis. server sempat restart di tengah pengiriman). Dipanggil sekali saat startup.
func ResumeBroadcasts() {
	// Bereskan cancel_requested yang nyangkut (server mati setelah user klik cancel).
	var cancelReq []models.Broadcast
	database.DB.Where("status = ?", models.BroadcastCancelRequested).Find(&cancelReq)
	for _, b := range cancelReq {
		finalizeCancelledBroadcast(b.ID)
	}

	var bs []models.Broadcast
	// Only an operator can resume a protective pause.
	manual := []string{"account_changed", string(holdFailures), string(holdStops), string(holdUnknown), string(holdUnavailable)}
	database.DB.Where("COALESCE(pause_reason, '') NOT IN ?", manual).Where("status IN ?", []string{models.BroadcastRunning, models.BroadcastInterrupted, models.BroadcastPending, models.BroadcastResuming}).Find(&bs)
	for _, b := range bs {
		var pending int64
		database.DB.Model(&models.BroadcastRecipient{}).Where("broadcast_id = ? AND status = ?", b.ID, "pending").Count(&pending)
		if pending == 0 {
			sent, failed, skipped, _ := recomputeBroadcastCounts(b.ID)
			finishBroadcast(b.ID, models.BroadcastDone, sent, failed, skipped)
			continue
		}
		window, err := loadBlastWindow(database.DB, b.ID)
		if err != nil {
			log.Printf("Batas waktu Blast %d belum bisa dibaca: %v", b.ID, err)
			continue
		}
		if window.stopIfLate(b.ID, true) {
			continue
		}
		res := database.DB.Model(&models.Broadcast{}).
			Where("COALESCE(pause_reason, '') NOT IN ?", manual).Where("id = ? AND status IN ?", b.ID, []string{models.BroadcastRunning, models.BroadcastInterrupted, models.BroadcastPending, models.BroadcastResuming}).
			Update("status", models.BroadcastResuming)
		if res.Error != nil || res.RowsAffected == 0 {
			continue
		}
		startResumeBroadcastWorker(b.ID, b.AgentID)
	}
}

// resumeBroadcast menunggu WA agent tersambung (maks ~90 detik) lalu melanjutkan pengiriman.
func resumeBroadcast(broadcastID, agentID uint) {
	defer services.RecoverGo("resumeBroadcast")
	var b models.Broadcast
	if err := database.DB.First(&b, broadcastID).Error; err != nil {
		log.Printf("Broadcast %d belum bisa dipulihkan: %v", broadcastID, err)
		return
	}
	window, err := loadBlastWindow(database.DB, broadcastID)
	if err != nil {
		log.Printf("Batas waktu Blast %d belum bisa dibaca: %v", broadcastID, err)
		return
	}
	pool := parseAgentPool(b)
	for i := 0; i < 18; i++ {
		if window.stopIfLate(broadcastID, false) {
			return
		}
		if isBroadcastCancelRequested(broadcastID) {
			finalizeCancelledBroadcast(broadcastID)
			return
		}
		if anyAgentConnected(pool) {
			minD, maxD := resumeBroadcastDelay(broadcastID)
			log.Printf("Melanjutkan broadcast %d (agent %d), jeda %d-%d dtk", broadcastID, agentID, minD, maxD)
			runBroadcast(broadcastID, agentID, minD, maxD)
			return
		}
		time.Sleep(5 * time.Second)
	}
	_ = database.DB.Model(&models.Broadcast{}).
		Where("id = ? AND status = ?", broadcastID, models.BroadcastResuming).
		Update("status", models.BroadcastInterrupted).Error
	log.Printf("Broadcast %d belum dilanjutkan: WA agent %d tidak tersambung", broadcastID, agentID)
}

// safeRun menjalankan fn secara sinkron dengan pemulihan panic supaya satu
// kegagalan di sebuah goroutine tidak menjatuhkan seluruh proses (multi-tenant).
// Alias lokal ke services.Safe agar call-site di package ini tetap ringkas.
func safeRun(name string, fn func()) {
	services.Safe(name, fn)
}

// runBroadcast mengirim pesan satu per satu dengan jeda ritme yang dipilih pengguna.
func runBroadcast(broadcastID, agentID uint, minD, maxD int) {
	// Pulihkan panic agar broadcast bermasalah tidak menjatuhkan seluruh proses.
	// Status dikembalikan ke "interrupted" supaya sisa penerima bisa dilanjutkan.
	defer func() {
		if r := recover(); r != nil {
			log.Printf("Broadcast %d PANIC dipulihkan: %v — ditandai interrupted agar bisa dilanjutkan\n%s", broadcastID, r, debug.Stack())
			_ = database.DB.Model(&models.Broadcast{}).
				Where("id = ? AND status = ?", broadcastID, models.BroadcastRunning).
				Update("status", models.BroadcastInterrupted).Error
		}
	}()
	var b models.Broadcast
	if err := database.DB.First(&b, broadcastID).Error; err != nil {
		log.Printf("Broadcast %d tidak ditemukan saat worker mulai: %v", broadcastID, err)
		return
	}
	pool := parseAgentPool(b)
	// Jalur satu nomor dikunci sebelum status diklaim agar broadcast lain pada nomor
	// yang sama tetap berstatus antre, bukan terlihat berjalan saat sebenarnya menunggu.
	if len(pool) == 1 {
		agentLock := broadcastAgentLock(agentID)
		agentLock.Lock()
		defer agentLock.Unlock()
	}
	window, err := loadBlastWindow(database.DB, broadcastID)
	if err != nil {
		log.Printf("Batas waktu Blast %d belum bisa dibaca: %v", broadcastID, err)
		return
	}
	if window.stopIfLate(broadcastID, false) {
		return
	}
	claim := database.DB.Model(&models.Broadcast{}).
		Where("COALESCE(pause_reason, '') <> ?", "account_changed").Where("id = ? AND status IN ?", broadcastID, []string{models.BroadcastPending, models.BroadcastResuming}).
		Updates(map[string]any{"status": models.BroadcastRunning, "pause_reason": "", "pause_code": 0, "paused_at": nil})
	if claim.Error != nil {
		log.Printf("Broadcast %d gagal mengambil antrean: %v", broadcastID, claim.Error)
		return
	}
	if claim.RowsAffected == 0 {
		if isBroadcastCancelRequested(broadcastID) {
			finalizeCancelledBroadcast(broadcastID)
		}
		return
	}
	_ = database.DB.Model(&models.ScheduledMessage{}).Where("broadcast_id = ? AND status <> ?", broadcastID, models.BroadcastExpired).
		Update("status", models.BroadcastRunning).Error

	if broadcastBlocked(pool, b.TargetType == "group") {
		pauseBroadcastByWhatsApp(broadcastID, 0, b.Sent, b.Failed, b.Skipped)
		return
	}

	if reason := poolBlastHold(database.DB, pool); reason != "" {
		pauseProtectedBlast(broadcastID, reason)
		return
	}

	// Rotasi nomor: broadcast dengan pool multi-agent (AgentIDs tidak kosong).
	if len(pool) > 1 {
		assignRecipientsToPool(broadcastID, pool)
		window.startBy = time.Time{}
		runBroadcastRotation(broadcastID, b, minD, maxD, pool, window)
		return
	}

	// Broadcast grup: penerima berupa JID grup (@g.us). Lewati normalisasi/validasi nomor,
	// opt-out & consent (semua berbasis nomor pribadi) — pesan diposting langsung ke grup.
	isGroupBroadcast := b.TargetType == "group"
	var recipients []models.BroadcastRecipient
	database.DB.Where("broadcast_id = ? AND status = ?", broadcastID, "pending").Order("id asc").Find(&recipients)

	// Baca lampiran sekali saja (kalau ada), dipakai untuk semua penerima.
	var mediaBytes []byte
	if b.MediaType != "" && b.MediaPath != "" {
		mediaBytes, _ = os.ReadFile(b.MediaPath)
	}
	// Upload media SEKALI di awal lalu dipakai ulang untuk semua penerima (hemat waktu & kuota,
	// terutama video). Kalau upload awal gagal, biarkan nil -> nanti fallback upload per penerima.
	var prepared *services.PreparedMedia
	if len(mediaBytes) > 0 {
		if pm, err := services.WA(agentID).PrepareMedia(b.MediaType, b.Mimetype, b.FileName, mediaBytes, services.AudioMediaOptions{VoiceNote: b.VoiceNote, Seconds: b.AudioSeconds}); err != nil {
			log.Printf("Broadcast %d: upload media sekali gagal (%v), fallback upload per penerima", broadcastID, err)
		} else {
			prepared = pm
		}
	}

	restEvery, restDuration := normalizeBroadcastRest(b.RestEvery, b.RestDuration)
	sentSinceRest := 0
	var sentCount, failedCount, skippedCount int64
	database.DB.Model(&models.BroadcastRecipient{}).Where("broadcast_id = ? AND status = ?", broadcastID, "sent").Count(&sentCount)
	database.DB.Model(&models.BroadcastRecipient{}).Where("broadcast_id = ? AND status = ?", broadcastID, "failed").Count(&failedCount)
	database.DB.Model(&models.BroadcastRecipient{}).Where("broadcast_id = ? AND status = ?", broadcastID, "skipped").Count(&skippedCount)
	sent, failed, skipped := int(sentCount), int(failedCount), int(skippedCount)

	for i, r := range recipients {
		if window.stopIfLate(broadcastID, true) {
			return
		}
		// Cek cancel_requested di awal setiap iterasi.
		if isBroadcastCancelRequested(broadcastID) {
			finalizeCancelledBroadcast(broadcastID)
			log.Printf("Broadcast %d dibatalkan user sebelum kirim recipient berikutnya", broadcastID)
			return
		}
		// Pastikan WA tersambung; tunggu reconnect otomatis hingga ~60 detik. Kalau tetap putus,
		// JEDA broadcast (status interrupted) — sisa penerima tetap "pending" agar bisa dilanjutkan,
		// bukan ditandai gagal massal yang menyesatkan.
		if broadcastBlocked(pool, isGroupBroadcast) {
			pauseBroadcastByWhatsApp(broadcastID, 0, sent, failed, skipped)
			return
		}
		if !waitConnected(agentID, 60*time.Second, window, nil) {
			if window.stopIfLate(broadcastID, true) {
				return
			}
			finishBroadcast(broadcastID, "interrupted", sent, failed, skipped)
			log.Printf("Broadcast %d dijeda: WA agent %d terputus (%d terkirim, sisa tetap pending)", broadcastID, agentID, sent)
			return
		}
		msg, variableErr := broadcastRecipientMessage(b.Message, r)
		if variableErr != nil {
			markRecipient(r.ID, "failed", variableErr.Error())
			failed++
			updateBroadcastCounters(broadcastID, sent, failed, skipped)
			continue
		}
		if isBroadcastCancelRequested(broadcastID) {
			finalizeCancelledBroadcast(broadcastID)
			log.Printf("Broadcast %d dibatalkan user sebelum pengiriman ke %s", broadcastID, r.Number)
			return
		}
		// Tentukan tujuan kirim. Grup: JID apa adanya. Nomor: normalisasi + validasi
		// agar nomor yang jelas salah (15 digit, awalan 0, dsb.) tidak lolos sebagai 'sent'
		// hanya karena server WA menerima antrian pesan.
		var sendTo string
		if isGroupBroadcast {
			sendTo = r.Number // JID grup (..@g.us) yang sudah divalidasi saat penjadwalan
		} else {
			sendTo = services.NormalizePhone(r.Number)
			if ok, reason := services.ValidatePhoneForWA(sendTo); !ok {
				markRecipient(r.ID, "failed", "nomor tidak valid: "+reason+" (asal: "+r.Number+")")
				failed++
				updateBroadcastCounters(broadcastID, sent, failed, skipped)
				log.Printf("Broadcast %d lewati %s: nomor tidak valid (%s)", broadcastID, r.Number, reason)
				continue
			}
		}
		// Broadcast grup dengan lampiran wajib punya media yang sudah di-upload sekali.
		// Jika upload awal gagal (prepared nil), tandai gagal — tak ada jalur fallback per-JID.
		if isGroupBroadcast && prepared == nil && len(mediaBytes) > 0 {
			markRecipient(r.ID, "failed", "media gagal disiapkan")
			failed++
			updateBroadcastCounters(broadcastID, sent, failed, skipped)
			log.Printf("Broadcast %d lewati grup %s: media gagal disiapkan", broadcastID, r.Number)
			continue
		}
		sendErr := sendBroadcastRecipient(b, r, agentID, sendTo, msg, prepared, mediaBytes, window, nil)
		if skipBlockedRecipient(r.ID, sendErr) {
			skipped++
			updateBroadcastCounters(broadcastID, sent, failed, skipped)
			continue
		}
		if errors.Is(sendErr, services.ErrScheduleExpired) {
			window.stopIfLate(broadcastID, true)
			return
		}
		if reason := blastHoldForError(sendErr); reason != "" {
			if reason == holdUnavailable || i+1 < len(recipients) || !deliveryHalted(sendErr) {
				pauseProtectedBlast(broadcastID, reason)
				return
			}
		}
		if deliveryHalted(sendErr) {
			log.Printf("Broadcast %d ditahan saat memproses penerima %d: %v", broadcastID, r.ID, sendErr)
			if isBroadcastCancelRequested(broadcastID) {
				finalizeCancelledBroadcast(broadcastID)
				return
			}
			_, _, _, left := recomputeBroadcastCounts(broadcastID)
			status := models.BroadcastInterrupted
			if left == 0 {
				status = models.BroadcastDone
			}
			finishBroadcast(broadcastID, status, sent, failed, skipped)
			return
		}
		if sendErr != nil {
			action, code := classifyBroadcastSendError(sendErr)
			if action == broadcastErrorWARestricted {
				markRecipient(r.ID, "pending", "Pengiriman dijeda oleh WhatsApp")
				pauseBroadcastByWhatsApp(broadcastID, code, sent, failed, skipped)
				log.Printf("Broadcast %d dijeda: WhatsApp menolak pengiriman (kode %d), %d penerima masih menunggu", broadcastID, code, len(recipients)-i)
				return
			}
			// Error karena koneksi putus saat kirim -> jeda broadcast, JANGAN tandai gagal
			// (penerima tetap pending agar bisa dilanjutkan saat WA tersambung lagi).
			if action == broadcastErrorInterrupted {
				finishBroadcast(broadcastID, "interrupted", sent, failed, skipped)
				log.Printf("Broadcast %d dijeda saat kirim ke %s: WA terputus", broadcastID, r.Number)
				return
			}
			markRecipient(r.ID, "failed", sendErr.Error())
			failed++
			if i+1 < len(recipients) {
				if reason := poolBlastHold(database.DB, pool); reason != "" {
					pauseProtectedBlast(broadcastID, reason)
					return
				}
			}
		} else {
			window.startBy = time.Time{}
			sent++
			sentSinceRest++ // hitung menuju istirahat berkala
		}
		updateBroadcastCounters(broadcastID, sent, failed, skipped)

		// Jeda acak antar pesan (kecuali penerima terakhir), sambil cek cancel.
		if i < len(recipients)-1 {
			d := minD
			if maxD > minD {
				d = minD + rand.Intn(maxD-minD+1)
			}
			if !sleepBroadcastDelay(broadcastID, d, window, nil) {
				if window.stopIfLate(broadcastID, true) {
					return
				}
				finalizeCancelledBroadcast(broadcastID)
				log.Printf("Broadcast %d dibatalkan user saat jeda antar pesan", broadcastID)
				return
			}
			// Istirahat panjang berkala agar ritme tidak metronomik (mirip perilaku manusia).
			if restEvery > 0 && sentSinceRest >= restEvery {
				log.Printf("Broadcast %d istirahat %d dtk setelah %d pesan terkirim", broadcastID, restDuration, sentSinceRest)
				sentSinceRest = 0
				if !sleepBroadcastDelay(broadcastID, restDuration, window, nil) {
					if window.stopIfLate(broadcastID, true) {
						return
					}
					finalizeCancelledBroadcast(broadcastID)
					log.Printf("Broadcast %d dibatalkan user saat istirahat berkala", broadcastID)
					return
				}
			}
		}
	}

	// Status akhir jujur: kalau tidak ada satu pun terkirim & ada yang gagal, ini "failed", bukan "done".
	finalStatus := "done"
	if sent == 0 && failed > 0 {
		finalStatus = "failed"
	}
	finishBroadcast(broadcastID, finalStatus, sent, failed, skipped)
	log.Printf("Broadcast %d %s: %d terkirim, %d gagal, %d dilewati", broadcastID, finalStatus, sent, failed, skipped)
}

func sendBroadcastProductButtons(b models.Broadcast, agentID uint, to string, guard func() error) error {
	configured := parseProductButtonsJSON(b.ProductButtonsJSON)
	buttons := make([]services.ReplyButton, 0, len(configured))
	fallback := []string{"Pilih tindakan untuk produk ini:"}
	for index, button := range configured {
		text := productButtonDisplayText(button)
		buttons = append(buttons, services.ReplyButton{ID: fmt.Sprintf("product:%d:%s", b.ProductID, button.Key), Text: text})
		fallback = append(fallback, fmt.Sprintf("%d. %s", index+1, text))
	}
	if len(buttons) == 0 {
		return nil
	}
	_, err := sendChatOutbound(agentID, "blast_buttons", services.Outbound{To: to, Type: "buttons", Text: "Pilih tindakan untuk produk ini.", Footer: "Pilih salah satu", Buttons: buttons, Campaign: true, BeforeSend: guard})
	if errors.Is(err, services.ErrScheduleExpired) || errors.Is(err, errBlastStop) || errors.Is(err, errBlastConsent) ||
		blastHoldForError(err) != "" || !canFallbackToText(err) {
		return err
	}
	if action, _ := classifyBroadcastSendError(err); action == broadcastErrorWARestricted || action == broadcastErrorInterrupted {
		return err
	}
	log.Printf("Broadcast produk %d: tombol interaktif gagal ke %s, pakai teks: %v", b.ID, to, err)
	_, err = sendChatOutbound(agentID, "blast_options", services.Outbound{To: to, Type: "text", Text: strings.Join(fallback, "\n"), Campaign: true, BeforeSend: guard})
	return err
}

func pauseBroadcastByWhatsApp(broadcastID uint, code, sent, failed, skipped int) {
	defer refreshBroadcastCounts(broadcastID)
	now := time.Now()
	database.DB.Model(&models.Broadcast{}).Where("id = ? AND status <> ? AND COALESCE(pause_reason, '') <> ?", broadcastID, models.BroadcastExpired, "account_changed").Updates(map[string]any{
		"status": models.BroadcastWARestricted, "pause_reason": "wa_restriction", "pause_code": code,
		"paused_at": &now, "sent": sent, "failed": failed, "skipped": skipped,
	})
	_ = database.DB.Model(&models.ScheduledMessage{}).Where("broadcast_id = ? AND status NOT IN ?", broadcastID, []string{"interrupted", models.BroadcastExpired}).
		Update("status", models.BroadcastWARestricted).Error
}

// finishBroadcast menyetel status akhir broadcast sekaligus menyinkronkan jadwal pemicunya
// (kalau broadcast ini berasal dari scheduled message) agar status di kalender tidak menipu.
func finishBroadcast(broadcastID uint, status string, sent, failed, skipped int) {
	defer refreshBroadcastCounts(broadcastID)
	database.DB.Model(&models.Broadcast{}).Where("id = ? AND status <> ? AND COALESCE(pause_reason, '') <> ?", broadcastID, models.BroadcastExpired, "account_changed").
		Updates(map[string]any{"status": status, "sent": sent, "failed": failed, "skipped": skipped})
	_ = database.DB.Model(&models.ScheduledMessage{}).Where("broadcast_id = ? AND status NOT IN ?", broadcastID, []string{"interrupted", models.BroadcastExpired}).Update("status", status).Error
}

// waitConnected menunggu socket WA agent benar-benar tersambung hingga max durasi (poll tiap 3 detik).
func waitConnected(agentID uint, max time.Duration, window blastWindow, campaign *broadcastCampaign) bool {
	deadline := time.Now().Add(max)
	for {
		if (campaign != nil && campaign.halted.Load()) || window.check() != nil {
			return false
		}
		if services.WA(agentID).IsConnected() {
			return true
		}
		if time.Now().After(deadline) {
			return false
		}
		time.Sleep(3 * time.Second)
	}
}

func markRecipient(id uint, status, errMsg string) {
	database.DB.Model(&models.BroadcastRecipient{}).Where("id = ? AND status = ?", id, "pending").
		Updates(map[string]any{"status": status, "error": errMsg})
}

func updateBroadcastCounters(broadcastID uint, sent, failed, skipped int) {
	database.DB.Model(&models.Broadcast{}).Where("id = ?", broadcastID).
		Updates(map[string]any{"sent": sent, "failed": failed, "skipped": skipped})
}

// normalizeBroadcastDelay memaksa jeda min/maks ke rentang yang aman & konsisten.
// minD diangkat ke minBroadcastDelay bila terlalu kecil; maxD minimal sama dengan minD.
func normalizeBroadcastDelay(minD, maxD int) (int, int) {
	if minD < minBroadcastDelay {
		minD = minBroadcastDelay
	}
	if maxD < minD {
		maxD = minD + 20
	}
	return minD, maxD
}

// normalizeBroadcastRest memvalidasi setelan istirahat berkala.
// every<=0 mematikan fitur. Jika aktif tapi durasi tak masuk akal, pakai default 60 dtk.
func normalizeBroadcastRest(every, duration int) (int, int) {
	if every <= 0 {
		return 0, 0
	}
	if duration <= 0 {
		duration = 60
	}
	return every, duration
}

// resumeBroadcastDelay membaca jeda yang dipersistensi saat broadcast dibuat, dengan
// fallback aman untuk data lama (sebelum kolom min/max_delay ada).
func resumeBroadcastDelay(broadcastID uint) (int, int) {
	var b models.Broadcast
	if err := database.DB.Select("min_delay", "max_delay").First(&b, broadcastID).Error; err != nil {
		return minBroadcastDelay, 30
	}
	return normalizeBroadcastDelay(b.MinDelay, b.MaxDelay)
}

func dailySentCount(agentID uint) int64 {
	now := time.Now()
	startOfDay := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	var n int64
	database.DB.Model(&models.BroadcastRecipient{}).
		Joins("JOIN broadcasts ON broadcasts.id = broadcast_recipients.broadcast_id").
		Where("broadcasts.agent_id = ? AND broadcast_recipients.status = ? AND broadcast_recipients.sent_at >= ?", agentID, "sent", startOfDay).
		Count(&n)
	return n
}

func personalize(tmpl, name string) string {
	n := name
	if n == "" {
		n = "kak"
	}
	return strings.ReplaceAll(tmpl, "{nama}", n)
}

func broadcastRecipientMessage(message string, r models.BroadcastRecipient) (string, error) {
	recipient := services.MessageRecipient{Number: r.Number, Name: r.Name, Variables: r.Variables}
	if err := services.ValidateMessageRecipients(message, []services.MessageRecipient{recipient}); err != nil {
		return "", err
	}
	return services.RenderRecipientMessage(spinText(message), recipient)
}

// spinText mengurai sintaks spin {opsi1|opsi2|...}: satu opsi dipilih acak per pemanggilan,
// mendukung bersarang ({Hai|Halo {kak|gan}}). Dipanggil per PENERIMA sehingga tiap orang
// menerima varian berbeda — mengurangi pola "pesan identik massal" yang jadi sinyal spam.
// Kurung tanpa '|' ({nama} dll.) dan kurung tak berpasangan dibiarkan apa adanya.
func spinText(s string) string {
	orig := s
	// Lindungi {nama} agar tidak dimakan parser (diganti personalize setelah ini).
	s = strings.ReplaceAll(s, "{nama}", "\x00nama\x01")
	// Proses dari '{' paling dalam (LastIndex) ke luar; pagar iterasi anti loop-tak-berujung.
	changed := false
	for i := 0; i < 200; i++ {
		open := strings.LastIndex(s, "{")
		if open < 0 {
			break
		}
		rel := strings.Index(s[open:], "}")
		if rel < 0 {
			s = s[:open] + "\x00" + s[open+1:] // '{' tak berpasangan -> literal
			continue
		}
		end := open + rel
		body := s[open+1 : end]
		if !strings.Contains(body, "|") {
			s = s[:open] + "\x00" + body + "\x01" + s[end+1:] // kurung biasa -> literal
			continue
		}
		opts := strings.Split(body, "|")
		pick := opts[rand.Intn(len(opts))]
		s = s[:open] + pick + s[end+1:]
		changed = true
	}
	s = strings.ReplaceAll(s, "\x00", "{")
	s = strings.ReplaceAll(s, "\x01", "}")
	if changed {
		log.Printf("[spinText] input=%q → output=%q", orig, s)
	}
	return s
}

// ListBroadcasts mengembalikan riwayat broadcast agent (dipaginate).
func ListBroadcasts(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	if page < 1 {
		page = 1
	}
	const limit = 10
	query := database.DB.Model(&models.Broadcast{}).Where("agent_id = ?", id)
	if status := strings.TrimSpace(c.Query("status")); status != "" {
		query = query.Where("status = ?", status)
	}
	if term := strings.TrimSpace(c.Query("q")); term != "" {
		// A search for "50%" must not match "500".
		literal := strings.NewReplacer("!", "!!", "%", "!%", "_", "!_").Replace(strings.ToLower(term))
		pattern := "%" + literal + "%"
		query = query.Where("(LOWER(message) LIKE ? ESCAPE '!' OR LOWER(file_name) LIKE ? ESCAPE '!')", pattern, pattern)
	}
	var total int64
	var bs []models.Broadcast
	if query.Count(&total).Error != nil || query.Order("created_at DESC, id DESC").
		Offset((page-1)*limit).Limit(limit).Find(&bs).Error != nil {
		c.JSON(500, gin.H{"error": "Riwayat Blast belum dapat dimuat"})
		return
	}
	c.JSON(200, gin.H{"data": bs, "total": total, "page": page, "limit": limit})
}

// BroadcastDetail = detail satu broadcast beserta status tiap penerima + ringkasan rotasi/karantina.
func BroadcastDetail(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var b models.Broadcast
	if database.DB.Where("id = ? AND agent_id = ?", c.Param("bid"), id).First(&b).Error != nil {
		c.JSON(404, gin.H{"error": "Broadcast tidak ditemukan"})
		return
	}
	var recipients []models.BroadcastRecipient
	database.DB.Where("broadcast_id = ?", b.ID).Order("id asc").Find(&recipients)
	c.JSON(200, gin.H{"data": gin.H{
		"broadcast":  b,
		"recipients": recipients,
		"rotation":   buildBroadcastRotationSummary(b, recipients),
	}})
}

// optedOutSet mengembalikan himpunan nomor yang sudah opt-out untuk agent ini.
func optedOutSet(agentIDs ...uint) map[string]bool {
	var nums []string
	database.DB.Model(&models.OptOut{}).Where("agent_id IN ?", agentIDs).Pluck("sender", &nums)
	set := make(map[string]bool, len(nums))
	for _, n := range nums {
		set[n] = true
	}
	return set
}

// contactNames = peta nomor -> nama profil (dari tabel Contact) untuk satu agent.
func contactNames(agentID uint) map[string]string {
	var cs []models.Contact
	database.DB.Where("agent_id = ?", agentID).Find(&cs)
	m := make(map[string]string, len(cs))
	for _, c := range cs {
		if c.Name != "" {
			m[c.Number] = c.Name
		}
	}
	return m
}

// OnAgentConnected dijalankan saat agent tersambung. Buku kontak (CRM) sengaja
// TIDAK lagi diisi otomatis dari buku alamat WhatsApp — dulu ini sumber "noise"
// (ratusan nomor yang belum tentu pernah berinteraksi). Kontak kini diisi user
// lewat impor (manual / nomor terkoneksi / CSV) + auto dari yang pernah chat.
// Buku alamat WA tetap tersedia on-demand sebagai salah satu sumber impor.
func OnAgentConnected(agentID uint) {
	// Rapikan data lama yang menyimpan pengirim sebagai LID -> nomor telepon.
	migrateLIDSenders(agentID)
	// Serial: unread dulu, lalu catch-up pesan terbaru (jangan bentrok historyStatus).
	// Callback ini sudah dijalankan di worker service dan dikoales per agent.
	reconcileUnreadAfterConnect(agentID)
	// Tarik pesan terbaru yang tertinggal agar daftar chat + preview selaras WA Web.
	// On-demand biasa hanya menarik ke arah lebih lama — catch-up menutup celah ke depan.
	reconcileStaleInboxAfterConnect(agentID)
	services.WA(agentID).ResumeInterruptedHistorySync()
}

// ChatContacts = kontak yang PERNAH chat agent ini (sumber broadcast paling aman). Tanpa yang opt-out.
func ChatContacts(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var senders []string
	if err := database.DB.Model(&models.ChatHistory{}).Where("agent_id = ? AND sender <> ''", id).
		Distinct().Pluck("sender", &senders).Error; err != nil {
		c.JSON(500, gin.H{"error": "Daftar penerima belum bisa dimuat"})
		return
	}
	respondWhatsAppRecipients(c, id, senders)
}

// WAContacts = buku alamat akun WhatsApp yang tertaut (lebih berisiko, banyak yang belum tentu opt-in).
func WAContacts(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	if !services.WA(id).IsConnected() {
		c.JSON(400, gin.H{"error": "WhatsApp belum tersambung"})
		return
	}
	contacts, err := services.WA(id).GetContacts()
	if err != nil {
		c.JSON(502, gin.H{"error": err.Error()})
		return
	}
	numbers := make([]string, 0, len(contacts))
	for _, ct := range contacts {
		numbers = append(numbers, ct.Number)
	}
	respondWhatsAppRecipients(c, id, numbers)
}

// isOptOutKeyword mendeteksi permintaan berhenti (STOP/BERHENTI).
func isOptOutKeyword(text string) bool {
	// Match complete requests only. A question about stopping an order is not a withdrawal.
	normalized := strings.Join(strings.Fields(strings.ToLower(strings.Trim(text, " \t\r\n.!,"))), " ")
	switch normalized {
	case "stop", "berhenti", "unsub", "unsubscribe", "cancel",
		"stop promo", "stop promosi", "stop blast", "stop pesan", "berhenti berlangganan",
		"berhenti kirim promo", "jangan kirim promo lagi", "jangan kirim pesan lagi", "tolong jangan kirim pesan lagi":
		return true
	}
	return false
}
