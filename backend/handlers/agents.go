// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"fmt"
	"log"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"go.mau.fi/whatsmeow/types"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// currentAgentID mengembalikan id agent dari path (:id), divalidasi milik tenant pemanggil.
// Endpoint lama tanpa :id memakai agent pertama milik tenant. 0 = tidak ada / bukan milik tenant.
func currentAgentID(c *gin.Context) uint {
	tid := currentTenantID(c)
	if tid == 0 {
		return 0
	}
	if p := c.Param("id"); p != "" {
		n, err := strconv.Atoi(p)
		if err != nil {
			return 0
		}
		var a models.Agent
		if database.DB.Select("id").Where("id = ? AND tenant_id = ?", n, tid).First(&a).Error != nil {
			return 0
		}
		if !isTenantAdmin(c) {
			var count int64
			database.DB.Model(&models.UserAgentAssignment{}).
				Where("tenant_id = ? AND user_id = ? AND agent_id = ?", tid, currentUserID(c), a.ID).
				Count(&count)
			if count == 0 {
				return 0
			}
		}
		return a.ID
	}
	var a models.Agent
	query := database.DB.Model(&models.Agent{}).Select("agents.id").Where("agents.tenant_id = ?", tid)
	if !isTenantAdmin(c) {
		query = query.Joins("JOIN user_agent_assignments uaa ON uaa.agent_id = agents.id").
			Where("uaa.tenant_id = ? AND uaa.user_id = ?", tid, currentUserID(c))
	}
	query.Order("agents.id asc").First(&a)
	return a.ID
}

// resolveAgent memastikan agent valid & milik tenant; bila tidak, tulis 404 dan return false.
func resolveAgent(c *gin.Context) (uint, bool) {
	id := currentAgentID(c)
	if id == 0 {
		c.JSON(404, gin.H{"error": "Agent tidak ditemukan"})
		return 0, false
	}
	return id, true
}

// Tidak ada batas jumlah nomor — internal company, tanpa paket langganan.

// quotaMessage = balasan saat kuota AI bulan ini habis (kontak dialihkan ke CS manusia).
const quotaMessage = "Halo kak 🙏 pesan kakak sudah kami terima, CS kami akan segera membalas ya."

// ---- Debounce: gabungkan pesan teks beruntun untuk pemrosesan AI ----
// Inbox menyimpan SETIAP pesan terpisah (urutan & timestamp mengikuti WhatsApp).
// Debounce hanya menunda balasan AI agar bot tidak membalas tiap baris.

const manualAIPauseDuration = 10 * time.Minute
const recentContextRuneBudget = 24000

// pendingPart = satu pesan customer yang menunggu flush (metadata per-pesan).
type pendingPart struct {
	ParticipantJID string
	Text           string
	ID             string
	Timestamp      time.Time
	ReplyTo        string
	ReplyText      string
}

type pendingText struct {
	recording                      bool
	timer                          *time.Timer
	parts                          []pendingPart
	tmpl                           services.IncomingMessage // metadata sesi (PushName, ChatJID, dll.) dari pesan pertama
	firstAt, dueAt, composingUntil time.Time
	generation                     uint64
}

var (
	debounceMu     sync.Mutex
	pending        = map[string]*pendingText{}
	summaryMu      sync.Map // key agent|kontak -> *sync.Mutex, cegah ringkasan tumpang tindih
	processMuMap   sync.Map // key agent|kontak -> *sync.Mutex, serialisasi balasan AI per kontak
	waMessageMu    sync.Mutex
	waMessageLocks = map[string]*waMessageLock{}
)

type waMessageLock struct {
	mu   sync.Mutex
	refs int
}

// lockCanonicalWAMessage menyerialkan live delivery dengan ID yang sama. WhatsApp
// dapat mengirim ulang event setelah reconnect; hanya delivery pertama yang boleh
// menaikkan unread, mengirim webhook, atau memicu AI.
func lockCanonicalWAMessage(agentID uint, waMsgID string) func() {
	waMsgID = strings.TrimSpace(waMsgID)
	if agentID == 0 || waMsgID == "" {
		return func() {}
	}
	key := fmt.Sprintf("%d|%s", agentID, waMsgID)
	waMessageMu.Lock()
	entry := waMessageLocks[key]
	if entry == nil {
		entry = &waMessageLock{}
		waMessageLocks[key] = entry
	}
	entry.refs++
	waMessageMu.Unlock()
	entry.mu.Lock()

	return func() {
		entry.mu.Unlock()
		waMessageMu.Lock()
		entry.refs--
		if entry.refs == 0 {
			delete(waMessageLocks, key)
		}
		waMessageMu.Unlock()
	}
}

// messageTime memakai timestamp WhatsApp; fallback ke now bila kosong.
func messageTime(ts time.Time) time.Time {
	if ts.IsZero() {
		return time.Now()
	}
	return ts
}

// withContactProcessLock menahan processMessage lain untuk kontak yang sama.
// Mencegah double-reply saat AI masih generate dan pesan baru sudah di-flush.
func withContactProcessLock(agentID uint, senderUser string, fn func()) {
	key := fmt.Sprintf("%d|%s", agentID, senderUser)
	val, _ := processMuMap.LoadOrStore(key, &sync.Mutex{})
	mu := val.(*sync.Mutex)
	mu.Lock()
	defer mu.Unlock()
	fn()
}

func debounceKey(agentID uint, sender types.JID) string {
	return fmt.Sprintf("%d|%s", agentID, sender.User)
}

func pendingPartFrom(in services.IncomingMessage) pendingPart {
	id := strings.TrimSpace(in.WAMsgID)
	if id == "" && len(in.WAMsgIDs) > 0 {
		id = strings.TrimSpace(in.WAMsgIDs[0])
	}
	return pendingPart{
		Text:           in.Text,
		ParticipantJID: in.SenderJID.ToNonAD().String(),
		ID:             id,
		Timestamp:      messageTime(in.Timestamp),
		ReplyTo:        in.ReplyTo,
		ReplyText:      in.ReplyText,
	}
}

// persistCustomerMessage menulis satu pesan masuk ke Inbox dengan timestamp WA.
// Identitas utama selalu (agent_id, wa_msg_id). Fallback teks hanya boleh
// mengadopsi row legacy tanpa ID pada sender dan jendela waktu yang sangat dekat.
func persistCustomerMessage(agentID uint, senderNum string, part pendingPart) bool {
	text := strings.TrimSpace(part.Text)
	if text == "" {
		return false
	}
	senderNum = strings.TrimSpace(senderNum)
	createdAt := messageTime(part.Timestamp)
	if part.ID != "" {
		var n int64
		database.DB.Model(&models.ChatHistory{}).
			Where("agent_id = ? AND wa_msg_id = ?", agentID, part.ID).
			Count(&n)
		if n > 0 {
			return false
		}

		// Migrasi aman untuk row lama sebelum wa_msg_id disimpan. Jendela ±10
		// detik mencegah pesan berulang seperti "Siap" berjam-jam kemudian tertelan.
		var legacy models.ChatHistory
		windowStart := createdAt.Add(-10 * time.Second)
		windowEnd := createdAt.Add(10 * time.Second)
		if err := database.DB.
			Where("agent_id = ? AND sender = ? AND from_human = ? AND message = ?",
				agentID, senderNum, false, text).
			Where("(wa_msg_id = '' OR wa_msg_id IS NULL) AND media_type = ''").
			Where("created_at BETWEEN ? AND ?", windowStart, windowEnd).
			Order("created_at DESC, id DESC").First(&legacy).Error; err == nil {
			result := database.DB.Model(&models.ChatHistory{}).
				Where("id = ? AND (wa_msg_id = '' OR wa_msg_id IS NULL)", legacy.ID).
				Updates(map[string]interface{}{
					"wa_msg_id": part.ID, "created_at": createdAt,
					"reply_to": part.ReplyTo, "reply_text": part.ReplyText, "participant_j_id": part.ParticipantJID,
					"live_incoming": true,
				})
			if result.Error == nil && result.RowsAffected == 1 {
				touchInboxLastMsg(agentID, senderNum, createdAt)
				return true
			}
		}
	}

	row := models.ChatHistory{
		AgentID: agentID, Sender: senderNum, Message: text,
		WAMsgID: part.ID, ReplyTo: part.ReplyTo, ReplyText: part.ReplyText,
		ParticipantJID: part.ParticipantJID,
		DeliveryStatus: "sent", LiveIncoming: true, CreatedAt: createdAt,
	}
	result := database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&row)
	if result.Error != nil {
		log.Printf("Gagal mencatat pesan customer (agent %d, %s): %v", agentID, senderNum, result.Error)
		return false
	}
	if result.RowsAffected == 0 {
		return false
	}
	touchInboxLastMsg(agentID, senderNum, createdAt)
	return true
}

// persistIncomingMedia mencatat bubble media sebelum unread/webhook/AI diproses.
// Download/analisis dapat dilengkapi sesudahnya, tetapi pesan dengan ID WhatsApp
// yang sama tidak boleh memicu side effect dua kali.
func persistIncomingMedia(agentID uint, senderNum string, in services.IncomingMessage) bool {
	if strings.TrimSpace(in.MediaType) == "" {
		return false
	}
	senderNum = strings.TrimSpace(senderNum)
	displayText := strings.TrimSpace(in.Text)
	if displayText == "" {
		displayText = mediaPlaceholder(in.MediaType, in.FileName)
	}
	if displayText == "" {
		return false
	}
	createdAt := messageTime(in.Timestamp)
	fetchStatus := ""
	if len(in.MediaMetadata) > 0 {
		fetchStatus = "pending"
	}
	row := models.ChatHistory{
		AgentID: agentID, Sender: senderNum, Message: displayText,
		ParticipantJID: in.SenderJID.ToNonAD().String(),
		MediaType:      in.MediaType, MediaMetadata: in.MediaMetadata,
		MediaFetchStatus: fetchStatus, FileName: in.FileName, Mimetype: in.Mimetype,
		WAMsgID: in.WAMsgID, ReplyTo: in.ReplyTo, ReplyText: in.ReplyText,
		DeliveryStatus: "sent", LiveIncoming: true, CreatedAt: createdAt,
	}
	result := database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&row)
	if result.Error != nil {
		log.Printf("Gagal mencatat media customer (agent %d, %s): %v", agentID, senderNum, result.Error)
		return false
	}
	if result.RowsAffected == 0 {
		return false
	}
	touchInboxLastMsg(agentID, senderNum, createdAt)
	return true
}

// enqueueText menampung pesan teks; bila ada pesan lain dalam jeda singkat, digabung untuk AI & timer di-reset.
// Setiap bagian sudah disimpan terpisah sebelum masuk debounce agar urutan Inbox = WhatsApp.
func enqueueText(agentID uint, sender types.JID, in services.IncomingMessage) {
	key := debounceKey(agentID, sender)
	part := pendingPartFrom(in)
	if !in.MessagePrelogged && !persistCustomerMessage(agentID, sender.User, part) {
		return
	}
	debounceMu.Lock()
	defer debounceMu.Unlock()
	if p := pending[key]; p != nil {
		p.parts = append(p.parts, part)
		p.dueAt = time.Now().Add(adaptiveDebounceDelay(in.Text))
		schedulePendingTextLocked(agentID, sender, p)
		return
	}
	now := time.Now()
	p := &pendingText{tmpl: in, parts: []pendingPart{part}, firstAt: now, dueAt: now.Add(adaptiveDebounceDelay(in.Text))}
	p.composingUntil, p.recording = customerActivity(agentID, sender.User)
	pending[key] = p
	schedulePendingTextLocked(agentID, sender, p)
}

// flushText stops the pending timer and drains this burst when media or a
// contextual reply must be processed immediately.
// Pesan customer sudah tercatat; flush hanya memanggil AI sekali pada teks gabungan
// tanpa menulis ulang pesan masuk.
func flushText(agentID uint, sender types.JID) {
	key := debounceKey(agentID, sender)
	debounceMu.Lock()
	p := pending[key]
	delete(pending, key)
	if p != nil && p.timer != nil {
		p.timer.Stop()
	}
	debounceMu.Unlock()
	if p == nil {
		return
	}
	processPendingText(agentID, sender, p)
}

func processPendingText(agentID uint, sender types.JID, p *pendingText) {
	texts := make([]string, 0, len(p.parts))
	ids := make([]string, 0, len(p.parts))
	for _, part := range p.parts {
		if t := strings.TrimSpace(part.Text); t != "" {
			texts = append(texts, t)
		}
		if part.ID != "" {
			ids = append(ids, part.ID)
		}
	}
	combined := p.tmpl
	combined.Text = strings.TrimSpace(strings.Join(texts, "\n"))
	combined.WAMsgIDs = ids
	if len(p.parts) > 0 {
		last := p.parts[len(p.parts)-1]
		combined.WAMsgID = last.ID
		combined.Timestamp = last.Timestamp
		// Quote/reply-to dari pesan terakhir yang punya konteks (biasanya yang relevan).
		for i := len(p.parts) - 1; i >= 0; i-- {
			if p.parts[i].ReplyTo != "" {
				combined.ReplyTo = p.parts[i].ReplyTo
				combined.ReplyText = p.parts[i].ReplyText
				break
			}
		}
	}
	combined.MessagePrelogged = true
	processMessage(agentID, sender, combined)
}

