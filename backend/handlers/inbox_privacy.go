// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// A profile or an automatic CRM row does not establish that the operator
// knows this sender. Only consider direct chats in the active Inbox.
func directInboxPeer(c *gin.Context, id uint, sender string) (models.ChatHistory, bool) {
	var first models.ChatHistory
	if ok, _ := services.ValidatePhoneForWA(sender); !ok || services.IsWhatsAppServiceSender(sender) || sender == activeOrStoredAccount(id) {
		c.JSON(400, gin.H{"error": "Pilih chat pribadi dengan nomor lain."})
		return first, false
	}
	err := database.DB.WithContext(c.Request.Context()).Select("id", "sender", "message", "reply", "from_human", "media_type", "revoked").
		Where("agent_id = ? AND sender = ? AND COALESCE(media_type,'') NOT IN ('system','call','deleted_for_me')", id, sender).
		Order("created_at ASC, id ASC").First(&first).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		c.JSON(404, gin.H{"error": "Percakapan belum tersedia."})
		return first, false
	}
	if err != nil {
		c.JSON(500, gin.H{"error": "Percakapan belum dapat diperiksa."})
		return first, false
	}
	return first, true
}

func shouldAskAboutSender(first models.ChatHistory, known, saved, blocked bool) bool {
	return known && !saved && !blocked && !first.Revoked && !first.FromHuman && !services.IsOutgoingHistoryMessage(first)
}

func InboxPeer(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	sender := c.Query("sender")
	first, ok := directInboxPeer(c, id, sender)
	if !ok {
		return
	}
	ctx := c.Request.Context()
	db := database.DB.WithContext(ctx)
	var ct models.Contact
	var state models.InboxReadState
	if db.Select("id", "name").Where("agent_id = ? AND number = ?", id, sender).Limit(1).Find(&ct).Error != nil ||
		db.Select("inbox_contact_id").Where("agent_id = ? AND sender = ?", id, sender).Limit(1).Find(&state).Error != nil {
		c.JSON(500, gin.H{"error": "Kontak belum dapat diperiksa."})
		return
	}
	device := services.WA(id)
	names, nameErr := device.CachedContactNames(ctx)
	local := ct.ID != 0 && state.InboxContactID == ct.ID && strings.TrimSpace(ct.Name) != ""
	saved := names[sender] != "" || local
	blocked, blockErr := device.InboxBlockStatus(ctx, sender)
	known := names != nil && nameErr == nil && blockErr == nil
	c.Header("Cache-Control", "private, no-store")
	c.JSON(200, gin.H{"data": gin.H{"sender": sender, "saved": saved, "crm_name": ct.Name, "blocked": blocked,
		"block_known": blockErr == nil, "ask": shouldAskAboutSender(first, known, saved, blocked)}})
}

var errContactChanged = errors.New("contact changed")

func SaveInboxContact(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Sender   string `json:"sender"`
		Name     string `json:"name"`
		Previous string `json:"previous"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Isi nama kontak."})
		return
	}
	name := strings.TrimSpace(req.Name)
	if name == "" || utf8.RuneCountInString(name) > 100 || strings.IndexFunc(name, func(r rune) bool { return unicode.IsControl(r) || unicode.Is(unicode.Bidi_Control, r) }) >= 0 {
		c.JSON(400, gin.H{"error": "Isi nama kontak hingga 100 karakter."})
		return
	}
	if _, ok := directInboxPeer(c, id, req.Sender); !ok {
		return
	}
	err := database.DB.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		// The CRM may already contain notes, tags, an order or a manual lead
		// stage. Only replace a name that the operator actually reviewed.
		var ct models.Contact
		err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("agent_id = ? AND number = ?", id, req.Sender).First(&ct).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			if req.Previous != "" {
				return errContactChanged
			}
			ct = models.Contact{AgentID: id, Number: req.Sender, Name: name, LeadStage: leadStageNew, LeadStageSource: "system"}
			if err := tx.Create(&ct).Error; err != nil {
				return err
			}
		} else if err != nil {
			return err
		} else if ct.Name != name {
			if ct.Name != req.Previous {
				return errContactChanged
			}
			if err := tx.Model(&ct).Update("name", name).Error; err != nil {
				return err
			}
		}
		state := models.InboxReadState{AgentID: id, Sender: req.Sender, InboxContactID: ct.ID}
		return tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "agent_id"}, {Name: "sender"}},
			DoUpdates: clause.AssignmentColumns([]string{"inbox_contact_id"}),
		}).Create(&state).Error
	})
	if errors.Is(err, errContactChanged) {
		c.JSON(409, gin.H{"error": "Nama kontak baru saja berubah. Buka kembali formulir."})
		return
	}
	if err != nil {
		c.JSON(500, gin.H{"error": "Kontak belum tersimpan."})
		return
	}
	publishInboxEvent(id, req.Sender, "inbox_contact")
	c.JSON(200, gin.H{"data": gin.H{"sender": req.Sender, "name": name}})
}

func OnWAInboxBlocklist(id uint) { publishInboxEvent(id, "", "blocklist") }

// Names saved explicitly in ChatLoop are a fallback for numbers not in the
// phone address book. Do not publish unverified automatic profile names.
func addBlockedContactNames(db *gorm.DB, id uint, entries []services.BlockedContact) {
	missing := make(map[string]int)
	numbers := make([]string, 0)
	for i, entry := range entries {
		if entry.Name == "" && entry.Number != "" {
			missing[entry.Number] = i
			numbers = append(numbers, entry.Number)
		}
	}
	if len(numbers) == 0 {
		return
	}
	var aliases []struct{ Number, Name string }
	err := db.Table("contacts AS c").Select("c.number, c.name").
		Joins("JOIN inbox_read_states s ON s.agent_id = c.agent_id AND s.sender = c.number AND s.inbox_contact_id = c.id").
		Where("c.agent_id = ? AND c.number IN ?", id, numbers).Scan(&aliases).Error
	if err != nil {
		return
	}
	for _, alias := range aliases {
		if i, ok := missing[alias.Number]; ok {
			entries[i].Name = alias.Name
		}
	}
}

func InboxBlockedContacts(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	entries, err := services.WA(id).InboxBlocklist(c.Request.Context())
	if err != nil {
		c.JSON(502, gin.H{"error": "Daftar blokir belum bisa dimuat. Periksa koneksi WhatsApp."})
		return
	}
	addBlockedContactNames(database.DB.WithContext(c.Request.Context()), id, entries)
	c.Header("Cache-Control", "private, no-store")
	c.JSON(200, gin.H{"data": entries})
}

func SetInboxBlocked(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Sender  string `json:"sender"`
		Key     string `json:"key"`
		Blocked *bool  `json:"blocked"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Blocked == nil || (req.Sender == "") == (req.Key == "") || (req.Key != "" && (*req.Blocked || len(req.Key) != 32)) {
		c.JSON(400, gin.H{"error": "Pilih nomor yang akan diubah."})
		return
	}
	if req.Sender != "" {
		if _, ok := directInboxPeer(c, id, req.Sender); !ok {
			return
		}
	}
	err := services.WA(id).SetInboxBlocked(c.Request.Context(), req.Sender, req.Key, *req.Blocked)
	if errors.Is(err, services.ErrBlockMissing) {
		c.JSON(409, gin.H{"error": "Daftar blokir berubah. Periksa kembali."})
		return
	}
	if err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp belum mengonfirmasi perubahan. Periksa kembali daftar blokir."})
		return
	}
	OnWAInboxBlocklist(id)
	c.JSON(200, gin.H{"ok": true, "blocked": *req.Blocked})
}

