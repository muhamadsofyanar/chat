// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"sort"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// Group activities are system rows only. They never start a workflow, increment
// a customer's unread count or expose an invitation URL.
func OnWAGroupUpdate(id uint, e services.GroupUpdate) {
	if id == 0 || !services.IsGroupJID(e.Group) {
		return
	}
	at := messageTime(e.At)
	if e.Photo {
		profilePictureCache.Delete(fmt.Sprintf("%d:%s", id, e.Group))
	}
	invalidateGroupModCache(id, e.Group)
	if e.Joined || e.Left {
		key := models.InboxReadState{AgentID: id, Sender: e.Group}
		err := database.DB.Where("agent_id=? AND sender=?", id, e.Group).FirstOrCreate(&key).Error
		if err == nil {
			err = database.DB.Model(&models.InboxReadState{}).Where("id=? AND COALESCE(membership_at,0)<=?", key.ID, at.UnixMilli()).Updates(map[string]any{"membership_at": at.UnixMilli(), "group_left": e.Left}).Error
		}
		logIfErr(err, "sinkronisasi keanggotaan grup")
	}
	if e.Text != "" {
		eventID := fmt.Sprintf("%x", sha256.Sum256([]byte(fmt.Sprintf("group/%s/%d/%s", e.Group, at.Unix(), e.Text))))
		unlock := lockCanonicalWAMessage(id, eventID)
		defer unlock()
		row := models.ChatHistory{AgentID: id, Sender: e.Group, Message: e.Text, MediaType: "system", WAMsgID: eventID, CreatedAt: at}
		logIfErr(database.DB.Where("agent_id=? AND sender=? AND wa_msg_id=?", id, e.Group, eventID).FirstOrCreate(&row).Error, "aktivitas grup")
	}
	kind := "group_update"
	if e.Photo {
		kind = "group_photo"
	}
	publishInboxEvent(id, e.Group, kind)
	if len(e.ParticipantChanges) > 0 {
		dispatchGroupParticipantsWebhook(id, e)
	}
}

type receiptTimes struct {
	Name      string `json:"name,omitempty"`
	Delivered int64  `json:"delivered,omitempty"`
	Read      int64  `json:"read,omitempty"`
	Played    int64  `json:"played,omitempty"`
}

func (r *receiptTimes) merge(status string, unix int64) bool {
	var field *int64
	switch status {
	case "delivered":
		field = &r.Delivered
	case "read":
		field = &r.Read
	case "played":
		field = &r.Played
	default:
		return false
	}
	if unix <= 0 || (*field != 0 && *field <= unix) {
		return false
	}
	*field = unix
	return true
}

// Keep only the first confirmed timestamp of each type, independent of
// ordering and retries from linked devices. Never infer a time from a tick.
func saveReceiptTimes(id uint, m services.ReceiptMeta) {
	if m.Timestamp <= 0 || len(m.MessageIDs) == 0 || database.DB == nil || receiptRank(m.Status) == 0 {
		return
	}
	key := "direct"
	if m.Group != "" {
		if !services.IsGroupJID(m.Group) || m.Participant == "" {
			return
		}
		key = m.Participant
	}
	ids := m.MessageIDs
	for attempt := 0; attempt < 3 && len(ids) > 0; attempt++ {
		if attempt != 0 {
			time.Sleep(time.Duration(attempt) * 110 * time.Millisecond)
		}
		var rows []models.ChatHistory
		q := database.DB.Select("id", "wa_msg_id", "sender").Where("agent_id=? AND wa_msg_id IN ? AND (from_human=? OR reply<>'')", id, ids, true)
		if m.Group != "" {
			q = q.Where("sender=?", m.Group)
		} else {
			q = q.Where("sender NOT LIKE ?", "%@g.us")
			if m.DirectChat != "" {
				q = q.Where("sender=?", m.DirectChat)
			}
		}
		if q.Find(&rows).Error != nil {
			return
		}
		found := map[string]bool{}
		for _, row := range rows {
			found[row.WAMsgID] = true
			unlock := lockCanonicalWAMessage(id, "receipt/"+row.WAMsgID)
			changed := false
			err := database.DB.Transaction(func(tx *gorm.DB) error {
				var saved models.ChatHistory
				if e := tx.Select("id", "inbox_receipts").Where("agent_id=? AND id=? AND COALESCE(revoked,false)=false AND COALESCE(media_type,'') NOT IN ('system','call','deleted_for_me')", id, row.ID).Limit(1).Find(&saved).Error; e != nil || saved.ID == 0 {
					return e
				}
				seen := map[string]receiptTimes{}
				if saved.InboxReceipts != "" {
					if e := json.Unmarshal([]byte(saved.InboxReceipts), &seen); e != nil {
						return e
					}
				}
				if seen == nil {
					return nil
				}
				r := seen[key]
				if !r.merge(m.Status, m.Timestamp) {
					return nil
				}
				seen[key] = r
				data, e := json.Marshal(seen)
				if e != nil {
					return e
				}
				changed = true
				return tx.Model(&saved).UpdateColumn("inbox_receipts", string(data)).Error
			})
			unlock()
			logIfErr(err, "status pesan")
			if changed && err == nil && m.Group != "" {
				inboxEvents.publish(id, row.Sender, "receipt", row.WAMsgID)
			}
		}
		missing := make([]string, 0)
		for _, mid := range ids {
			if !found[mid] && mid != "" {
				missing = append(missing, mid)
			}
		}
		ids = missing
	}
}