// OnWAMessage dipanggil saat ada pesan masuk untuk agent tertentu.
func OnWAMessage(agentID uint, sender types.JID, in services.IncomingMessage) {
	sender = sender.ToNonAD() // Preserve the original participant in in.SenderJID for receipts.
	num := sender.User
	unlockMessage := lockCanonicalWAMessage(agentID, in.WAMsgID)
	defer unlockMessage()

	// Replay event dengan ID yang sudah tersimpan tidak boleh menaikkan unread,
	// mengirim webhook, atau memicu balasan AI lagi.
	if strings.TrimSpace(in.WAMsgID) != "" {
		var existing int64
		if err := database.DB.Model(&models.ChatHistory{}).
			Where("agent_id = ? AND wa_msg_id = ?", agentID, strings.TrimSpace(in.WAMsgID)).
			Count(&existing).Error; err == nil && existing > 0 {
			storeLiveAdReferral(agentID, num, in)
			return
		}
	}

	noteConversationActivity(agentID, num, 0, false, false)
	redactOTPQuote(agentID, &in)
	// Teks dicatat sebelum counter/webhook/AI. Debounce setelah titik ini hanya
	// menggabungkan input untuk AI, bukan menunda kemunculan bubble di Inbox.
	if in.MediaType != "" {
		if !persistIncomingMedia(agentID, num, in) {
			return
		}
		in.MessagePrelogged = true
	} else if strings.TrimSpace(in.Text) != "" {
		if !persistCustomerMessage(agentID, num, pendingPartFrom(in)) {
			return
		}
		in.MessagePrelogged = true
	}

	// Incoming profile names only fill missing CRM names; preserve names saved by CS.
	if err := ensureIncomingCRMContact(agentID, num, in.PushName); err != nil {
		log.Printf("Gagal memastikan kontak CRM (agent %d): %v", agentID, err)
	}
	if in.MessagePrelogged {
		storeLiveAdReferral(agentID, num, in)
	}
	// Counter realtime menjadi sumber badge yang dapat diaudit. Data history lama
	// tidak dianggap unread sampai WhatsApp sendiri memberikan state resminya.
	state := models.InboxReadState{AgentID: agentID, Sender: num}
	database.DB.Where("agent_id = ? AND sender = ?", agentID, num).FirstOrCreate(&state)
	now := in.Timestamp
	if now.IsZero() {
		now = time.Now()
	}
	if err := recordIncomingWAUnread(agentID, num, now); err != nil {
		log.Printf("Gagal memperbarui counter unread WA (agent %d, %s): %v", agentID, num, err)
	}
	// Majukan last_msg_at agar daftar chat Inbox mengikuti urutan WhatsApp Web.
	touchInboxLastMsg(agentID, num, now)
	if in.MediaType != "" || strings.TrimSpace(in.Text) != "" {
		publishIncomingInboxEvent(agentID, num, in.WAMsgID)
	}

	// Notifikasi webhook tenant (bila diset) untuk setiap pesan masuk nyata — asinkron,
	// tidak memblokir alur balasan. Lewati pesan protokol/kosong (bukan teks & bukan media).
	if in.MediaType != "" || strings.TrimSpace(in.Text) != "" {
		reason := "dibalas"
		if isOptOutKeyword(in.Text) {
			reason = "opt-out"
		}
		stopActiveFollowUps(agentID, num, reason)
		if err := recordConversationIncoming(agentID, num, now, time.Now()); err != nil {
			log.Printf("Gagal mencatat antrean respons agent %d: %v", agentID, err)
		}
		dispatchIncomingWebhook(agentID, sender, in)
	}

	// Media diproses langsung; flush dulu teks tertunda kontak ini agar urutannya benar.
	if !services.AutomaticRecipientAllowed(num) {
		return // Inbox persistence above remains active for conversations outside the pilot.
	}
	if in.MediaType != "" {
		flushText(agentID, sender)
		processMessage(agentID, sender, in)
		return
	}
	if strings.TrimSpace(in.Text) == "" {
		return // tipe pesan lain (mis. teks kosong) diabaikan
	}
	// Input menu/alur harus utuh & terpisah — jangan lewat debounce (yang menggabung pesan
	// beruntun jadi "1\n2" sehingga tak cocok ke opsi mana pun). Proses langsung, tapi flush
	// teks tertunda kontak ini dulu supaya urutannya tetap benar.
	if in.ActionID != "" || inboxPickIndex(in.Text) > 0 || inCheckoutContext(agentID, sender.User, in.ActionID) || inAIFormContext(agentID, sender.User, in.ActionID) || inFlowContext(agentID, sender.User, in.Text) {
		flushText(agentID, sender)
		processMessage(agentID, sender, in)
		return
	}
	if shouldProcessContextualReplyImmediately(agentID, sender.User, in.Text) {
		flushText(agentID, sender)
		processMessage(agentID, sender, in)
		return
	}
	enqueueText(agentID, sender, in)
}

// OnWAOwnMessage menangkap balasan manual dari HP atau WhatsApp Web lain.
// Kontak langsung dijeda dari AI dan balasan admin ikut menjadi konteks percakapan.
func OnWAOwnMessage(agentID uint, recipient types.JID, in services.IncomingMessage) {
	if in.WAMsgID != "" && ignoreEcho(agentID, in.WAMsgID, true) {
		return
	}
	redactOTPQuote(agentID, &in)
	if isInternalHandoffNotification(agentID, in.WAMsgID) {
		return
	}
	if services.IsAutomaticReplyMessage(agentID, in.WAMsgID) {
		return
	}
	if in.WAMsgID != "" {
		var count int64
		// Also recognize persisted AI replies after a service restart. An echo
		// must not relabel them as human or stop a pending handoff's timer.
		if database.DB.Model(&models.ChatHistory{}).Where("agent_id = ? AND sender = ? AND wa_msg_id = ? AND from_human = ? AND reply <> ''", agentID, recipient.User, in.WAMsgID, false).Count(&count).Error == nil && count > 0 {
			return
		}
	}
	num := strings.TrimSpace(recipient.User)
	if num == "" {
		return
	}
	text := strings.TrimSpace(in.Text)
	if text == "" && in.MediaType != "" {
		text = mediaPlaceholder(in.MediaType, in.FileName)
	}
	if text == "" {
		return
	}
	// Pasang jeda sementara sebelum menguras pesan customer yang masih di debounce,
	// sehingga pesan itu tetap tercatat tetapi tidak sempat memicu jawaban AI baru.
	pauseAIForManualReply(agentID, num)
	flushText(agentID, recipient)
	// Pakai timestamp WhatsApp agar urutan Inbox selaras dengan WhatsApp Web
	// (bukan waktu proses event di server, yang bisa mundur/maju saat catch-up).
	msgAt := messageTime(in.Timestamp)
	defer recordConversationResponse(agentID, num, msgAt, true)
	mediaPath := ""
	if in.MediaType != "" && len(in.Data) > 0 {
		mediaPath = storeMedia(agentID, in.Data, in.Mimetype, in.FileName)
	}
	mediaFetchStatus := ""
	if mediaPath != "" {
		mediaFetchStatus = "available"
	} else if len(in.MediaMetadata) > 0 {
		mediaFetchStatus = "pending"
	}
	if in.WAMsgID != "" {
		var existing models.ChatHistory
		if database.DB.Where("agent_id = ? AND wa_msg_id = ?", agentID, in.WAMsgID).First(&existing).Error == nil {
			// Update stub/quote placeholder bila body lengkap datang dari HP.
			// Jangan mengosongkan metadata/path yang sudah diisi HistorySync.
			updates := map[string]any{
				"reply": text, "message": "", "from_human": true, "created_at": msgAt,
			}
			if in.MediaType != "" {
				updates["media_type"] = in.MediaType
			}
			if mediaPath != "" {
				updates["media_path"] = mediaPath
				updates["media_fetch_status"] = "available"
			}
			if len(in.MediaMetadata) > 0 {
				updates["media_metadata"] = in.MediaMetadata
				if mediaPath == "" {
					updates["media_fetch_status"] = "pending"
				}
			}
			if in.FileName != "" {
				updates["file_name"] = in.FileName
			}
			if in.Mimetype != "" {
				updates["mimetype"] = in.Mimetype
			}
			_ = database.DB.Model(&existing).Updates(updates).Error
			reconcileBufferedReceipt(agentID, in.WAMsgID)
			// last_read/updated pakai seenAt; whats_app_state_at & last_msg_at pakai
			// timestamp pesan WA — jangan time.Now() agar badge ↻ tidak palsu.
			_, _ = advanceInboxWAState(agentID, num, msgAt, map[string]any{
				"last_read_at": msgAt, "whats_app_unread_count": 0,
			})
			touchInboxLastMsg(agentID, num, msgAt)
			return
		}
	}
	result := database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&models.ChatHistory{
		AgentID: agentID, Sender: num, Reply: text, FromHuman: true,
		MediaType: in.MediaType, MediaPath: mediaPath, MediaMetadata: in.MediaMetadata,
		MediaFetchStatus: mediaFetchStatus, FileName: in.FileName, Mimetype: in.Mimetype,
		WAMsgID: in.WAMsgID, ReplyTo: in.ReplyTo, ReplyText: in.ReplyText,
		DeliveryStatus: "sent", CreatedAt: msgAt,
	})
	if result.Error != nil {
		log.Printf("Gagal mencatat balasan manual perangkat (agent %d, %s): %v", agentID, num, result.Error)
	} else {
		reconcileBufferedReceipt(agentID, in.WAMsgID)
	}
	touchInboxLastMsg(agentID, num, msgAt)
	// Balasan dari HP/perangkat tertaut berarti percakapan sudah ditangani di
	// WhatsApp. Samakan badge Inbox meskipun event mark-as-read datang terlambat.
	if _, err := advanceInboxWAState(agentID, num, msgAt, map[string]any{
		"last_read_at": msgAt, "whats_app_unread_count": 0,
	}); err != nil {
		log.Printf("Gagal menyinkronkan status baca balasan perangkat (agent %d, %s): %v", agentID, num, err)
	}
}

func shouldPauseAIForManualReply(aiEnabled bool, sender string) bool {
	return aiEnabled && !services.IsGroupJID(strings.TrimSpace(sender))
}

// pauseAIForManualReply mencegah auto-reply bertabrakan dengan operator yang
// baru membalas. Jeda hanya bermakna ketika AI agent memang aktif; agent yang
// nonaktif dan thread grup tidak boleh diberi status palsu "AI off".
func pauseAIForManualReply(agentID uint, sender string) *time.Time {
	_ = database.DB.Model(&models.Handoff{}).Where("agent_id = ? AND sender = ? AND status = ?", agentID, sender, "waiting").Update("status", "handling").Error
	var agent models.Agent
	if err := database.DB.Select("ai_enabled").First(&agent, agentID).Error; err != nil ||
		!shouldPauseAIForManualReply(agent.AIEnabled, sender) {
		return nil
	}
	until := time.Now().Add(manualAIPauseDuration)
	result := database.DB.Model(&models.Contact{}).
		Where("agent_id = ? AND number = ?", agentID, sender).
		Update("manual_pause_until", &until)
	if result.Error != nil || result.RowsAffected == 0 {
		return nil
	}
	return &until
}

func shouldProcessContextualReplyImmediately(agentID uint, sender, text string) bool {
	if len([]rune(strings.TrimSpace(text))) > 80 || len(strings.Fields(text)) > 6 {
		return false
	}
	var last models.ChatHistory
	if database.DB.Where("agent_id = ? AND sender = ? AND reply <> ''", agentID, sender).Order("id desc").First(&last).Error != nil {
		return false
	}
	return time.Since(last.CreatedAt) <= 2*time.Hour && isShortReplyToAssistantQuestion(text, []models.ChatHistory{last})
}

func isShortReplyToAssistantQuestion(text string, history []models.ChatHistory) bool {
	if strings.TrimSpace(text) == "" || len([]rune(strings.TrimSpace(text))) > 80 || len(strings.Fields(text)) > 6 {
		return false
	}
	for i := len(history) - 1; i >= 0; i-- {
		reply := strings.ToLower(strings.TrimSpace(history[i].Reply))
		if reply == "" {
			continue
		}
		for _, marker := range []string{"?", "apakah ", "mau ", "boleh ", "mana ", "kapan ", "berapa ", "bagaimana ", "gimana ", "apa "} {
			if strings.Contains(reply, marker) {
				return true
			}
		}
		return false
	}
	return false
}

// processMessage menjalankan pipeline balasan (opt-out, handoff, jam kerja, sapaan, keyword, AI).
func processMessage(agentID uint, sender types.JID, in services.IncomingMessage) {
	withContactProcessLock(agentID, sender.User, func() {
		processMessageLocked(agentID, sender, in)
	})
}

// Keep Inbox status and inbound routing on the same rule. Internal notification
// recipients are operator channels, so replying automatically could create loops.
func isInternalNotificationRecipient(agent models.Agent, number string) bool {
	return (agent.HandoffNotifyEnabled && agent.HandoffNotifyNumber == number) || isFollowUpNotificationRecipient(agent.ID, number)
}

