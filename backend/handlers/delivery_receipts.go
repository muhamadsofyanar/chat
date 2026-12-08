// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"sync"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

type receiptKey struct {
	agentID   uint
	messageID string
}

// A receipt may arrive before SendMessage returns or before history is saved.
// The bounded cache bridges that gap; durable history handles later receipts.
var earlyReceipts = struct {
	sync.Mutex
	status map[receiptKey]string
	order  [4096]receiptKey
	next   int
}{status: map[receiptKey]string{}}

func receiptRank(status string) int {
	switch status {
	case "delivered":
		return 1
	case "read", "read_inferred":
		return 2
	case "played":
		return 3
	}
	return 0
}
func rememberReceipt(agentID uint, messageID, status string) {
	if messageID == "" || receiptRank(status) == 0 {
		return
	}
	key := receiptKey{agentID, messageID}
	earlyReceipts.Lock()
	defer earlyReceipts.Unlock()
	if old, ok := earlyReceipts.status[key]; ok {
		if receiptRank(status) > receiptRank(old) {
			earlyReceipts.status[key] = status
		}
		return
	}
	delete(earlyReceipts.status, earlyReceipts.order[earlyReceipts.next])
	earlyReceipts.order[earlyReceipts.next] = key
	earlyReceipts.next = (earlyReceipts.next + 1) % len(earlyReceipts.order)
	earlyReceipts.status[key] = status
}
func reconcileBufferedReceipt(agentID uint, messageID string) {
	earlyReceipts.Lock()
	status := earlyReceipts.status[receiptKey{agentID, messageID}]
	earlyReceipts.Unlock()
	if status != "" {
		_ = applyDeliveryReceipt(agentID, []string{messageID}, status)
	}
}
func applyDeliveryReceipt(agentID uint, messageIDs []string, status string) error {
	query := database.DB.Model(&models.ChatHistory{}).Where("agent_id = ? AND wa_msg_id IN ?", agentID, messageIDs)
	switch status {
	case "delivered":
		query = query.Where("delivery_status NOT IN ?", []string{"read", "read_inferred", "played"})
	case "read":
		query = query.Where("delivery_status <> ?", "played")
	case "played":
	default:
		return nil
	}
	return query.Updates(map[string]any{"delivery_status": status, "send_error": "", "next_retry_at": nil}).Error
}
