// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"fmt"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func callRule(db *gorm.DB, id uint, account string) (models.InboxCallRule, error) {
	var rule models.InboxCallRule
	err := db.Where("agent_id=? AND account=?", id, account).Limit(1).Find(&rule).Error
	return rule, err
}
func InboxCallSettings(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	account := activeOrStoredAccount(id)
	if account == "" {
		c.JSON(409, gin.H{"error": "Hubungkan nomor WhatsApp terlebih dahulu."})
		return
	}
	if c.Request.Method == http.MethodPut {
		var r models.InboxCallRule
		if c.ShouldBindJSON(&r) != nil {
			c.JSON(400, gin.H{"error": "Periksa pengaturan panggilan."})
			return
		}
		r.AIMissed = r.ReplyMissed && r.AIMissed
		r.AgentID = id
		r.Account = account
		r.ReplyRejected = r.Reject && r.ReplyRejected
		r.MissedText = strings.TrimSpace(r.MissedText)
		r.RejectedText = strings.TrimSpace(r.RejectedText)
		if r.ReplyMissed && r.MissedText == "" || r.ReplyRejected && r.RejectedText == "" || utf8.RuneCountInString(r.MissedText) > 600 || utf8.RuneCountInString(r.RejectedText) > 600 {
			c.JSON(400, gin.H{"error": "Isi balasan hingga 600 karakter."})
			return
		}
		err := database.DB.Transaction(func(tx *gorm.DB) error {
			if err := tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "agent_id"}}, UpdateAll: true}).Create(&r).Error; err != nil {
				return err
			}
			return tx.Model(&models.InboxJob{}).Where("agent_id=? AND kind<>'manual' AND status='scheduled'", id).Updates(map[string]any{"status": "cancelled", "reason": "Pengaturan panggilan berubah."}).Error
		})
		if err != nil {
			c.JSON(500, gin.H{"error": "Pengaturan belum tersimpan."})
			return
		}
	}
	r, err := callRule(database.DB, id, account)
	if err != nil {
		c.JSON(500, gin.H{"error": "Pengaturan belum tersedia."})
		return
	}
	c.JSON(200, gin.H{"data": r})
}

func callReply(r models.InboxCallRule, kind string) string {
	if kind == "missed" && r.ReplyMissed {
		return r.MissedText
	}
	if kind == "rejected" && r.Reject && r.ReplyRejected {
		return r.RejectedText
	}
	return ""
}

func callReplyAllowed(db *gorm.DB, j models.InboxJob) bool {
	if j.CallAt == nil || j.Body == "" || activeConversation(j.AgentID, j.Sender) || !automaticReplyStillAllowed(j.AgentID, j.Sender) {
		return false
	}
	r, err := callRule(db, j.AgentID, j.Account)
	if err != nil || r.UpdatedAt.After(*j.CallAt) || callReply(r, j.Kind) != j.Body {
		return false
	}
	var n int64
	if db.Model(&models.ChatHistory{}).Where("agent_id=? AND sender=? AND created_at>=? AND COALESCE(media_type,'') NOT IN ('call','system')", j.AgentID, j.Sender, *j.CallAt).Count(&n).Error != nil || n != 0 {
		return false
	}
	// A concurrent call can't cause a second notification within 24 hours.
	return db.Model(&models.InboxJob{}).Where("agent_id=? AND sender=? AND id<? AND kind<>'manual' AND status IN ('scheduled','sending','sent','uncertain') AND created_at>?", j.AgentID, j.Sender, j.ID, time.Now().Add(-24*time.Hour)).Count(&n).Error == nil && n == 0
}

func OnInboxCall(id uint, call services.InboxCall) {
	if time.Since(call.At) > 2*time.Minute || time.Until(call.At) > 5*time.Second || call.Key == "" {
		return
	}
	if call.Kind == "offer" && call.CallID != "" {
		dispatchCallOfferWebhook(id, call)
	}
	if !services.AutomaticRecipientAllowed(call.Sender) {
		return
	}
	device := services.WA(id)
	account := device.Account()
	if account == "" || account == call.Sender || services.IsWhatsAppServiceSender(call.Sender) {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	db := database.DB.WithContext(ctx)
	r, err := callRule(db, id, account)
	if err != nil || r.UpdatedAt.After(call.At) || r.ID == 0 {
		return
	}
	kind := call.Kind
	if kind == "offer" && (!r.Reject || call.Reject == nil) || kind == "missed" && !r.ReplyMissed {
		return
	}
	if services.FollowUpRecipientAllowed(ctx, id, call.Sender) != nil {
		return
	}
	if b, e := device.InboxBlockStatus(ctx, call.Sender); b || e != nil {
		return
	}
	if kind == "offer" {
		latest, err := callRule(db, id, account)
		if err != nil || !latest.Reject || latest.UpdatedAt.After(call.At) || call.Reject(ctx) != nil {
			return
		}
		kind = "rejected"
	}
	body := callReply(r, kind)
	if body == "" || !automaticReplyStillAllowed(id, call.Sender) {
		return
	}
	j := models.InboxJob{AgentID: id, Account: account, Sender: call.Sender, Body: body, Kind: kind, Status: "scheduled", CallAt: &call.At, DueAt: time.Now().Add(5 * time.Second), Token: services.FollowUpKey("call", fmt.Sprint(id), account, call.Key)}
	logIfErr(db.Clauses(clause.OnConflict{DoNothing: true}).Create(&j).Error, "jadwal balasan panggilan")
}