func processMessageLocked(agentID uint, sender types.JID, in services.IncomingMessage) {
	num := sender.User
	currentInput := refreshEditedInput(agentID, num, &in)
	if !currentInput() {
		return
	}
	if !services.AutomaticRecipientAllowed(num) {
		return
	}

	var agent models.Agent
	prompt := "Kamu adalah asisten AI yang ramah. Jawab dalam bahasa Indonesia."
	tone := "ramah"
	if database.DB.First(&agent, agentID).Error == nil {
		if agent.SystemPrompt != "" {
			prompt = agent.SystemPrompt
		}
		if agent.Tone != "" {
			tone = agent.Tone
		}
	}
	manualPaused := false
	var contact models.Contact
	if database.DB.Select("id", "manual_pause_until").Where("agent_id = ? AND number = ?", agentID, num).First(&contact).Error == nil && contact.ManualPauseUntil != nil {
		if contact.ManualPauseUntil.After(time.Now()) {
			manualPaused = true
		} else {
			// Ketika jeda manual berakhir, rangkum percakapan yang terjadi selama admin
			// menangani chat sebelum AI menjawab pesan baru berikutnya.
			_ = database.DB.Model(&contact).Update("manual_pause_until", nil).Error
			maybeSummarize(agent, num)
		}
	}
	// Langganan tidak aktif — tidak berlaku untuk instalasi internal.
	// Long-term memory: inject ringkasan percakapan lama KONTAK INI saja (per-sender,
	// bukan global agar konteks customer lain tidak bocor ke percakapan ini).
	var mem models.ConversationMemory
	if database.DB.Where("agent_id = ? AND sender = ?", agentID, num).First(&mem).Error == nil && services.MemoryIsCurrent(mem) {
		prompt += "\n\n[KONTEKS PELANGGAN, BUKAN PERSONA]\n" + mem.Summary
	}

	// Simpan media ke disk dulu (kalau ada).
	mediaPath := ""
	if in.MediaType != "" && len(in.Data) > 0 {
		mediaPath = storeMedia(agentID, in.Data, in.Mimetype, in.FileName)
	}
	mediaFetchStatus := ""
	if mediaPath != "" {
		mediaFetchStatus = "available"
	} else if len(in.MediaMetadata) > 0 {
		mediaFetchStatus = "pending"
	}
	// Teks tampilan: caption, atau placeholder kalau media tanpa caption.
	displayText := in.Text
	if displayText == "" && in.MediaType != "" {
		displayText = mediaPlaceholder(in.MediaType, in.FileName)
	}
	imageAnalysis := ""
	imageAnalysisStatus := ""
	imageAnalysisModel := ""
	imageAnalysisConfidence := float64(0)
	imageAnalysisAnswer := ""
	imageAnalysisProductID := uint(0)
	imageAnalysisNeedsHuman := false
	mediaText, mediaReadStatus, mediaReadSummary, mediaReadNote, mediaReadModel := "", "", "", "", ""
	mediaProcessedAsContext := false
	mediaAnalysisKind := services.CustomerMediaKind(in.MediaType, in.FileName, in.Mimetype)
	outboundWAMsgID := ""
	outboundHandoffID := uint(0)
	holdReply := func(reason string) string {
		return services.ConfiguredHandoffReply(agent.HandoffMessage, reason, in.PushName, agent.Name, num)
	}
	queueHandoff := func(lastMsg, reason string) error {
		handoff, created, err := saveHandoffDetails(agentID, num, lastMsg, reason)
		if err != nil {
			return err
		}
		if !created {
			return errAutomaticReplyPaused // Another turn already sent the transfer notice.
		}
		outboundHandoffID = handoff.ID
		return nil
	}
	aiTurn := false
	replyAllowed := func() bool {
		if !currentInput() {
			return false
		}
		if aiTurn && (!aiTurnStillConfigured(agent) || (outboundHandoffID == 0 && resolveHandoffState(agentID, num).active)) {
			return false
		}
		return automaticReplyStillAllowed(agentID, num) && (outboundHandoffID == 0 || handoffNoticeStillWaiting(agentID, num, outboundHandoffID))
	}
	// logRow mencatat satu baris percakapan beserta lampiran media (bila ada).
	// CreatedAt mengikuti timestamp WhatsApp agar urutan Inbox = WhatsApp Web.
	// Jika MessagePrelogged (debounce sudah menulis tiap pesan customer), jangan
	// menulis ulang pesan masuk — hanya simpan balasan (bila ada) sebagai baris sendiri.
	logRow := func(message, reply string, sendErr error) {
		if errors.Is(sendErr, errAutomaticReplyPaused) {
			reply = ""
			sendErr = nil
		}
		if strings.TrimSpace(reply) != "" && sendErr == nil {
			recordConversationResponse(agentID, num, time.Now(), false)
		}
		status, errMsg, nextRetryAt := deliveryFields(sendErr)
		replyKind, handoffID := models.ChatReplyKindAutomation, uint(0)
		if aiTurn && strings.TrimSpace(reply) != "" {
			replyKind = models.ChatReplyKindAI
		}
		if strings.TrimSpace(reply) != "" && outboundHandoffID != 0 {
			replyKind, handoffID = models.ChatReplyKindHandoff, outboundHandoffID
		}
		if strings.TrimSpace(reply) == "" {
			status, errMsg, nextRetryAt = "sent", "", nil
		}
		if in.MessagePrelogged {
			// Lengkapi row incoming yang sudah di-commit sebelum side effect.
			var incoming models.ChatHistory
			incomingQuery := database.DB.Where("agent_id = ? AND sender = ?", agentID, num)
			if strings.TrimSpace(in.WAMsgID) != "" {
				incomingQuery = incomingQuery.Where("wa_msg_id = ?", strings.TrimSpace(in.WAMsgID))
			} else {
				incomingQuery = incomingQuery.Where("message <> ''").Order("created_at DESC, id DESC")
			}
			if incomingQuery.First(&incoming).Error == nil {
				updates := map[string]interface{}{}
				if in.MediaType != "" {
					updates["media_type"] = in.MediaType
				}
				if mediaPath != "" {
					updates["media_path"] = mediaPath
					updates["media_fetch_status"] = "available"
				} else if len(in.MediaMetadata) > 0 {
					updates["media_fetch_status"] = "pending"
				}
				if len(in.MediaMetadata) > 0 {
					updates["media_metadata"] = in.MediaMetadata
				}
				if in.FileName != "" {
					updates["file_name"] = in.FileName
				}
				if in.Mimetype != "" {
					updates["mimetype"] = in.Mimetype
				}
				if imageAnalysisStatus != "" || imageAnalysis != "" {
					updates["image_analysis"] = imageAnalysis
					updates["image_analysis_status"] = imageAnalysisStatus
					updates["image_analysis_model"] = imageAnalysisModel
					updates["image_analysis_confidence"] = imageAnalysisConfidence
					updates["image_analysis_answer"] = imageAnalysisAnswer
					updates["image_analysis_product_id"] = imageAnalysisProductID
					updates["image_analysis_needs_human"] = imageAnalysisNeedsHuman
				}
				if mediaReadStatus != "" {
					updates["media_text"], updates["media_read_status"] = mediaText, mediaReadStatus
					updates["media_read_summary"], updates["media_read_note"], updates["media_read_model"] = mediaReadSummary, mediaReadNote, mediaReadModel
				}
				if len(updates) > 0 {
					if err := database.DB.Model(&incoming).Updates(updates).Error; err != nil {
						log.Printf("Gagal melengkapi media ChatHistory (agent %d, %s): %v", agentID, num, err)
					} else {
						touchInboxLastMsg(agentID, num, incoming.CreatedAt)
					}
				}
			}

			assessIncoming := func() {
				if !agent.AIEnabled || strings.TrimSpace(message) == "" {
					return
				}
				chatID := incoming.ID
				if chatID == 0 {
					var last models.ChatHistory
					if database.DB.Where("agent_id = ? AND sender = ? AND message <> ''", agentID, num).
						Order("created_at DESC, id DESC").First(&last).Error == nil {
						chatID = last.ID
					}
				}
				if chatID != 0 {
					services.WA(agentID).GoForAccount("crm-ai-stage", func() { maybeAssessCRMLeadStage(agentID, num, chatID) })
				}
			}
			if strings.TrimSpace(reply) == "" {
				assessIncoming()
				return
			}
			// Balasan bot/AI sebagai baris terpisah (seperti balasan CS dari perangkat).
			// Pakai detik utuh agar waktu bubble stabil antar refresh.
			replyAt := time.Now().Truncate(time.Second)
			row := models.ChatHistory{
				AgentID: agentID, Sender: num, Reply: reply, FromHuman: false,
				ReplyKind: replyKind, HandoffID: handoffID,
				WAMsgID:        outboundWAMsgID,
				DeliveryStatus: status, SendError: errMsg, NextRetryAt: nextRetryAt,
				CreatedAt: replyAt,
			}
			result := database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&row)
			if result.Error != nil {
				log.Printf("Gagal mencatat balasan ChatHistory (agent %d, %s): %v", agentID, num, result.Error)
			} else {
				if result.RowsAffected > 0 {
					reconcileBufferedReceipt(agentID, row.WAMsgID)
					touchInboxLastMsg(agentID, num, replyAt)
				}
				assessIncoming()
			}
			return
		}
		createdAt := messageTime(in.Timestamp)
		row := models.ChatHistory{
			AgentID: agentID, Sender: num, Message: message, Reply: reply,
			ReplyKind: replyKind, HandoffID: handoffID,
			MediaType: in.MediaType, MediaPath: mediaPath, MediaMetadata: in.MediaMetadata,
			MediaFetchStatus: mediaFetchStatus, FileName: in.FileName, Mimetype: in.Mimetype,
			ImageAnalysis: imageAnalysis, ImageAnalysisStatus: imageAnalysisStatus,
			ImageAnalysisModel: imageAnalysisModel, ImageAnalysisConfidence: imageAnalysisConfidence,
			ImageAnalysisAnswer: imageAnalysisAnswer, ImageAnalysisProductID: imageAnalysisProductID,
			ImageAnalysisNeedsHuman: imageAnalysisNeedsHuman,
			MediaText:               mediaText, MediaReadStatus: mediaReadStatus, MediaReadSummary: mediaReadSummary,
			MediaReadNote: mediaReadNote, MediaReadModel: mediaReadModel,
			WAMsgID: in.WAMsgID, ReplyTo: in.ReplyTo, ReplyText: in.ReplyText,
			DeliveryStatus: status, SendError: errMsg, NextRetryAt: nextRetryAt,
			CreatedAt: createdAt,
		}
		result := database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&row)
		if result.Error != nil {
			log.Printf("Gagal mencatat ChatHistory (agent %d, %s): %v", agentID, num, result.Error)
		} else if result.RowsAffected > 0 {
			// last_msg_at hanya memakai timestamp WhatsApp yang benar-benar ada;
			// jangan membuat timestamp +1 detik untuk balasan gabungan.
			touchInboxLastMsg(agentID, num, createdAt)
			if agent.AIEnabled && strings.TrimSpace(message) != "" {
				chatID := row.ID
				services.WA(agentID).GoForAccount("crm-ai-stage", func() { maybeAssessCRMLeadStage(agentID, num, chatID) })
			}
		}
	}
	readMarked := false
	markBeforeReply := func() {
		if readMarked {
			return
		}
		readMarked = true
		ids := in.WAMsgIDs
		if len(ids) == 0 && in.WAMsgID != "" {
			ids = []string{in.WAMsgID}
		}
		if err := services.WA(agentID).MarkIncomingRead(in.ChatJID, in.SenderJID, ids); err != nil {
			log.Printf("WA agent %d gagal menandai pesan dibaca sebelum membalas: %v", agentID, err)
		}
	}
	send := func(text string) error {
		if !replyAllowed() {
			return errAutomaticReplyPaused
		}
		markBeforeReply()
		waMsgID, err := sendAutomaticReplyPart(agentID, sender, text, services.AdaptiveAIReplyDelay(text), func() error {
			if !replyAllowed() {
				return errAutomaticReplyPaused
			}
			return nil
		})
		outboundWAMsgID = strings.TrimSpace(waMsgID)
		if err != nil {
			log.Printf("WA send gagal (agent %d, %s): %v", agentID, num, err)
		}
		return err
	}
	sendButtons := func(body, footer string, buttons []services.ReplyButton) error {
		guard := func() error {
			if !replyAllowed() {
				return errAutomaticReplyPaused
			}
			return nil
		}
		if err := guard(); err != nil {
			return err
		}
		markBeforeReply()
		var err error
		outboundWAMsgID, err = sendAutomaticReplyButtons(agentID, num, body, footer, buttons, guard)
		return err
	}

	// Replies to the internal CS notification number are not customer requests.
	if isInternalNotificationRecipient(agent, num) {
		log.Printf("AI ingress: agent_id=%d message_id=%q outcome=skipped reason=internal_notification_recipient", agentID, in.WAMsgID)
		logRow(displayText, "", nil)
		return
	}

	// 0. Permintaan berhenti (opt-out) -> catat agar tidak ikut broadcast lagi, lalu konfirmasi.
	if in.Text != "" && isOptOutKeyword(in.Text) {
		_ = database.DB.Where(models.OptOut{AgentID: agentID, Sender: num}).FirstOrCreate(&models.OptOut{AgentID: agentID, Sender: num}).Error
		now := time.Now()
		_ = database.DB.Model(&models.ContactConsent{}).
			Where("agent_id = ? AND number = ? AND revoked_at IS NULL", agentID, num).
			Update("revoked_at", &now).Error
		ack := "Baik kak 🙏 nomor ini tidak akan kami kirimi pesan promosi lagi. Terima kasih."
		logRow(in.Text, ack, send(ack))
		return
	}

	// Payment collection may read an image for the CS while the conversation is
	// paused. It cannot authorize payment or send over an operator's takeover.
	if payment := handlePaymentVerification(agent, num, in, manualPaused || conversationHandledByCS(agentID, num)); payment.handled {
		outboundHandoffID = payment.handoffID
		if payment.analysisStatus != "" {
			imageAnalysis, imageAnalysisStatus = payment.analysis.Analysis, payment.analysisStatus
			imageAnalysisModel, imageAnalysisConfidence = payment.analysis.Model, payment.analysis.Confidence
			imageAnalysisNeedsHuman = true
		}
		var sendErr error
		if payment.reply != "" {
			sendErr = send(payment.reply)
		}
		logRow(displayText, payment.reply, sendErr)
		return
	}
	// Other queued or claimed handoffs pause every AI path, including forms.
	if resolveHandoffState(agentID, num).active || manualPaused || conversationHandledByCS(agentID, num) {
		logRow(displayText, "", nil)
		return
	}
	// Never let an unrelated menu, active form or keyword shortcut consume
	// a required transfer. When AI is unavailable, queue the request directly.
	customHandoffRequired := false
	routeHandoff := func(allowAnswer bool) bool {
		reason, answerFirst := configuredHandoff(agent, in.Text, allowAnswer)
		customHandoffRequired = answerFirst
		if reason == "" {
			return false
		}
		if err := queueHandoff(displayText, reason); err != nil {
			logRow(displayText, "", nil)
			return true
		}
		notice := holdReply(reason)
		logRow(displayText, notice, send(notice))
		return true
	}
	if !strings.HasPrefix(in.ActionID, "flow:") && routeHandoff(agent.AIEnabled && withinBusinessHours(agent) && (in.MediaType == "" || in.MediaType == "location" || mediaAnalysisKind == "audio" || mediaAnalysisKind == "document" || mediaAnalysisKind == "video")) {
		return
	}

	// Speech uses the same natural conversation/checkout pipeline as typed text.
	// Documents/video are read once and then retrieved by a contact-scoped tool.
	if agent.AIEnabled && (mediaAnalysisKind == "audio" || mediaAnalysisKind == "document" || mediaAnalysisKind == "video") {
		markBeforeReply()
		_ = services.WA(agentID).Typing(num, true)
		aiTurn = true
		readCtx, cancel := context.WithTimeout(context.Background(), 220*time.Second)
		read, readErr := services.ReadCustomerMedia(readCtx, mediaAnalysisKind, in.FileName, in.Mimetype, in.Data)
		cancel()
		_ = services.WA(agentID).Typing(num, false)
		if !replyAllowed() {
			logRow(displayText, "", nil)
			return
		}
		if readErr != nil {
			mediaReadStatus, mediaReadSummary = "failed", readErr.Error()
			if customHandoffRequired && routeHandoff(false) {
				return
			}
			label := map[string]string{"audio": "Pesan suara", "document": "Dokumen", "video": "Video"}[mediaAnalysisKind]
			ack := label + " belum bisa saya baca. " + readErr.Error()
			logRow(displayText, ack, send(ack))
			return
		}
		mediaText, mediaReadStatus, mediaReadSummary, mediaReadNote, mediaReadModel = read.Text, "completed", read.Summary, read.Note, read.Model
		// Commit extraction before tools execute, including ingress without debounce.
		logRow(displayText, "", nil)
		in.MessagePrelogged = true
		mediaProcessedAsContext = true
		if mediaAnalysisKind == "audio" {
			in.Text = strings.TrimSpace(in.Text + "\n" + read.Text)
		} else if strings.TrimSpace(in.Text) == "" {
			in.Text = "Bisa bantu jelaskan isi lampiran yang baru saya kirim secara singkat?"
		}
		// Re-evaluate customer choices expressed by speech after transcription.
		if mediaAnalysisKind == "audio" && isOptOutKeyword(in.Text) {
			_ = database.DB.Where(models.OptOut{AgentID: agentID, Sender: num}).FirstOrCreate(&models.OptOut{AgentID: agentID, Sender: num}).Error
			_ = database.DB.Model(&models.ContactConsent{}).Where("agent_id = ? AND number = ? AND revoked_at IS NULL", agentID, num).Update("revoked_at", time.Now()).Error
			ack := "Baik, nomor ini tidak akan kami kirimi pesan promosi lagi. Terima kasih."
			logRow(displayText, ack, send(ack))
			return
		}
		if routeHandoff(agent.AIEnabled && withinBusinessHours(agent)) {
			return
		}
	}

	// 1. Media diproses dengan konteks checkout/form agar foto dapat menjadi jawaban langkah.
	// Lokasi dibiarkan masuk ke pipeline teks/AI karena extractIncoming sudah mengubah
	// koordinat, alamat, dan link Maps menjadi konteks yang bisa langsung digunakan.
	// Jika kontak sudah diambil alih CS, analisis tetap disimpan tetapi bot tidak membalas.
	if in.MediaType != "" && in.MediaType != "location" && !mediaProcessedAsContext {
		ack := "Terima kasih kak 🙏 file/medianya sudah saya terima, saya cek dulu ya."
		var existingHandoff models.Handoff
		alreadyHandled := database.DB.Where("agent_id = ? AND sender = ?", agentID, num).First(&existingHandoff).Error == nil
		visionModel := ""
		visionErrText := ""
		visionStart := time.Now()
		visionAttempted := false
		needsHandoff := true
		visionAnswer := ""
		visionProductID := uint(0)
		mediaButtons := []services.ReplyButton{}
		workflow := activeVisionWorkflow(agentID, num)
		// Media bukan input menu statis. Tutup sesi menu lama agar jawaban lanjutan
		// terhadap analisis gambar tidak tersangkut sebagai pilihan menu.
		clearFlowSession(agentID, num)
		if agent.AIEnabled && (mediaAnalysisKind == "image" || mediaAnalysisKind == "sticker") && len(in.Data) > 0 {
			aiTurn = true
			visionAttempted = true
			if !alreadyHandled {
				if !automaticReplyStillAllowed(agentID, num) {
					logRow(displayText, "", nil)
					return
				}
				markBeforeReply()
				_ = services.WA(agentID).Typing(num, true)
			}
			var visionHistory []models.ChatHistory
			database.DB.Where("agent_id = ? AND sender = ? AND created_at > ?", agentID, num, time.Now().AddDate(0, 0, -7)).
				Order("created_at desc").Limit(12).Find(&visionHistory)
			for i, j := 0, len(visionHistory)-1; i < j; i, j = i+1, j-1 {
				visionHistory[i], visionHistory[j] = visionHistory[j], visionHistory[i]
			}
			result, visionErr := services.AnalyzeCustomerImage(agentID, prompt, tone, in.Text, workflow.Instruction, http.DetectContentType(in.Data), in.Data, visionHistory)
			if !replyAllowed() {
				_ = services.WA(agentID).Typing(num, false)
				logRow(displayText, "", nil)
				return
			}
			if visionErr == nil {
				ack = result.Reply
				imageAnalysis = result.Analysis
				imageAnalysisStatus = "completed"
				imageAnalysisModel = result.Model
				imageAnalysisConfidence = result.Confidence
				imageAnalysisAnswer = result.Answer
				imageAnalysisProductID = result.ProductID
				visionModel = result.Model
				visionAnswer = result.Answer
				visionProductID = result.ProductID
				needsHandoff = result.NeedsHuman || result.Confidence < 0.55
				imageAnalysisNeedsHuman = needsHandoff
				workflowHandled := false
				if !alreadyHandled && workflow.Kind == "checkout" && result.Answer != "" {
					if flowResult, active, accepted := handleCheckoutImageAnswer(agentID, num, result.Answer, in.WAMsgID, needsHandoff); active {
						workflowHandled = true
						needsHandoff = flowResult.handoff
						mediaButtons = flowResult.buttons
						ack = flowResult.reply
						if accepted {
							ack = "Foto berhasil dibaca dan dipakai sebagai jawaban.\n\n" + ack
						}
					}
				} else if !alreadyHandled && workflow.Kind == "form" && result.Answer != "" {
					if flowResult, active, accepted := handleAIFormImageAnswer(agentID, num, result.Answer, in.WAMsgID, needsHandoff); active {
						flowResult = renderAIFormConversation(context.Background(), agent, flowResult, result.Answer, visionHistory, false, num)
						workflowHandled = true
						needsHandoff = flowResult.handoff
						mediaButtons = flowResult.buttons
						ack = flowResult.reply
						if accepted {
							ack = "Foto berhasil dibaca dan dipakai sebagai jawaban.\n\n" + ack
						}
					}
				}
				if !alreadyHandled && workflow.Kind != "" && !workflowHandled {
					needsHandoff = false
					ack = result.Reply + "\n\nSaya belum mendapat jawaban yang sesuai dari foto itu. Silakan kirim foto yang lebih jelas atau jawab dengan teks."
				}
				if !alreadyHandled && workflow.Kind == "" && result.ProductID != 0 {
					markProductLead(agentID, num, "warm")
					mediaButtons = visionProductButtons(agentID, result.ProductID)
				}
				if needsHandoff && !result.NeedsHuman && workflow.Kind == "" {
					ack += " Detail gambarnya belum cukup jelas, jadi saya cek dulu biar tidak salah menilai ya."
				}
			} else {
				imageAnalysis = "Gambar belum dapat dianalisis otomatis. Perlu dicek lebih detail."
				imageAnalysisStatus = "failed"
				imageAnalysisNeedsHuman = true
				visionErrText = "vision: " + visionErr.Error()
				log.Printf("Vision gagal (agent %d, %s): %v", agentID, num, visionErr)
				if workflow.Kind != "" {
					needsHandoff = false
					ack = "Maaf, foto belum dapat dibaca. Silakan kirim ulang foto yang lebih jelas atau jawab pertanyaan aktif dengan teks."
				}
			}
			if !alreadyHandled {
				_ = services.WA(agentID).Typing(num, false)
			}
		}
		if agent.AIEnabled && !alreadyHandled {
			if needsHandoff {
				if err := queueHandoff(displayText, "needs_review"); err != nil {
					logRow(displayText, "", nil)
					return
				}
				ack = holdReply("needs_review")
				mediaButtons = nil
			}
			if len(mediaButtons) > 0 {
				if !automaticReplyStillAllowed(agentID, num) {
					logRow(displayText, "", nil)
					return
				}
				markBeforeReply()
				sendErr := sendButtons(ack, "Pilih tindak lanjut", mediaButtons)
				if canFallbackToText(sendErr) {
					sendErr = send(ack)
				}
				logRow(displayText, ack, sendErr)
			} else {
				logRow(displayText, ack, send(ack))
			}
		} else {
			logRow(displayText, "", nil)
		}
		if visionAttempted {
			logAITurn(agentID, num, displayText, ack, visionModel, 0, false, needsHandoff, visionErrText, time.Since(visionStart).Milliseconds(), services.RetrievalTrace{RetrievalMode: "vision"})
			dispatchImageAnalysisWebhook(agentID, sender, in, imageAnalysis, imageAnalysisStatus, imageAnalysisModel, imageAnalysisConfidence, imageAnalysisNeedsHuman, visionAnswer, visionProductID)
		}
		log.Printf("Media (%s) dari %s (agent %d) -> dianalisis jika didukung; handoff=%t", in.MediaType, num, agentID, needsHandoff)
		return
	}

	// Explicit menu navigation takes priority over a suspended collection draft.
	// Free-form input still falls through to checkout/AI; no draft is discarded.
	if !currentInput() {
		return
	}
	// A catalog/choice click is read-only and cannot fill an unrelated
	// active form, clear a menu, or confirm an order as a side effect.
	pickAnswer, manualPick := resolveInboxPick(agentID, num, in)
	selection := manualPick || interactiveSelection(in.ActionID)
	var menuResult flowResult
	if !selection && !customHandoffRequired {
		menuResult = handleFlowBeforeCollection(agentID, num, in.Text, in.ActionID)
	}
	productResult := productInteractionResult{}
	if !selection && !customHandoffRequired && !menuResult.handled {
		productResult = handleProductInteraction(agentID, num, in.Text, in.ActionID)
	}
	productAIContext := productResult.aiContext
	if productResult.handled {
		if productResult.handoff {
			if err := queueHandoff(displayText, "needs_review"); err != nil {
				logRow(displayText, "", nil)
				return
			}
			productResult.reply = workflowHandoffNotice(productResult.reply, holdReply("needs_review"))
			productResult.buttons = nil
		}
		var productSendErr error
		if len(productResult.buttons) > 0 {
			if !automaticReplyStillAllowed(agentID, num) {
				logRow(displayText, "", nil)
				return
			}
			markBeforeReply()
			productSendErr = sendButtons(productResult.reply, "Pilih salah satu", productResult.buttons)
			if canFallbackToText(productSendErr) {
				// Pesan teks tetap memastikan checkout bisa dilanjutkan saat tombol
				// interaktif ditolak oleh versi WhatsApp penerima.
				productSendErr = send(productResult.reply)
			}
		} else if strings.TrimSpace(productResult.reply) != "" {
			productSendErr = send(productResult.reply)
		}
		logRow(displayText, productResult.reply, productSendErr)
		return
	}

	// 2b. Continue non-product collection only when explicit menu navigation did
	// not handle the message. Existing booking/consultation drafts remain intact.
	formResult := aiFormRuntimeResult{}
	if !selection && !customHandoffRequired && agent.AIEnabled && !menuResult.handled && productAIContext == "" && !strings.HasPrefix(in.ActionID, "flow:") {
		formResult = handleAIFormMessage(agentID, num, in.Text, in.ActionID)
	}
	if productAIContext == "" && formResult.handled {
		if formResult.handoff {
			if err := queueHandoff(displayText+"\n\n"+formResult.handoffSummary, "needs_review"); err != nil {
				logRow(displayText, "", nil)
				return
			}
			formResult.reply = workflowHandoffNotice(formResult.reply, holdReply("needs_review"))
			formResult.buttons = nil
		}
		var formSendErr error
		if len(formResult.buttons) > 0 {
			if !automaticReplyStillAllowed(agentID, num) {
				logRow(displayText, "", nil)
				return
			}
			markBeforeReply()
			formSendErr = sendButtons(formResult.reply, "Pilih salah satu", formResult.buttons)
			if canFallbackToText(formSendErr) {
				formSendErr = send(formResult.reply)
			}
		} else if strings.TrimSpace(formResult.reply) != "" {
			formSendErr = send(formResult.reply)
		}
		logRow(displayText, formResult.reply, formSendErr)
		return
	}

	// 2c. Alur/menu otomatis diproses sebelum jam kerja, auto-reply, dan AI. Menu
	// deterministik tetap dapat melayani pelanggan meskipun AI sedang nonaktif.
	if result := menuResult; productAIContext == "" && result.handled {
		if result.handoff {
			if err := queueHandoff(displayText, "needs_review"); err != nil {
				logRow(displayText, "", nil)
				return
			}
			if result.imageID == "" {
				result.reply = flowHandoffReply(result.reply)
			}
			result.fallback = result.reply
			result.buttons = nil
			log.Printf("Alur menandai Butuh CS internal (agent %d, %s)", agentID, num)
		}
		if result.imageID != "" {
			logRow(displayText, "", nil)
			markBeforeReply()
			if err := deliverFlowImageReply(agentID, num, result, outboundHandoffID, replyAllowed); err != nil && !errors.Is(err, errAutomaticReplyPaused) {
				log.Printf("WA gambar alur gagal mengirim (agent %d): %v", agentID, err)
			}
			return
		}
		if strings.TrimSpace(result.reply) != "" {
			if !automaticReplyStillAllowed(agentID, num) {
				logRow(displayText, "", nil)
				return
			}
			markBeforeReply()
			var flowSendErr error
			guard := func() error {
				if !replyAllowed() {
					return errAutomaticReplyPaused
				}
				return nil
			}
			if len(result.buttons) > 0 {
				outboundWAMsgID, flowSendErr = sendAutomaticOutbound(agentID, services.Outbound{To: num, Type: "buttons", Text: result.reply, Footer: "Pilih salah satu", Buttons: result.buttons, Delay: flowDelay(result.delayMin, result.delayMax)}, guard)
				if canFallbackToText(flowSendErr) {
					outboundWAMsgID, flowSendErr = sendAutomaticReplyPart(agentID, sender, result.fallback, 0, guard)
					result.reply = result.fallback
				}
			} else {
				outboundWAMsgID, flowSendErr = sendAutomaticReplyPart(agentID, sender, result.reply, flowDelay(result.delayMin, result.delayMax), guard)
			}
			if flowSendErr != nil {
				log.Printf("WA alur gagal mengirim (agent %d, %s): %v", agentID, num, flowSendErr)
			}
			logRow(displayText, result.reply, flowSendErr)
		} else {
			logRow(displayText, "", nil)
		}
		return
	}

	// 3. Di luar jam kerja -> kirim pesan away (sekali), jangan panggil AI.
	if !withinBusinessHours(agent) {
		if customHandoffRequired && routeHandoff(false) {
			return
		}
		away := agent.AwayMessage
		if away == "" {
			away = "Mohon maaf, saat ini di luar jam operasional. Pesan kakak sudah kami terima dan akan kami balas pada jam kerja ya 🙏"
		}
		var last models.ChatHistory
		database.DB.Where("agent_id = ? AND sender = ? AND reply <> '' AND delivery_status IN ?", agentID, num, []string{"sent", "delivered", "read", "read_inferred", "played", ""}).Order("created_at DESC, id DESC").First(&last)
		if last.Reply != away {
			logRow(displayText, away, send(away))
		} else {
			logRow(displayText, "", nil)
		}
		return
	}

	// 4. Sapaan untuk kontak baru.
	// Pure greeting: kirim template saja (hindari double greeting + balasan AI).
	// Pesan pertama berisi intent + AI on: lewati template; AI menjawab langsung.
	// AI off: simpan welcome sebagai bubble sendiri lalu lanjut auto-reply/inbox.
	firstMessageIDs := append([]string(nil), in.WAMsgIDs...)
	if in.WAMsgID != "" {
		firstMessageIDs = append(firstMessageIDs, in.WAMsgID)
	}
	if !selection && !customHandoffRequired && agent.GreetingEnabled && agent.GreetingMessage != "" && isNewContact(agentID, num, firstMessageIDs...) {
		if isGenericGreetingMessage(in.Text) {
			logRow(displayText, agent.GreetingMessage, send(agent.GreetingMessage))
			return
		}
		if !agent.AIEnabled {
			err := send(agent.GreetingMessage)
			persistAutomaticReplyPart(agentID, num, agent.GreetingMessage, outboundWAMsgID, 0, err)
			outboundWAMsgID = ""
			if err != nil {
				log.Printf("Gagal kirim greeting (agent %d, %s): %v", agentID, num, err)
				logRow(displayText, "", nil)
				return
			}
		}
	}

	// 4b. Auto-reply kata kunci (instan, tanpa AI) -> dicek sebelum AI agar cepat & hemat biaya.
	if reply, matched := matchAutoReply(agentID, in.Text); !selection && !customHandoffRequired && productAIContext == "" && formResult.context == "" && matched {
		logRow(displayText, reply, send(reply))
		return
	}

	// 4c. Balasan AI dimatikan -> bot tidak menjawab, pesan dicatat ke inbox untuk dibalas manual.
	if !agent.AIEnabled {
		logRow(displayText, "", nil)
		return
	}

	// 6. Jawaban AI teks biasa.
	aiTurn = true
	if !replyAllowed() {
		logRow(displayText, "", nil)
		return
	}
	if !customHandoffRequired && productAIContext == "" && formResult.context == "" && in.MediaType == "" {
		if manualPick {
			markBeforeReply()
			guard := func() error {
				current, matched := resolveInboxPick(agentID, num, in)
				if !matched || current != pickAnswer || !replyAllowed() {
					return errAutomaticReplyPaused
				}
				return nil
			}
			var sendErr error
			outboundWAMsgID, sendErr = sendAutomaticReplyPart(agentID, sender, pickAnswer, 0, guard)
			logRow(displayText, pickAnswer, sendErr)
			return
		}
		if out := renderInteractive(agent, in.Text, in.ActionID); out != nil {
			markBeforeReply()
			out.To = num
			guard := func() error {
				if !replyAllowed() || !interactiveStillCurrent(agent, in.Text, in.ActionID, *out) {
					return errAutomaticReplyPaused
				}
				return nil
			}
			var sendErr error
			outboundWAMsgID, sendErr = sendAutomaticOutbound(agentID, *out, guard)
			if out.Type == "interactive" && canFallbackToText(sendErr) && !errors.Is(sendErr, errPreviousDeliveryUncertain) {
				outboundWAMsgID, sendErr = sendAutomaticReplyPart(agentID, sender, out.Text, 0, guard)
			}
			logRow(displayText, out.Text, sendErr)
			return
		}
		// An obsolete button must not be interpreted as an order or a free-form prompt.
		if selection {
			logRow(displayText, "", nil)
			return
		}
	}
	contextCtx, cancelContext := context.WithTimeout(context.Background(), 5*time.Second)
	excludeIDs := in.WAMsgIDs
	if len(excludeIDs) == 0 && in.WAMsgID != "" {
		excludeIDs = []string{in.WAMsgID}
	}
	history, historyErr := services.LoadRecentChatContext(contextCtx, database.DB, agentID, num, excludeIDs)
	cancelContext()
	if historyErr != nil {
		if err := queueHandoff(displayText, "needs_review"); err != nil {
			logRow(displayText, "", nil)
			return
		}
		logRow(displayText, holdReply("needs_review"), send(holdReply("needs_review")))
		return
	}

	// Inject konteks ongkir realtime kalau user tanya ongkir.
	// Perkaya link Maps / URL: resolve short link, parse koordinat/nama, judul halaman.
	// Teks asli tetap di log (displayText); model menerima versi ter-enrich.
	turnStart := time.Now()
	aiUserMsg := services.EnrichUserMessageForAI(in.Text)
	if aiUserMsg != in.Text {
		log.Printf("Link enrich (agent %d, %s): pesan diperkaya konteks link/lokasi", agentID, num)
	}
	aiUserMsg, quoteCurrent := withInboxQuote(agentID, num, in.ReplyTo, aiUserMsg)
	previousInput := currentInput
	currentInput = func() bool { return previousInput() && quoteCurrent() && !newerInbound(agentID, num, in.WAMsgID) }
	routingText := workflowCustomerText(in.Text, history)
	var workflow services.WorkflowOption
	var editReply string
	if !customHandoffRequired && formResult.context == "" && productAIContext == "" {
		editReply = explicitCodeEdit(agent, num, routingText, false)
		if editReply == "" {
			workflow = suggestedWorkflow(agentID, routingText)
		}
	}
	shippingCtx := ""
	if editReply == "" && !customHandoffRequired {
		shippingCtx = maybeBuildShippingContext(agent, in.Text, history)
	}
	usedShippingTool := strings.Contains(shippingCtx, "ONGKIR_")
	turnError := shippingTurnError(shippingCtx)

	chatResult := services.ChatResult{Reply: editReply, Trace: services.RetrievalTrace{RetrievalMode: "workflow", AnswerKind: "workflow"}}
	var err error
	if editReply == "" {
		chatResult, err = services.ChatWithKnowledge(agentID, prompt, tone, aiUserMsg, history, services.ChatOptions{Workflow: workflow, Sender: num, CustomerGivenName: inboxGreetingName(agentID, num, in.PushName), CustomerAttachment: mediaProcessedAsContext && mediaAnalysisKind != "audio", ShippingContext: shippingCtx, ServiceContext: strings.TrimSpace(formResult.context + "\n" + productAIContext), LatestCustomerMessage: in.Text, SourceMessageID: in.WAMsgID, RequiredHandoff: productResult.requiredHandoff || formResult.requiredHandoff || customHandoffRequired})
	}
	// A customer may start another message while the model is generating.
	// Give that message a chance to supersede this one before committing.
	for deadline := time.Now().Add(18 * time.Second); time.Now().Before(deadline); {
		if until, _ := customerActivity(agentID, num); until.IsZero() || operatorComposing(agentID, num) {
			break
		}
		time.Sleep(250 * time.Millisecond)
	}
	chatResult.EnforceCurrentKnowledge(context.Background(), agentID)
	if customHandoffRequired {
		chatResult.RequireCustomHandoff()
	}
	if !replyAllowed() {
		logRow(displayText, "", nil)
		return
	}
	reply := chatResult.Reply
	escalate := chatResult.Escalate
	modelName := chatResult.Model
	knowledgeCount := chatResult.Trace.KnowledgeUsedCount
	trace := chatResult.Trace
	if escalate && trace.AnswerCheckIssue != "" && turnError == "" {
		turnError = "ai: " + trace.AnswerCheckIssue
	}
	if err != nil {
		log.Printf("AI error (agent %d) dari %s: %v", agentID, num, err)
		reply = "Maaf, ada kendala teknis."
		escalate = true
		turnError = "ai: provider_unavailable"
	}
	reply, escalate, turnError = applyEscalationPolicy(agentID, prompt, tone, in.Text, history, reply, escalate, turnError)
	if escalate {
		// Notify the customer only after the CS queue has been saved.
		reply = chatResult.HandoffMessageWithNotice(services.RenderHandoffTemplate(agent.HandoffMessage, in.PushName, agent.Name, num))
		handoffErr := queueHandoff(displayText+"\n\n"+formResult.handoffSummary, chatResult.HandoffReason)
		if handoffErr != nil {
			logRow(displayText, "", nil)
			return
		}
		log.Printf("Eskalasi internal / Butuh CS (agent %d) dari %s: %q", agentID, num, in.Text)
	}
	reply = strings.TrimSpace(reply)
	if formResult.context == "" && productAIContext == "" && !escalate {
		// Both a model directive and a free-form request must pass the same
		// consent and ownership checks. Render and deliver each result once.
		productStart, hasProduct := handleProductCheckoutDirective(agentID, num, reply, routingText)
		var formStart aiFormRuntimeResult
		hasForm := false
		if !hasProduct {
			formStart, hasForm = handleAIFormDirective(agentID, num, reply, routingText)
		}
		if !hasProduct && !hasForm {
			productStart, hasProduct = startProductFromFreeCollection(agentID, num, in.Text, reply)
		}
		if !hasProduct && !hasForm {
			formStart, hasForm = startAIFormFromFreeCollection(agentID, num, in.Text, reply)
		}
		if hasProduct || hasForm {
			var buttons []services.ReplyButton
			title, summary := "Isi data", ""
			if hasProduct {
				productStart = renderProductCheckoutConversation(context.Background(), agent, productStart, in.Text, history, num)
				reply, buttons, escalate = productStart.reply, productStart.buttons, productStart.handoff
				title = "Isi pesanan"
			} else {
				formStart = renderAIFormConversation(context.Background(), agent, formStart, in.Text, history, false, num)
				reply, buttons, escalate, summary = formStart.reply, formStart.buttons, formStart.handoff, formStart.handoffSummary
			}
			if !replyAllowed() {
				logRow(displayText, "", nil)
				return
			}
			if escalate {
				if err := queueHandoff(strings.TrimSpace(displayText+"\n\n"+summary), "needs_review"); err != nil {
					logRow(displayText, "", nil)
					return
				}
				reply, buttons = workflowHandoffNotice(reply, holdReply("needs_review")), nil
			}
			var deliveryErr error
			if len(buttons) > 0 {
				markBeforeReply()
				deliveryErr = sendButtons(reply, title, buttons)
				if canFallbackToText(deliveryErr) {
					deliveryErr = send(reply)
				}
			} else if strings.TrimSpace(reply) != "" {
				deliveryErr = send(reply)
			}
			logRow(displayText, reply, deliveryErr)
			logAITurn(agentID, num, displayText, reply, modelName, knowledgeCount, usedShippingTool, escalate, turnError, time.Since(turnStart).Milliseconds(), trace)
			return
		}
		if unconfiguredFormRequest(reply) {
			reply = serviceClarification
		}
	}
	latencyMs := time.Since(turnStart).Milliseconds()
	reply = services.LinkifyWhatsApp(reply, agent.Number) // nomor WA jadi tautan klik (kecuali nomor sendiri)
	if !automaticReplyStillAllowed(agentID, num) {
		logRow(displayText, "", nil)
		return
	}
	markBeforeReply()

	turnDeliveryAllowed := func() bool {
		if !replyAllowed() {
			return false
		}
		var count int64
		err := database.DB.Model(&models.ChatHistory{}).
			Where("agent_id = ? AND sender = ? AND from_human = ? AND COALESCE(media_type, '') <> 'call' AND created_at >= ?", agentID, num, true, turnStart).
			Count(&count).Error
		return err == nil && count == 0
	}
	knowledgeIssue := ""
	turnReplyAllowed := func() bool {
		if !turnDeliveryAllowed() {
			return false
		}
		knowledgeIssue = chatResult.KnowledgeIssue(context.Background(), agentID)
		return knowledgeIssue == ""
	}
	// Persist each actual WA bubble immediately. A later failure must never
	// enqueue the already-sent prefix for retry or lose its receipt identity.
	chunkedLogged := false
	sendAIText := func(text string, delay time.Duration, guard func() bool) error {
		if !chunkedLogged {
			logRow(displayText, "", nil)
			chunkedLogged = true
		}
		return sendChunked(agentID, sender, text, delay, guard, func(part, messageID string, err error) {
			row := models.ChatHistory{AgentID: agentID, Sender: num, Reply: part, WAMsgID: strings.TrimSpace(messageID)}
			if outboundHandoffID == 0 && !chatResult.Escalate {
				row.ReplyKind = models.ChatReplyKindAI
			}
			if !chatResult.Escalate || chatResult.HasVerifiedHandoffAnswer() {
				row.AIEvidenceJSON = chatResult.DeliveryEvidenceJSON(agentID, num, part)
			}
			persistAutomaticReplyPayload(row, outboundHandoffID, err)
		})
	}
	// The source may disappear during the typing delay. Stop that draft, save a
	// team request, then send only the acknowledgement (with takeover checks).
	holdChangedKnowledge := func() {
		if !turnDeliveryAllowed() {
			logRow(displayText, "", nil)
			return
		}
		if err := queueHandoff(displayText+"\n\n"+formResult.handoffSummary, knowledgeIssue); err != nil {
			logRow(displayText, "", nil)
			return
		}
		trace.AnswerCheckIssue, trace.ResponseValidated = knowledgeIssue, false
		chatResult = services.ChatResult{Escalate: true, HandoffReason: knowledgeIssue}
		if err := sendAIText(holdReply(knowledgeIssue), 0, turnDeliveryAllowed); err != nil {
			log.Printf("WA send handoff gagal (agent %d): %v", agentID, err)
		}
		logAITurn(agentID, num, displayText, holdReply(knowledgeIssue), modelName, knowledgeCount, usedShippingTool, true, "ai: "+knowledgeIssue, time.Since(turnStart).Milliseconds(), trace)
	}
	if !turnReplyAllowed() {
		if knowledgeIssue != "" {
			holdChangedKnowledge()
		} else {
			logRow(displayText, "", nil)
		}
		return
	}
	var sendErr error
	if chatResult.AttachmentPath != "" {
		row, mediaBytes, err := prepareAutomaticImageReply(agentID, num, reply, chatResult)
		if err != nil {
			knowledgeIssue = "image_source_unavailable"
			holdChangedKnowledge()
			return
		}
		logRow(displayText, "", nil)
		chunkedLogged = true
		row.WAMsgID, sendErr = sendAutomaticOutbound(agentID, services.Outbound{To: num, Type: "image", Text: reply, MIME: row.Mimetype, Bytes: mediaBytes}, func() error {
			if !turnReplyAllowed() {
				return errAutomaticReplyPaused
			}
			return nil
		})
		if errors.Is(sendErr, errAutomaticReplyPaused) {
			_ = os.Remove(row.MediaPath)
		} else {
			persistAutomaticReplyPayload(row, outboundHandoffID, sendErr)
		}
	} else {
		sendErr = sendAIText(reply, services.AdaptiveAIReplyDelay(reply), turnReplyAllowed)
	}
	if knowledgeIssue != "" {
		holdChangedKnowledge()
		return
	}
	if sendErr != nil {
		log.Printf("WA send balasan gagal (agent %d, %s): %v", agentID, num, sendErr)
	}
	if !chunkedLogged {
		logRow(displayText, reply, sendErr)
	}
	logAITurn(agentID, num, displayText, reply, modelName, knowledgeCount, usedShippingTool, escalate, turnError, latencyMs, trace)

	// Perbarui ringkasan bertahap di background setelah percakapan.
	services.WA(agentID).GoForAccount("maybeSummarize", func() { maybeSummarize(agent, num) })

}

