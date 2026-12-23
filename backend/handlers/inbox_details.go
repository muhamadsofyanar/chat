// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func InboxCustomer(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	sender := c.Query("sender")
	if _, ok := directInboxPeer(c, id, sender); !ok {
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
	defer cancel()
	if c.Query("business") == "1" {
		profile, err := services.WA(id).InboxBusiness(ctx, sender)
		if err != nil {
			c.JSON(502, gin.H{"error": "Profil bisnis belum tersedia."})
			return
		}
		c.JSON(200, gin.H{"data": profile})
		return
	}
	identity, err := services.WA(id).InboxIdentity(ctx, sender)
	if err != nil {
		c.JSON(503, gin.H{"error": "Info kontak belum tersedia."})
		return
	}
	c.Header("Cache-Control", "private, no-store")
	c.JSON(200, gin.H{"data": identity})
}

func ChatExpiry(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var row models.InboxReadState
	if err := database.DB.Select("expiry_changed_at", "expiry_seconds").Where("agent_id=? AND sender=?", id, c.Query("sender")).Limit(1).Find(&row).Error; err != nil {
		c.JSON(500, gin.H{"error": "Durasi belum diketahui."})
		return
	}
	data := gin.H{}
	if row.ExpiryChangedAt > 0 {
		data["days"] = row.ExpirySeconds / 86400
	}
	c.JSON(200, gin.H{"data": data})
}

func SetChatExpiry(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Sender string `json:"sender"`
		Days   *int   `json:"days"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Days == nil || (*req.Days != 0 && *req.Days != 1 && *req.Days != 7 && *req.Days != 90) {
		c.JSON(400, gin.H{"error": "Pilih durasi yang tersedia."})
		return
	}
	if !services.IsGroupJID(req.Sender) {
		if _, ok := directInboxPeer(c, id, req.Sender); !ok {
			return
		}
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 12*time.Second)
	defer cancel()
	if err := services.WA(id).SetInboxExpiry(ctx, req.Sender, *req.Days); err != nil {
		c.JSON(502, gin.H{"error": "Durasi belum dapat dikonfirmasi. Periksa WhatsApp sebelum mencoba lagi."})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

const hiddenForMe = "deleted_for_me"

// Keep the bare WA key to prevent a later history sync from reimporting content.
// A linked-device event and the HTTP acknowledgement can arrive in either order.
func forgetMessage(id uint, sender, messageID string, fromMe bool) error {
	if sender == "" || messageID == "" || id == 0 {
		return errors.New("identitas pesan tidak lengkap")
	}
	var media string
	changed := false
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		var row models.ChatHistory
		err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("agent_id=? AND sender=? AND wa_msg_id=?", id, sender, messageID).First(&row).Error
		if err != nil {
			return err
		}
		if row.MediaType == hiddenForMe {
			return nil
		}
		if row.WAMsgID != messageID || row.Sender != sender || services.IsOutgoingHistoryMessage(row) != fromMe || row.Message != "" && row.Reply != "" {
			return errors.New("pesan tidak cocok")
		}
		media = row.MediaPath
		marker := models.ChatHistory{ID: row.ID, AgentID: id, Sender: sender, WAMsgID: messageID, CreatedAt: row.CreatedAt, Revoked: true, MediaType: hiddenForMe, FromHuman: fromMe}
		if err := tx.Model(&row).Select("*").Updates(&marker).Error; err != nil {
			return err
		}
		if err := tx.Where("agent_id=? AND sender=? AND wa_msg_id=?", id, sender, messageID).Delete(&models.MessageReaction{}).Error; err != nil {
			return err
		}
		if err := tx.Where("agent_id=? AND chat_id=?", id, row.ID).Delete(&models.AdReferral{}).Error; err != nil {
			return err
		}
		if err := tx.Model(&models.PinnedMessage{}).Where("agent_id=? AND sender=? AND message_id=?", id, sender, messageID).Updates(map[string]any{"pinned": false, "changed_at_ms": time.Now().UnixMilli()}).Error; err != nil {
			return err
		}
		if err := tx.Model(&models.ChatHistory{}).Where("agent_id=? AND sender=? AND reply_to=?", id, sender, messageID).Update("reply_text", "Pesan dihapus").Error; err != nil {
			return err
		}
		// Recompute the local preview clock only if this message was the latest.
		// Never move a newer synchronized thread backwards.
		var latest models.ChatHistory
		if err := tx.Select("created_at").Where("agent_id=? AND sender=? AND COALESCE(media_type,'')<>?", id, sender, hiddenForMe).Order("created_at DESC,id DESC").Limit(1).Find(&latest).Error; err != nil {
			return err
		}
		var at *time.Time
		if !latest.CreatedAt.IsZero() {
			at = &latest.CreatedAt
		}
		if err := tx.Model(&models.InboxReadState{}).Where("agent_id=? AND sender=? AND last_msg_at<=?", id, sender, row.CreatedAt).Update("last_msg_at", at).Error; err != nil {
			return err
		}
		changed = true
		return services.InvalidateConversationMemory(tx, id, sender)
	})
	if err != nil || !changed {
		return err
	}
	if media != "" && filepath.Dir(filepath.Clean(media)) == filepath.Join("data", "media", fmt.Sprintf("agent-%d", id)) {
		var other int64
		if database.DB.Model(&models.ChatHistory{}).Where("media_path=?", media).Count(&other).Error == nil && other == 0 &&
			database.DB.Model(&models.InboxJob{}).Where("agent_id=? AND media_path=? AND status IN ?", id, media, []string{"scheduled", "paused", "sending"}).Count(&other).Error == nil && other == 0 {
			_ = os.Remove(media)
		}
	}
	inboxEvents.publish(id, sender, "delete", messageID)
	return nil
}
func OnDeleteForMe(id uint, sender, messageID string, fromMe bool) {
	if err := forgetMessage(id, sender, messageID, fromMe); err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		logIfErr(err, "hapus untuk saya")
	}
}
func DeleteInboxMessageForMe(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Sender    string `json:"sender"`
		MessageID string `json:"message_id"`
	}
	if c.ShouldBindJSON(&req) != nil || strings.TrimSpace(req.MessageID) == "" || req.Sender == "" || services.IsWhatsAppServiceSender(req.Sender) {
		c.JSON(400, gin.H{"error": "Pilih pesan terlebih dahulu."})
		return
	}
	row, ok := inboxActionMessage(c, id, req.Sender, req.MessageID)
	if !ok {
		return
	}
	if row.Revoked || !inboxMessageSent(row) || row.Message != "" && row.Reply != "" {
		c.JSON(409, gin.H{"error": "Pesan ini tidak bisa dihapus."})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 12*time.Second)
	defer cancel()
	if err := services.WA(id).DeleteForMe(ctx, row); err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp belum mengonfirmasi penghapusan."})
		return
	}
	if err := forgetMessage(id, row.Sender, row.WAMsgID, services.IsOutgoingHistoryMessage(row)); err != nil {
		c.JSON(500, gin.H{"error": "WhatsApp menerima penghapusan, tetapi Inbox belum diperbarui."})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}
