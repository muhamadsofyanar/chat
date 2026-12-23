// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"slices"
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
func reconcileBufferedReceipt(agentID uint, messageID string) string {
	earlyReceipts.Lock()
	status := earlyReceipts.status[receiptKey{agentID, messageID}]
	earlyReceipts.Unlock()
	if status != "" && applyDeliveryReceipt(agentID, []string{messageID}, status) == nil {
		return status
	}
	return ""
}

// Only official acknowledgements advance a message beyond sent. The same
// predicate is evaluated in SQL so an older history batch cannot undo a live receipt.
func supersededDeliveryStatuses(next string) []string {
	states := []string{"", "unknown", "uncertain", "pending_retry", "pending", "failed_send", "sent", "read_inferred", "delivered", "read", "played"}
	index := slices.Index(states, next)
	if index < 4 {
		return nil
	}
	return states[:index]
}

func applyDeliveryReceipt(agentID uint, messageIDs []string, status string) error {
	if receiptRank(status) == 0 {
		return nil
	}
	return database.DB.Model(&models.ChatHistory{}).
		Where("agent_id = ? AND wa_msg_id IN ? AND COALESCE(delivery_status, '') IN ?", agentID, messageIDs, supersededDeliveryStatuses(status)).
		Updates(map[string]any{"delivery_status": status, "send_error": "", "next_retry_at": nil}).Error
}