// historyWithinContextBudget memilih sebanyak mungkin percakapan terbaru berdasarkan
// kapasitas teks, bukan jumlah pesan tetap. Input dari DB berurutan terbaru -> lama,
// output dikembalikan kronologis agar role user/asisten tetap tepat untuk model.
func historyWithinContextBudget(newestFirst []models.ChatHistory, maxRunes int) []models.ChatHistory {
	if maxRunes <= 0 || len(newestFirst) == 0 {
		return nil
	}
	selected := make([]models.ChatHistory, 0, len(newestFirst))
	used := 0
	for _, row := range newestFirst {
		rowRunes := len([]rune(row.Message)) + len([]rune(row.Reply))
		if len(selected) > 0 && used+rowRunes > maxRunes {
			break
		}
		selected = append(selected, row)
		used += rowRunes
	}
	for left, right := 0, len(selected)-1; left < right; left, right = left+1, right-1 {
		selected[left], selected[right] = selected[right], selected[left]
	}
	return selected
}

// applyEscalationPolicy menyelaraskan penanganan [[ESCALATE]] antara production dan simulator:
// ketidakpastian dan permintaan manusia diteruskan tanpa menebak jawaban pengganti.
func applyEscalationPolicy(agentID uint, enhancedPrompt, tone, userMsg string, history []models.ChatHistory, reply string, escalate bool, turnError string) (string, bool, string) {
	// A model that cannot establish an answer must be allowed to request review.
	// Do not use a second speculative completion to suppress that handoff.
	if escalate {
		return humanFacingHoldReply, true, turnError
	}
	return reply, false, turnError
}