// An LID can first appear before its phone mapping is available. Merge
// only known aliases from this account, never matching on a display name.
func mergeReceiptAliases(seen map[string]receiptTimes, phone func(string) string) map[string]receiptTimes {
	merged := make(map[string]receiptTimes, len(seen))
	for key, r := range seen {
		if number := phone(key); number != "" {
			key = number + "@s.whatsapp.net"
		}
		m := merged[key]
		m.merge("delivered", r.Delivered)
		m.merge("read", r.Read)
		m.merge("played", r.Played)
		merged[key] = m
	}
	return merged
}

func InboxMessageInfo(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Header("Cache-Control", "private, no-store")
	mid, e := strconv.ParseUint(c.Query("id"), 10, 64)
	var msg models.ChatHistory
	if e != nil || mid == 0 || database.DB.WithContext(c.Request.Context()).Select("sender", "created_at", "delivery_status", "inbox_receipts").Where("id=? AND agent_id=? AND sender=? AND (from_human=? OR reply<>'') AND COALESCE(delivery_status,'') NOT IN ('failed_send','pending_retry','uncertain') AND wa_msg_id<>'' AND COALESCE(revoked,false)=false AND COALESCE(media_type,'') NOT IN ('system','call','deleted_for_me')", mid, id, c.Query("sender"), true).First(&msg).Error != nil {
		c.JSON(404, gin.H{"error": "Info pesan tidak tersedia."})
		return
	}
	seen := map[string]receiptTimes{}
	if msg.InboxReceipts != "" && json.Unmarshal([]byte(msg.InboxReceipts), &seen) != nil {
		c.JSON(500, gin.H{"error": "Status belum tersedia."})
		return
	}
	group := services.IsGroupJID(msg.Sender)
	keys := []string{}
	if group {
		display := services.WA(id).GroupDisplay()
		seen = mergeReceiptAliases(seen, func(raw string) string { return display.ParticipantPhone(c.Request.Context(), raw) })
		for key := range seen {
			keys = append(keys, key)
		}
	}
	names := services.WA(id).CachedParticipantNames(c.Request.Context(), keys)
	list := []receiptTimes{}
	for key, r := range seen {
		if group {
			r.Name = names[key]
			if r.Name == "" {
				r.Name = "Anggota"
			}
		} else {
			r.Name = "Penerima"
		}
		list = append(list, r)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].Name < list[j].Name })
	c.JSON(200, gin.H{"data": gin.H{"created_at": msg.CreatedAt, "status": msg.DeliveryStatus, "members": list}})
}

func InboxCallLog(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Header("Cache-Control", "private, no-store")
	offset, _ := strconv.Atoi(c.Query("offset"))
	if offset < 0 || offset > 1000000 {
		c.JSON(400, gin.H{"error": "Halaman tidak valid."})
		return
	}
	q := database.DB.WithContext(c.Request.Context()).Model(&models.ChatHistory{}).Where("agent_id=? AND media_type='call' AND call_log IS NOT NULL AND COALESCE(revoked,false)=false", id)
	if c.Query("filter") == "missed" {
		q = q.Where("call_log LIKE ?", `%"status":"missed"%`)
	}
	var rows []models.ChatHistory
	if q.Select("id", "sender", "call_log", "created_at").Order("created_at DESC,id DESC").Limit(41).Offset(offset).Find(&rows).Error != nil {
		c.JSON(500, gin.H{"error": "Panggilan belum tersedia."})
		return
	}
	names, _ := services.WA(id).CachedContactNames(c.Request.Context())
	list := []gin.H{}
	for _, row := range rows[:min(40, len(rows))] {
		if row.Call != nil {
			list = append(list, gin.H{"id": row.ID, "sender": row.Sender, "name": names[row.Sender], "call": row.Call, "at": row.CreatedAt})
		}
	}
	c.JSON(200, gin.H{"data": gin.H{"rows": list, "more": len(rows) > 40}})
}