func OnWAInboxAudioPlayed(id uint, sender string, ids []string, at time.Time) {
	if sender == "" || len(ids) == 0 || id == 0 {
		return
	}
	if at.IsZero() {
		at = time.Now()
	}
	result := database.DB.Model(&models.ChatHistory{}).
		Where("agent_id = ? AND sender = ? AND wa_msg_id IN ? AND wa_msg_id <> '' AND media_type = 'audio'", id, sender, ids).
		Where("audio_played_at IS NULL AND COALESCE(revoked,false) = false AND COALESCE(from_human,false) = false AND (TRIM(COALESCE(message,'')) <> '' OR TRIM(COALESCE(reply,'')) = '')").
		UpdateColumn("audio_played_at", at)
	if result.Error == nil && result.RowsAffected > 0 {
		publishInboxEvent(id, sender, "played")
	}
}

type audioPlayer interface {
	MarkInboxAudioPlayed(context.Context, models.ChatHistory, time.Time) error
}

func MarkInboxAudioPlayed(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	markInboxAudioPlayed(c, id, services.WA(id))
}

func markInboxAudioPlayed(c *gin.Context, id uint, device audioPlayer) {
	var req struct {
		Sender string `json:"sender"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Sender == "" || services.NormalizeInboxSender(req.Sender) != req.Sender {
		c.JSON(400, gin.H{"error": "Chat tidak valid."})
		return
	}
	unlock := lockCanonicalWAMessage(id, c.Param("cid"))
	defer unlock()
	row, ok := inboxActionMessage(c, id, req.Sender, c.Param("cid"))
	if !ok {
		return
	}
	if _, err := services.InboxAudioSender(row); err != nil || row.Sender == activeOrStoredAccount(id) {
		c.JSON(409, gin.H{"error": "Status hanya tersedia untuk audio masuk dengan pengirim yang diketahui."})
		return
	}
	if row.AudioPlayedAt != nil {
		c.JSON(200, gin.H{"ok": true, "played_at": row.AudioPlayedAt})
		return
	}
	now := time.Now().UTC().Truncate(time.Millisecond)
	if err := device.MarkInboxAudioPlayed(c.Request.Context(), row, now); err != nil {
		c.JSON(502, gin.H{"error": "Status putar belum tersinkron ke WhatsApp."})
		return
	}
	result := database.DB.Model(&models.ChatHistory{}).Where("id = ? AND agent_id = ? AND sender = ? AND audio_played_at IS NULL AND COALESCE(revoked,false)=false", row.ID, id, row.Sender).UpdateColumn("audio_played_at", now)
	if result.Error != nil {
		c.JSON(500, gin.H{"error": "Status putar terkirim tetapi belum tersimpan."})
		return
	}
	if result.RowsAffected > 0 {
		publishInboxEvent(id, row.Sender, "played")
	}
	c.JSON(200, gin.H{"ok": true, "played_at": now})
}