// Sinyal handoff yang jelas: permintaan eksplisit ke manusia, atau topik sensitif
// yang memang harus ditangani CS. Pencocokan memakai batas kata supaya singkatan
// pendek seperti "cs" tidak ikut cocok di dalam kata lain (mis. "graphics"), tetapi
// bentuk percakapan sehari-hari seperti "csnya" tetap dikenali.

// humanHandoffReason mengembalikan alasan handoff dini (sebelum model bekerja),
// atau kosong bila percakapan masih layak ditangani AI.
func humanHandoffReason(message string) string {
	return services.EarlyHandoffReason(message)
}

// The simulator previews the configured behavior even before AI activation.
func configuredHandoff(agent models.Agent, message string, allowAnswer bool) (immediate string, answerFirst bool) {
	if reason := humanHandoffReason(message); reason != "" {
		return reason, false
	}
	reason := services.CustomHandoffReason(message, agent.HandoffTriggers)
	if reason != "" && agent.HandoffAnswerFirst && allowAnswer {
		return "", true
	}
	return reason, false
}

func shouldAllowHumanHandoff(message string) bool {
	return humanHandoffReason(message) != ""
}

func containsAnyText(value string, needles ...string) bool {
	for _, needle := range needles {
		if strings.Contains(value, needle) {
			return true
		}
	}
	return false
}

