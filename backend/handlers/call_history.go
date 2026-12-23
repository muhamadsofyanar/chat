// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"errors"
	"reflect"
	"strings"
	"sync"
	"time"

	"gorm.io/gorm"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// Serialize duplicate call deliveries from app-state and history workers. The
// bounded locks avoid accumulating one mutex per historic caller or call ID.
var callHistoryLocks [64]sync.Mutex

func OnWAHistorySync(agentID uint, messages []services.HistoricalMessage) (int, int, error) {
	ordinary := make([]services.HistoricalMessage, 0, len(messages))
	imported, skipped := 0, 0
	changed := map[string]time.Time{}
	defer func() {
		for sender, ts := range changed {
			touchInboxLastMsg(agentID, sender, ts)
		}
	}()
	for _, msg := range messages {
		if msg.ReactionTarget != "" {
			reactor := ""
			if !msg.FromMe {
				if strings.HasSuffix(msg.Sender, "@g.us") {
					reactor = strings.Split(msg.ParticipantJID, "@")[0]
				} else {
					reactor = services.NormalizeInboxSender(msg.Sender)
				}
			}
			if err := OnWAMessageReaction(agentID, services.MessageReactionUpdate{
				Sender: msg.Sender, WAMsgID: msg.ReactionTarget, Reactor: reactor,
				ReactorName: msg.PushName, Emoji: msg.ReactionEmoji, Mine: msg.FromMe,
				FromHistory: true, Timestamp: msg.Timestamp,
			}); err != nil {
				return imported, skipped, err
			}
			imported++
			continue
		}
		if msg.Call == nil {
			ordinary = append(ordinary, msg)
			continue
		}
		msg.Sender = services.NormalizeInboxSender(msg.Sender)
		inserted, updated, err := storeCallHistory(agentID, msg)
		if err != nil {
			return imported, skipped, err
		}
		if inserted {
			imported++
		} else {
			skipped++
		}
		if inserted || updated {
			if old := changed[msg.Sender]; old.Before(msg.Timestamp) {
				changed[msg.Sender] = msg.Timestamp
			}
		}
	}
	n, s, err := storeWAHistoryMessages(agentID, ordinary)
	return imported + n, skipped + s, err
}

func storeCallHistory(agentID uint, msg services.HistoricalMessage) (inserted, updated bool, err error) {
	sender := services.NormalizeInboxSender(msg.Sender)
	if agentID == 0 || sender == "" || strings.TrimSpace(msg.WAMsgID) == "" || msg.Timestamp.Year() < 2020 || msg.Call == nil {
		return false, false, nil
	}
	lock := &callHistoryLocks[agentID%uint(len(callHistoryLocks))]
	lock.Lock()
	defer lock.Unlock()
	err = database.DB.Transaction(func(tx *gorm.DB) error {
		var existing models.ChatHistory
		findErr := tx.Where("agent_id = ? AND sender = ? AND wa_msg_id = ?", agentID, sender, msg.WAMsgID).First(&existing).Error
		if errors.Is(findErr, gorm.ErrRecordNotFound) {
			row := models.ChatHistory{AgentID: agentID, Sender: sender, WAMsgID: msg.WAMsgID, MediaType: "call", Call: msg.Call, FromHuman: false, CreatedAt: msg.Timestamp}
			if e := tx.Create(&row).Error; e != nil {
				return e
			}
			inserted = true
			return nil
		}
		if findErr != nil {
			return findErr
		}
		if existing.MediaType != "call" {
			return nil
		}
		if existing.Call != nil && callSourceRank(existing.Call.Source) > callSourceRank(msg.Call.Source) {
			return nil
		}
		if existing.Call != nil && msg.Call.Status == "received" && existing.Call.Status != "received" {
			return nil
		}
		createdAt := existing.CreatedAt
		if msg.Call.Source == "record" {
			createdAt = msg.Timestamp
		}
		if reflect.DeepEqual(existing.Call, msg.Call) && createdAt.Equal(existing.CreatedAt) && !existing.FromHuman {
			return nil
		}
		// A delayed incomplete snapshot must not replace a completed result.
		if msg.Call.Status == "ongoing" && existing.Call != nil && existing.Call.Status != "ongoing" {
			return nil
		}
		next := *msg.Call
		if next.Kind == "" && existing.Call != nil {
			next.Kind = existing.Call.Kind
		}
		if next.DurationSeconds == nil && existing.Call != nil {
			next.DurationSeconds = existing.Call.DurationSeconds
		}
		if e := tx.Model(&existing).Select("Call", "FromHuman", "CreatedAt").Updates(models.ChatHistory{Call: &next, FromHuman: false, CreatedAt: createdAt}).Error; e != nil {
			return e
		}
		updated = true
		return nil
	})
	return
}

func callSourceRank(source string) int {
	switch source {
	case "signal":
		return 1
	case "stub":
		return 2
	default:
		return 3
	}
}
