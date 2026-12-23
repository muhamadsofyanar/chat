// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"log"

	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

const otpPurpose = "otp"
const otpPlaceholder = "[Kode verifikasi]"

// Delivery IDs are stored before sending, even for OTP requests without a key.
// Do not re-import a temporary code via an echo or the preview of a quote.
func privateOTP(agentID uint, id string) bool {
	return ignoreEcho(agentID, id, false)
}

// A delayed echo of an automated reply must not be treated as a human
// takeover, even after losing the in-memory ID cache during a restart.
func ignoreEcho(agentID uint, id string, automatic bool) bool {
	var count int64
	err := database.DB.Model(&models.GatewayDelivery{}).
		Where("agent_id = ? AND message_id = ? AND (purpose = ? OR (automatic = ? AND ?))", agentID, id, otpPurpose, true, automatic).Count(&count).Error
	if err != nil {
		log.Printf("Pemeriksaan privasi pesan gagal untuk agent %d: %v", agentID, err)
		return true
	}
	return count > 0
}

func redactOTPQuote(agentID uint, in *services.IncomingMessage) {
	if in.ReplyTo != "" && privateOTP(agentID, in.ReplyTo) {
		in.ReplyText = otpPlaceholder
	}
}

// Reconcile server acknowledgements missed while offline. Never treat an
// inferred read, a pending message or a group member's receipt as confirmation.
func syncGatewayHistory(agentID uint, messages []services.HistoricalMessage) (map[string]bool, error) {
	var ids []string
	byStatus := map[string][]string{}
	for _, msg := range messages {
		if msg.ReplyTo != "" {
			ids = append(ids, msg.ReplyTo)
		}
		if !msg.FromMe || msg.WAMsgID == "" {
			continue
		}
		ids = append(ids, msg.WAMsgID)
		switch msg.DeliveryStatus {
		case "sent", "delivered", "read", "played":
			if !services.IsGroupJID(msg.Sender) || msg.DeliveryStatus == "sent" {
				byStatus[msg.DeliveryStatus] = append(byStatus[msg.DeliveryStatus], msg.WAMsgID)
			}
		}
	}
	if len(ids) == 0 {
		return nil, nil
	}
	var hidden []string
	if err := database.DB.Model(&models.GatewayDelivery{}).Where("agent_id = ? AND message_id IN ? AND purpose = ?", agentID, ids, otpPurpose).
		Pluck("message_id", &hidden).Error; err != nil {
		return nil, err
	}
	private := make(map[string]bool, len(hidden))
	for _, id := range hidden {
		private[id] = true
	}
	for status, messages := range byStatus {
		if err := gateway.Receipt(database.DB, agentID, services.WA(agentID).Account(), messages, status); err != nil {
			log.Printf("Sinkronisasi status pengiriman gagal untuk agent %d: %v", agentID, err)
		}
	}
	reconcileFollowUpReceipts(agentID, ids)
	return private, nil
}