// sendChunked mengirim balasan AI dalam 1-3 bubble (per paragraf), masing-masing dengan
// jeda "mengetik" alami dari SendMessage — terasa seperti manusia, bukan satu dinding teks.
// Injectable transport keeps the automatic-origin boundary regression-testable.
var sendAutomaticReplyPart = func(agentID uint, to types.JID, text string, delay time.Duration, beforeSend func() error) (string, error) {
	return sendAutomaticOutbound(agentID, services.Outbound{To: to.ToNonAD().User, Type: "text", Text: text, Delay: delay}, beforeSend)
}

var sendAutomaticReplyButtons = func(agentID uint, to, body, footer string, buttons []services.ReplyButton, beforeSend func() error) (string, error) {
	return sendAutomaticOutbound(agentID, services.Outbound{To: to, Type: "buttons", Text: body, Footer: footer, Buttons: buttons}, beforeSend)
}

func sendChunked(agentID uint, to types.JID, text string, delay time.Duration, guard func() bool, observers ...func(part, messageID string, err error)) error {
	parts := splitReply(text)
	notify := func(part, id string, err error) {
		for _, observer := range observers {
			observer(part, id, err)
		}
	}
	for index, part := range parts {
		partDelay := delay
		if index > 0 {
			partDelay = 0
		}
		beforeSend := func() error {
			if guard != nil && !guard() {
				return errAutomaticReplyPaused
			}
			return nil
		}
		if err := beforeSend(); err != nil {
			return err
		}
		messageID, err := sendAutomaticReplyPart(agentID, to.ToNonAD(), part, partDelay, beforeSend)
		if err != nil {
			if !errors.Is(err, errAutomaticReplyPaused) {
				if errors.Is(err, services.ErrWASendTimeout) {
					// The attempted bubble may already be delivered. A later receipt
					// belongs only to it, never to the unattempted suffix.
					notify(part, strings.TrimSpace(messageID), err)
					if index+1 < len(parts) {
						notify(strings.Join(parts[index+1:], "\n\n"), "", errPreviousDeliveryUncertain)
					}
					return err
				}
				// Only the unsent suffix may be retried. Operator takeover cancels
				// it entirely while preserving previously sent bubbles.
				notify(strings.Join(parts[index:], "\n\n"), "", err)
			}
			return err
		}
		notify(part, strings.TrimSpace(messageID), nil)
	}
	return nil
}

// splitReply memecah teks per paragraf (baris kosong), maksimal 3 bubble; sisanya digabung ke bubble terakhir.
func splitReply(text string) []string {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil
	}
	var parts []string
	for _, p := range strings.Split(text, "\n\n") {
		if p = strings.TrimSpace(p); p != "" {
			parts = append(parts, p)
		}
	}
	if len(parts) == 0 {
		return []string{text}
	}
	if len(parts) > 3 {
		parts = append(parts[:2], strings.Join(parts[2:], "\n\n"))
	}
	return parts
}

// withinBusinessHours true bila jam kerja nonaktif, atau waktu sekarang berada dalam rentang jam kerja.
func withinBusinessHours(a models.Agent) bool {
	if !a.BusinessHoursEnabled || a.BusinessStart == "" || a.BusinessEnd == "" {
		return true
	}
	cur := time.Now().Format("15:04")
	if a.BusinessStart <= a.BusinessEnd {
		return cur >= a.BusinessStart && cur <= a.BusinessEnd
	}
	return cur >= a.BusinessStart || cur <= a.BusinessEnd // rentang melewati tengah malam
}

func isNewContact(agentID uint, num string, incomingIDs ...string) bool {
	var first models.ChatHistory
	err := database.DB.Where("agent_id = ? AND sender = ?", agentID, num).Order("created_at ASC, id ASC").First(&first).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return true
	}
	if err != nil || first.Message == "" || first.Reply != "" || first.FromHuman {
		return false
	}
	// Ingress writes the incoming burst before running automation. Only a burst
	// containing this contact's first message is eligible for the greeting.
	for _, id := range incomingIDs {
		if id != "" && id == first.WAMsgID {
			return true
		}
	}
	return false
}

// storeMedia menyimpan byte media ke disk dan mengembalikan path-nya (kosong bila gagal).
func storeMedia(agentID uint, data []byte, mimetype, fileName string) string {
	dir := fmt.Sprintf("data/media/agent-%d", agentID)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		log.Printf("gagal buat folder media: %v", err)
		return ""
	}
	full := filepath.Join(dir, fmt.Sprintf("%d%s", time.Now().UnixNano(), mediaExt(mimetype, fileName)))
	if err := os.WriteFile(full, data, 0o600); err != nil {
		log.Printf("gagal simpan media: %v", err)
		return ""
	}
	return full
}

func mediaExt(mimetype, fileName string) string {
	if fileName != "" {
		if e := filepath.Ext(fileName); e != "" {
			return e
		}
	}
	mt := mimetype
	if i := strings.IndexByte(mt, ';'); i >= 0 {
		mt = mt[:i]
	}
	if exts, _ := mime.ExtensionsByType(strings.TrimSpace(mt)); len(exts) > 0 {
		return exts[0]
	}
	return ".bin"
}

func mediaPlaceholder(mediaType, fileName string) string {
	switch mediaType {
	case "image":
		return "📷 Foto"
	case "video":
		return "🎥 Video"
	case "audio":
		return "🎤 Pesan suara"
	case "sticker":
		return "🌟 Stiker"
	case "document":
		if fileName != "" {
			return "📎 " + fileName
		}
		return "📎 Dokumen"
	case "location":
		return "📍 Lokasi"
	}
	return ""
}

func logTurn(agentID uint, num, msg, reply string, fromHuman bool, replyTo string, replyText string) {
	if err := database.DB.Create(&models.ChatHistory{
		AgentID: agentID, Sender: num, Message: msg, Reply: reply, FromHuman: fromHuman,
		ReplyTo: replyTo, ReplyText: replyText,
	}).Error; err != nil {
		log.Printf("Gagal logTurn (agent %d, %s): %v", agentID, num, err)
	}
}

// --- Cek Ongkir Realtime via RajaOngkir ---

func extractDestinationCity(msg string) string {
	msg = " " + strings.ToLower(msg)
	patterns := []string{" ke ", " tujuan ", " ongkir ", " kirim "}
	stopWords := map[string]bool{
		"berapa": true, "kak": true, "ya": true, "dong": true, "sih": true, "nih": true,
		"brp": true, "gan": true, "min": true, "bro": true, "bang": true, "mas": true,
		"mbak": true, "mba": true, "om": true, "bos": true, "koh": true, "deh": true,
		"yah": true, "weh": true, "lur": true, "boss": true, "kuy": true, "guy": true,
		"brapa": true, "berape": true, "kaka": true, "abang": true, "kanda": true,
		"yaa": true, "sihh": true, "dehh": true, "ap": true, "berap": true,
		"berapa?": true, "brp?": true, "dong?": true, "ya?": true, "kak?": true,
		"untuk": true, "produk": true, "barang": true, "paket": true, "aja": true,
	}
	for _, p := range patterns {
		if idx := strings.Index(msg, p); idx >= 0 {
			rest := msg[idx+len(p):]
			rawWords := strings.Fields(rest)
			var words []string
			for _, w := range rawWords {
				if w = cleanShippingWord(w); w != "" {
					words = append(words, w)
				}
			}
			if len(words) > 0 {
				start := 0
				if words[0] == "ke" || words[0] == "di" {
					start = 1
				}
				for start < len(words) && stopWords[words[start]] {
					start++
				}
				if start >= len(words) {
					return ""
				}
				end := start
				for end < len(words) && !stopWords[words[end]] {
					end++
				}
				return strings.Join(words[start:end], " ")
			}
		}
	}
	return ""
}

func cleanShippingWord(w string) string {
	return strings.Trim(strings.ToLower(w), " \t\n\r.,?!:;\"'()[]{}")
}

func maybeBuildShippingContext(agent models.Agent, msg string, history []models.ChatHistory) string {
	if agent.OriginCityID == 0 || nonPostalTarget.MatchString(msg) {
		return ""
	}
	explicit := detectShippingIntent(msg)
	past, ok := previousAssistantTurn(history)
	if !explicit && (!ok || !shippingFollowup(past)) {
		return ""
	}
	destText := shippingDestination(msg, explicit)
	if destText == "" && !explicit {
		return ""
	}
	name, eligible, mixed := shippingProductScope(agent.ID, msg, past.Message)
	if name != "" && destText != "" && (productNameMentioned(destText, name) || productNameMentioned(name, destText)) {
		destText = ""
	}
	if mixed {
		return "ONGKIR_NEED_PRODUCT: Cara penyerahan berbeda antarproduk. Pastikan dulu produk yang dimaksud."
	}
	if !eligible {
		return ""
	}
	if destText == "" {
		return "ONGKIR_NEED_DESTINATION: Perlu nama kota atau kabupaten tujuan untuk mengecek ongkir. Jangan minta alamat lengkap."
	}
	cities := services.ResolveCity(destText)
	if len(cities) == 0 {
		return "ONGKIR_NOTFOUND: Tujuan belum cocok. Tanyakan kota atau kecamatan untuk memperjelas tujuan."
	}
	if len(cities) > 1 {
		// Ambiguous — kasih pilihan ke AI
		var sb strings.Builder
		sb.WriteString("\n\nONGKIR_AMBIGUOUS:\nBeberapa kota ditemukan:\n")
		for i, c := range cities {
			sb.WriteString(fmt.Sprintf("%d. %s (%s)\n", i+1, c.FullName, c.Province))
		}
		sb.WriteString("Minta pelanggan menyebutkan nama kota atau kecamatan tujuan yang sesuai.\n")
		return sb.String()
	}

	city := cities[0]
	couriers := normalizeCouriers(agent.EnabledCouriers)
	if len(couriers) == 0 {
		couriers = []string{"jne", "jnt", "sicepat"}
	}
	weight := agent.DefaultWeightGram
	if weight <= 0 {
		weight = 1000
	}

	results, err := services.CheckShippingCost(agent.OriginCityID, city.RajaOngkirID, weight, couriers)
	if err != nil {
		return "ONGKIR_ERROR: Pengecekan ongkir sedang terkendala. Belum ada tarif yang bisa dipastikan."
	}
	if len(results) == 0 {
		return "ONGKIR_EMPTY: Tarif tujuan ini belum tersedia. Jangan simpulkan wilayah ini tidak terlayani."
	}

	var sb strings.Builder
	sb.WriteString("\n\nONGKIR_REALTIME:\n")
	sb.WriteString(fmt.Sprintf("Kota asal: %s\n", agent.OriginCityName))
	sb.WriteString(fmt.Sprintf("Tujuan: %s\n", city.FullName))
	sb.WriteString(fmt.Sprintf("Berat: %dg\n", weight))
	for _, r := range results {
		estimate := strings.TrimSpace(r.Estimate)
		if estimate == "" {
			estimate = "-"
		}
		sb.WriteString(fmt.Sprintf("%s %s: %s (estimasi %s hari)\n", r.Courier, r.Service, formatRupiah(r.Cost), estimate))
	}
	sb.WriteString("Tarif adalah perkiraan berdasarkan berat di atas dan dapat berubah.")
	return sb.String()
}

func normalizeCouriers(raw string) []string {
	allowed := map[string]bool{"jne": true, "jnt": true, "sicepat": true, "pos": true, "tiki": true, "anteraja": true, "wahana": true}
	seen := map[string]bool{}
	var out []string
	for _, p := range strings.Split(raw, ",") {
		code := strings.ToLower(strings.TrimSpace(p))
		code = strings.ReplaceAll(code, "&", "n")
		code = strings.ReplaceAll(code, " ", "")
		if code == "j&t" || code == "jntcargo" {
			code = "jnt"
		}
		if allowed[code] && !seen[code] {
			out = append(out, code)
			seen[code] = true
		}
	}
	return out
}

func formatRupiah(n int) string {
	s := strconv.Itoa(n)
	if len(s) <= 3 {
		return "Rp" + s
	}
	var parts []string
	for len(s) > 3 {
		parts = append([]string{s[len(s)-3:]}, parts...)
		s = s[:len(s)-3]
	}
	if s != "" {
		parts = append([]string{s}, parts...)
	}
	return "Rp" + strings.Join(parts, ".")
}

func shippingTurnError(ctx string) string {
	switch {
	case strings.Contains(ctx, "ONGKIR_ERROR"):
		return "shipping: error"
	case strings.Contains(ctx, "ONGKIR_EMPTY"):
		return "shipping: empty"
	case strings.Contains(ctx, "ONGKIR_NOTFOUND"):
		return "shipping: not_found"
	default:
		return ""
	}
}

// ListHandoffs: daftar kontak yang sedang butuh ditangani manusia (bot pause).
func ListHandoffs(c *gin.Context) {
	var hs []models.Handoff
	database.DB.Where("agent_id = ?", currentAgentID(c)).Order("created_at desc").Find(&hs)
	c.JSON(200, gin.H{"data": hs})
}

// ResumeHandoff: hapus handoff -> bot lanjut auto-reply ke kontak itu lagi.
func ResumeHandoff(c *gin.Context) {
	agentID, ok := resolveAgent(c)
	if !ok {
		return
	}
	sender := strings.TrimSpace(c.Param("sender"))
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		var agent models.Agent
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&agent, agentID).Error; err != nil {
			return err
		}
		var ho models.Handoff
		if err := tx.Where("agent_id = ? AND sender = ?", agentID, sender).First(&ho).Error; err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		if ho.AssignedUserID != 0 && ho.AssignedUserID != currentUserID(c) && !isTenantAdmin(c) {
			return fmt.Errorf("Percakapan ditangani CS lain")
		}
		var work models.ConversationWork
		if err := tx.Where("agent_id = ? AND sender = ?", agentID, sender).First(&work).Error; err == nil {
			if work.AssignedUserID != 0 && work.AssignedUserID != currentUserID(c) && !isTenantAdmin(c) {
				return fmt.Errorf("Percakapan ditangani CS lain")
			}
			if err := tx.Model(&work).Updates(map[string]any{"assigned_user_id": 0, "status": "resolved", "waiting_since": nil, "due_at": nil, "resolved_at": time.Now(), "version": gorm.Expr("version + 1")}).Error; err != nil {
				return err
			}
		} else if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		if err := cancelPendingAIReplies(tx, agentID, sender); err != nil {
			return err
		}
		if err := tx.Where("agent_id = ? AND sender = ?", agentID, sender).Delete(&models.Handoff{}).Error; err != nil {
			return err
		}
		return tx.Model(&models.Contact{}).Where("agent_id = ? AND number = ?", agentID, sender).Update("manual_pause_until", nil).Error
	})
	if err != nil {
		c.JSON(409, gin.H{"error": "Percakapan belum bisa dikembalikan ke AI"})
		return
	}
	publishInboxEvent(agentID, sender, "handoff")
	c.JSON(200, gin.H{"message": "Percakapan dikembalikan ke AI"})
}

// StartAgents menyambungkan ulang semua agent yang sudah punya device saat startup.
func StartAgents() {
	var agents []models.Agent
	if err := database.DB.Find(&agents).Error; err != nil {
		log.Printf("Gagal mengambil agent saat startup: %v", err)
		return
	}
	for i := range agents {
		a := agents[i]
		// Sesi WA selalu diizinkan — instalasi internal tanpa batas langganan.
		// Migrasi single-number lama: agent default (id 1) adopsi device yang sudah ter-link.
		if a.ID == 1 && a.DeviceJID == "" {
			if jid := services.FirstDeviceJID(); jid != "" {
				a.DeviceJID = jid // verified against the session store before connecting
			}
		}
		if a.DeviceJID != "" {
			go func(ag models.Agent) {
				defer services.RecoverGo("agentReconnect")
				_, err := services.WA(ag.ID).Connect(ag.DeviceJID)
				if err != nil {
					log.Printf("Agent %d gagal connect: %v", ag.ID, err)
					return
				}
			}(a)
		}
	}
}

// ---- Agent CRUD ----

func ListAgents(c *gin.Context) {
	var agents []models.Agent
	query := database.DB.Model(&models.Agent{}).Where("agents.tenant_id = ?", currentTenantID(c))
	if !isTenantAdmin(c) {
		query = query.Joins("JOIN user_agent_assignments uaa ON uaa.agent_id = agents.id").
			Where("uaa.tenant_id = ? AND uaa.user_id = ?", currentTenantID(c), currentUserID(c))
	}
	query.Order("agents.id asc").Find(&agents)
	permissions := workspacePermissions(c)
	for i := range agents {
		agents[i].Permissions = &permissions
		if !isTenantAdmin(c) {
			agents[i].DeviceJID, agents[i].WebhookURL, agents[i].SpreadsheetURL = "", "", ""
			if !permissions.ManageAI {
				agents[i].SystemPrompt = ""
			}
		}
	}
	c.JSON(200, gin.H{"data": agents})
}

// AgentStatuses mengembalikan status koneksi live tiap agent: { "1": "connected", ... }.
// Dipakai dashboard untuk titik indikator hijau/kuning/merah tanpa menimpa form.
func AgentStatuses(c *gin.Context) {
	var agents []models.Agent
	query := database.DB.Model(&models.Agent{}).Where("agents.tenant_id = ?", currentTenantID(c))
	if !isTenantAdmin(c) {
		query = query.Joins("JOIN user_agent_assignments uaa ON uaa.agent_id = agents.id").
			Where("uaa.tenant_id = ? AND uaa.user_id = ?", currentTenantID(c), currentUserID(c))
	}
	query.Order("agents.id asc").Find(&agents)
	out := map[uint]string{}
	for _, a := range agents {
		out[a.ID] = services.WA(a.ID).GetStatus()
	}
	c.JSON(200, gin.H{"data": out})
}

func validateAssistantInstructions(c *gin.Context, prompt string) bool {
	if len([]rune(prompt)) > services.AssistantInstructionsLimit {
		c.JSON(400, gin.H{"error": "Instruksi asisten maksimal 6.000 karakter. Pindahkan harga, kebijakan, dan rincian produk ke Pengetahuan atau Produk."})
		return false
	}
	return true
}

func CreateAgent(c *gin.Context) {
	tid := currentTenantID(c)
	// Tidak ada batas jumlah nomor — internal company.
	var req struct {
		Name         string `json:"name"`
		SystemPrompt string `json:"system_prompt"`
		Tone         string `json:"tone"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Format data tidak valid"})
		return
	}
	if !validateAssistantInstructions(c, req.SystemPrompt) {
		return
	}
	if strings.TrimSpace(req.Name) == "" {
		c.JSON(400, gin.H{"error": "Nama CS wajib diisi"})
		return
	}
	if req.Tone == "" {
		req.Tone = "ramah"
	}
	// Balasan AI sengaja default OFF untuk nomor baru — user wajib setup (knowledge/persona)
	// dulu lalu mengaktifkannya manual. (Tanpa tag default DB, false ikut ter-insert eksplisit.)
	a := models.NewWorkspaceAgent(tid, strings.TrimSpace(req.Name))
	if strings.TrimSpace(req.SystemPrompt) != "" {
		a.SystemPrompt = req.SystemPrompt
	}
	a.Tone = req.Tone
	if err := database.DB.Create(&a).Error; err != nil {
		log.Printf("Gagal membuat agent tenant %d: %v", tid, err)
		c.JSON(500, gin.H{"error": "Gagal membuat agent"})
		return
	}
	c.JSON(201, gin.H{"data": a})
}

var errAssistantSettingsChanged = errors.New("assistant settings changed")

func sameAssistantSettings(a, b models.Agent) bool {
	return a.Name == b.Name && a.Tone == b.Tone && a.SystemPrompt == b.SystemPrompt && a.ResponseLength == b.ResponseLength && a.AIEnabled == b.AIEnabled &&
		a.HandoffTriggers == b.HandoffTriggers && a.HandoffMessage == b.HandoffMessage && a.HandoffAnswerFirst == b.HandoffAnswerFirst && a.HandoffPauseMinutes == b.HandoffPauseMinutes &&
		a.OriginCityID == b.OriginCityID && a.OriginCityName == b.OriginCityName && a.DefaultWeightGram == b.DefaultWeightGram && a.EnabledCouriers == b.EnabledCouriers
}

func UpdateAgent(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var a models.Agent
	if database.DB.First(&a, id).Error != nil {
		c.JSON(404, gin.H{"error": "Agent tidak ditemukan"})
		return
	}
	before := a
	var req struct {
		Name                   string  `json:"name"`
		UseDefaultInstructions bool    `json:"use_default_instructions"`
		ResponseLength         *string `json:"response_length"`
		AgenticEnabled         *bool   `json:"agentic_enabled"`
		SystemPrompt           *string `json:"system_prompt"`
		Tone                   string  `json:"tone"`
		AIEnabled              *bool   `json:"ai_enabled"`
		AutoRead               *bool   `json:"auto_read"`
		AIReplyDelayMin        *int    `json:"ai_reply_delay_min"`
		AIReplyDelayMax        *int    `json:"ai_reply_delay_max"`
		GreetingEnabled        *bool   `json:"greeting_enabled"`
		GreetingMessage        *string `json:"greeting_message"`
		BusinessHoursEnabled   *bool   `json:"business_hours_enabled"`
		BusinessStart          *string `json:"business_start"`
		BusinessEnd            *string `json:"business_end"`
		AwayMessage            *string `json:"away_message"`
		OnboardingStep         *int    `json:"onboarding_step"`
		OnboardingCompleted    *bool   `json:"onboarding_completed"`
		HandoffTriggers        *string `json:"handoff_triggers"`
		HandoffMessage         *string `json:"handoff_message"`
		HandoffAnswerFirst     *bool   `json:"handoff_answer_first"`
		HandoffPauseMinutes    *int    `json:"handoff_pause_minutes"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Format data tidak valid"})
		return
	}
	// Progress updates must not overwrite concurrent edits to other settings.
	fields := []string{"AgenticEnabled"}
	if req.ResponseLength != nil {
		switch *req.ResponseLength {
		case "short", "balanced", "detailed":
			a.ResponseLength = *req.ResponseLength
			fields = append(fields, "ResponseLength")
		default:
			c.JSON(400, gin.H{"error": "Panjang jawaban tidak valid"})
			return
		}
	}
	// Legacy clients may still send this flag. Agentic is always enabled.
	a.AgenticEnabled = true
	if req.Name != "" {
		a.Name = strings.TrimSpace(req.Name)
		fields = append(fields, "Name")
		if a.Name == "" {
			c.JSON(400, gin.H{"error": "Isi nama asisten."})
			return
		}
	}
	useDefault := req.UseDefaultInstructions && req.SystemPrompt == nil && strings.TrimSpace(a.SystemPrompt) == "" && !a.AIEnabled
	if useDefault {
		a.SystemPrompt = services.DefaultAssistantInstructions
		fields = append(fields, "SystemPrompt")
	}
	if req.SystemPrompt != nil {
		if !validateAssistantInstructions(c, *req.SystemPrompt) {
			return
		}
		a.SystemPrompt = *req.SystemPrompt
		fields = append(fields, "SystemPrompt")
	}
	if req.Tone != "" {
		a.Tone = req.Tone
		fields = append(fields, "Tone")
	}
	if req.AIEnabled != nil {
		a.AIEnabled = *req.AIEnabled
		fields = append(fields, "AIEnabled")
	}
	if req.AutoRead != nil {
		a.AutoRead = *req.AutoRead
		fields = append(fields, "AutoRead")
	}
	if req.AIReplyDelayMin != nil || req.AIReplyDelayMax != nil {
		minDelay, maxDelay := a.AIReplyDelayMin, a.AIReplyDelayMax
		if req.AIReplyDelayMin != nil {
			minDelay = *req.AIReplyDelayMin
			fields = append(fields, "AIReplyDelayMin")
		}
		if req.AIReplyDelayMax != nil {
			maxDelay = *req.AIReplyDelayMax
			fields = append(fields, "AIReplyDelayMax")
		}
		if minDelay < 0 || minDelay > 30 || maxDelay < minDelay || maxDelay > 30 {
			c.JSON(400, gin.H{"error": "Jeda balasan AI harus antara 0-30 detik dan jeda maksimal tidak boleh lebih kecil"})
			return
		}
		a.AIReplyDelayMin, a.AIReplyDelayMax = minDelay, maxDelay
	}
	if req.GreetingEnabled != nil {
		a.GreetingEnabled = *req.GreetingEnabled
		fields = append(fields, "GreetingEnabled")
	}
	if req.GreetingMessage != nil {
		a.GreetingMessage = *req.GreetingMessage
		fields = append(fields, "GreetingMessage")
	}
	if req.BusinessHoursEnabled != nil {
		a.BusinessHoursEnabled = *req.BusinessHoursEnabled
		fields = append(fields, "BusinessHoursEnabled")
	}
	if req.BusinessStart != nil {
		a.BusinessStart = *req.BusinessStart
		fields = append(fields, "BusinessStart")
	}
	if req.BusinessEnd != nil {
		a.BusinessEnd = *req.BusinessEnd
		fields = append(fields, "BusinessEnd")
	}
	if req.AwayMessage != nil {
		a.AwayMessage = *req.AwayMessage
		fields = append(fields, "AwayMessage")
	}
	if req.OnboardingStep != nil {
		if *req.OnboardingStep < 0 || *req.OnboardingStep > 5 {
			c.JSON(400, gin.H{"error": "Langkah penuntun tidak valid"})
			return
		}
		a.OnboardingStep = *req.OnboardingStep
		fields = append(fields, "OnboardingStep")
	}
	if req.OnboardingCompleted != nil {
		a.OnboardingCompleted = *req.OnboardingCompleted
		fields = append(fields, "OnboardingCompleted")
	}
	if req.HandoffTriggers != nil {
		if len([]rune(*req.HandoffTriggers)) > 2000 {
			c.JSON(400, gin.H{"error": "Daftar kata pengalihan maksimal 2.000 karakter"})
			return
		}
		a.HandoffTriggers = strings.TrimSpace(*req.HandoffTriggers)
		fields = append(fields, "HandoffTriggers")
	}
	if req.HandoffMessage != nil {
		if len([]rune(*req.HandoffMessage)) > 500 {
			c.JSON(400, gin.H{"error": "Pesan pengalihan maksimal 500 karakter"})
			return
		}
		a.HandoffMessage = strings.TrimSpace(*req.HandoffMessage)
		fields = append(fields, "HandoffMessage")
	}
	if req.HandoffAnswerFirst != nil {
		a.HandoffAnswerFirst = *req.HandoffAnswerFirst
		fields = append(fields, "HandoffAnswerFirst")
	}
	if req.HandoffPauseMinutes != nil {
		if *req.HandoffPauseMinutes < 0 || *req.HandoffPauseMinutes > 10080 {
			c.JSON(400, gin.H{"error": "Jeda pengalihan harus 0 (manual) atau 1 menit sampai 7 hari"})
			return
		}
		a.HandoffPauseMinutes = *req.HandoffPauseMinutes
		fields = append(fields, "HandoffPauseMinutes")
	}
	if req.AIEnabled != nil && *req.AIEnabled {
		ready, err := services.CheckAIReadiness(c.Request.Context(), a)
		if err != nil {
			c.JSON(503, gin.H{"error": "Kesiapan AI belum bisa diperiksa. Coba lagi."})
			return
		}
		if strings.TrimSpace(a.Number) == "" {
			ready.Ready = false
			ready.Checks = append(ready.Checks, services.AIReadinessCheck{Code: "connection", Label: "WhatsApp tersambung", Required: true, Detail: "Hubungkan WhatsApp."})
			c.JSON(409, gin.H{"error": "Hubungkan nomor WhatsApp sebelum mengaktifkan AI.", "readiness": ready})
			return
		}
		if !ready.Ready {
			c.JSON(409, gin.H{"error": "Selesaikan persiapan dan uji jawaban serta pengalihan di Simulasi sebelum mengaktifkan AI.", "readiness": ready})
			return
		}
	}
	if err := database.DB.Transaction(func(tx *gorm.DB) error {
		// Serialize changes with pairing. A pending activation or setup progress
		// request must not overwrite a later profile, account change or AI pause.
		var current models.Agent
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&current, id).Error; err != nil {
			return err
		}
		if current.AIAccountRevision != before.AIAccountRevision {
			return services.ErrWAAccountChanged
		}
		if req.AIEnabled != nil && *req.AIEnabled && (current.Number != before.Number || !sameAssistantSettings(current, before)) {
			return errAssistantSettingsChanged
		}
		if useDefault && (current.AIEnabled || strings.TrimSpace(current.SystemPrompt) != "") {
			return errAssistantSettingsChanged
		}
		if err := tx.Model(&a).Select(fields).Updates(&a).Error; err != nil {
			return err
		}
		if req.AIEnabled != nil && !a.AIEnabled {
			if err := cancelPendingAIReplies(tx, a.ID, ""); err != nil {
				return err
			}
			if err := cancelAIProductDrafts(tx, a.ID); err != nil {
				return err
			}
			return cancelAIFormSessions(tx, a.ID, 0)
		}
		return nil
	}); err != nil {
		if errors.Is(err, services.ErrWAAccountChanged) || errors.Is(err, errAssistantSettingsChanged) {
			c.JSON(409, gin.H{"error": "Nomor atau pengaturan berubah. Muat ulang lalu periksa kembali."})
			return
		}
		log.Printf("Gagal menyimpan agent %d: %v", a.ID, err)
		c.JSON(500, gin.H{"error": "Gagal menyimpan data"})
		return
	}
	// Saat AI global dimatikan, jeda per kontak sudah tidak memiliki arti dan
	// tidak boleh tetap tampil sebagai badge "AI off" di Inbox.
	if req.AIEnabled != nil && !a.AIEnabled {
		if err := database.DB.Model(&models.Contact{}).
			Where("agent_id = ? AND manual_pause_until IS NOT NULL", a.ID).
			Update("manual_pause_until", nil).Error; err != nil {
			log.Printf("Gagal membersihkan jeda AI agent %d: %v", a.ID, err)
		}
	}
	logCSActivity(c, a.ID, "", "assistant_settings", "Memperbarui pengaturan asisten")
	c.JSON(200, gin.H{"data": a})
}

// maybeSummarize memperbarui memori kumulatif per kontak secara bertahap. Chat lama
// diringkas, sedangkan chat terbaru tetap dikirim utuh ke model saat menjawab.
// Dijalankan di background goroutine supaya tidak blocking reply ke user.
func maybeSummarize(agent models.Agent, senderNum string) {
	lockValue, _ := summaryMu.LoadOrStore(debounceKey(agent.ID, types.NewJID(senderNum, types.DefaultUserServer)), &sync.Mutex{})
	lock := lockValue.(*sync.Mutex)
	if !lock.TryLock() {
		return
	}
	defer lock.Unlock()
	mem := models.ConversationMemory{AgentID: agent.ID, Sender: senderNum}
	if err := database.DB.Where("agent_id = ? AND sender = ?", agent.ID, senderNum).FirstOrCreate(&mem).Error; err != nil {
		return
	}
	revision := mem.HistoryRevision
	if mem.SummaryRevision != revision || (mem.SummaryCursorAt == nil && (mem.LastChatID > 0 || mem.Summary != "")) {
		mem.Summary, mem.LastChatID, mem.SummaryCursorAt, mem.SummaryComplete = "", 0, nil, false
	}
	var snapshot models.ChatHistory
	if database.DB.Select("id").Where("agent_id = ? AND sender = ?", agent.ID, senderNum).Order("id DESC").First(&snapshot).Error != nil {
		return
	}
	// Persist a chronological cursor. Bound each background run to three model calls;
	// subsequent turns resume the checkpoint, including after a process restart.
	for batch := 0; batch < 3; batch++ {
		query := database.DB.Select(services.ChatContextColumns).Where("agent_id = ? AND sender = ? AND id <= ? AND revoked = ?", agent.ID, senderNum, snapshot.ID, false)
		if mem.SummaryCursorAt != nil {
			query = query.Where("created_at > ? OR (created_at = ? AND id > ?)", *mem.SummaryCursorAt, *mem.SummaryCursorAt, mem.LastChatID)
		}
		var msgs []models.ChatHistory
		if err := query.Order("created_at ASC, id ASC").Limit(40).Find(&msgs).Error; err != nil {
			return
		}
		complete := len(msgs) < 40
		if len(msgs) > 0 {
			// Bound input even for exceptionally long individual messages.
			for i := range msgs {
				msgs[i] = services.DeliveredChatContext(msgs[i])
				msgs[i].Message = truncateRunes(msgs[i].Message, 1800)
				msgs[i].Reply = truncateRunes(msgs[i].Reply, 1800)
			}
			summary, err := services.UpdateConversationMemory(agent.ID, mem.Summary, msgs)
			if err != nil || strings.TrimSpace(summary) == "" {
				return
			}
			mem.Summary = truncateRunes(summary, 2400)
			last := msgs[len(msgs)-1]
			mem.LastChatID = last.ID
			mem.SummaryCursorAt = &last.CreatedAt
		}
		now := time.Now()
		// A backfill/revoke arriving during the model call invalidates this write.
		result := database.DB.Model(&models.ConversationMemory{}).Where("id = ? AND history_revision = ?", mem.ID, revision).Updates(map[string]any{
			"summary": mem.Summary, "last_chat_id": mem.LastChatID, "summary_cursor_at": mem.SummaryCursorAt,
			"summary_revision": revision, "summary_complete": complete, "last_summary_at": now,
		})
		if result.Error != nil || result.RowsAffected == 0 || complete {
			return
		}
	}
}

// truncateRunes memotong string ke maksimal n rune (aman untuk UTF-8/emoji,
// tidak membelah karakter multibyte seperti slice byte biasa).
func truncateRunes(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n])
}

func DeleteAgent(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	// Bebaskan sesi WA dari memori (client, goroutine, file sesi) agar tidak bocor.
	services.RemoveWA(id)
	mediaSamples.Delete(id)
	clearAccountCaches(id)
	// Active and archived histories must be removed together.
	for _, model := range append(accountInboxModels(),
		&models.InboxArchiveBatch{}, &models.OutboundJob{}, &models.WebhookDelivery{}, &models.GatewayDelivery{},
		&models.OTPCode{}, &models.WADeviceHealth{}, &models.Knowledge{}, &models.Contact{}, &models.AutoReply{},
		&models.CrawlJob{}, &models.CrawlPage{},
	) {
		database.DB.Where("agent_id = ?", id).Delete(model)
	}
	// Hapus juga relasi CS→agent. Tanpa ini, nomor yang dihapus meninggalkan
	// assignment yatim yang muncul di form CS sebagai "Nomor X" tanpa checkbox
	// dan memblokir penyimpanan ("terdapat nomor WhatsApp yang tidak valid").
	database.DB.Where("agent_id = ?", id).Delete(&models.UserAgentAssignment{})
	database.DB.Where("tenant_id = ?", currentTenantID(c)).Delete(&models.Agent{}, id)
	c.JSON(200, gin.H{"message": "Deleted"})
}
