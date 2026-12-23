// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"go.mau.fi/whatsmeow"
	"gorm.io/gorm"
	"wa-assistant/backend/gateway"

	"wa-assistant/backend/config"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

var errPreviousDeliveryUncertain = errors.New("bagian berikutnya ditahan karena pengiriman sebelumnya belum dipastikan")
var errAutomaticEvidenceChanged = errors.New("sumber balasan berubah atau bukti persetujuan tidak tersedia")

func recipientRejected(err error) bool {
	return errors.Is(err, whatsmeow.ErrRecipientNotOnWhatsApp) || errors.Is(err, whatsmeow.ErrNoPermissionInGroup)
}

func canFallbackToText(err error) bool {
	return err != nil && !recipientRejected(err) && !errors.Is(err, errAutomaticReplyPaused) && !errors.Is(err, services.ErrWASendTimeout)
}

func deliveryFields(sendErr error) (status string, errMsg string, nextRetryAt *time.Time) {
	if sendErr == nil {
		return "sent", "", nil
	}
	if errors.Is(sendErr, services.ErrWASendTimeout) {
		return "uncertain", sendErr.Error(), nil
	}
	if recipientRejected(sendErr) || errors.Is(sendErr, errPreviousDeliveryUncertain) || errors.Is(sendErr, errAutomaticEvidenceChanged) {
		return "failed_send", sendErr.Error(), nil
	}
	next := time.Now().Add(retryDelay(0))
	return "pending_retry", sendErr.Error(), &next
}

func retryDelay(retryCount int) time.Duration {
	base := time.Duration(config.EnvInt("SEND_RETRY_BASE_SECONDS", 60)) * time.Second
	if base <= 0 {
		base = time.Minute
	}
	if retryCount < 0 {
		retryCount = 0
	}
	multiplier := 1 << minInt(retryCount, 5)
	return time.Duration(multiplier) * base
}

func maxSendRetries() int {
	if n := config.EnvInt("SEND_RETRY_MAX", 3); n >= 0 {
		return n
	}
	return 3
}

func sendRetryInterval() time.Duration {
	interval := time.Duration(config.EnvInt("SEND_RETRY_INTERVAL_SECONDS", 30)) * time.Second
	if interval <= 0 {
		return 30 * time.Second
	}
	return interval
}

func sendRetryBatchSize() int {
	batch := config.EnvInt("SEND_RETRY_BATCH", 20)
	if batch <= 0 {
		return 20
	}
	if batch > 200 {
		return 200
	}
	return batch
}

// StartFailedSendRetry mencoba ulang chat AI/manual yang gagal terkirim ke WhatsApp.
func StartFailedSendRetry(ctx context.Context) {
	go func() {
		safeRun("retryFailedSends", retryFailedSends)
		ticker := time.NewTicker(sendRetryInterval())
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				log.Println("Failed-send retry worker berhenti")
				return
			case <-ticker.C:
				safeRun("retryFailedSends", retryFailedSends)
			}
		}
	}()
}

func retryFailedSends() {
	var rows []models.ChatHistory
	if err := database.DB.Where("delivery_status = ? AND next_retry_at IS NOT NULL AND next_retry_at <= ?", "pending_retry", time.Now()).
		Order("next_retry_at asc").Limit(sendRetryBatchSize()).Find(&rows).Error; err != nil {
		log.Printf("failed-send retry query error: %v", err)
		return
	}
	for _, row := range rows {
		retryChatDelivery(row, services.WA(row.AgentID))
	}
}

// A stable key makes a partially recorded retry recoverable without issuing a
// second send. A legacy row carrying a WhatsApp ID has already been attempted.
func retryChatDelivery(row models.ChatHistory, device apiSendDevice) {
	defer services.WA(row.AgentID).HoldAccount()()
	q := func() *gorm.DB {
		return database.DB.Model(&models.ChatHistory{}).
			Where("id = ? AND agent_id = ? AND delivery_status = 'pending_retry' AND retry_count = ?", row.ID, row.AgentID, row.RetryCount)
	}
	var current int64
	if q().Count(&current).Error != nil || current != 1 {
		return
	}
	finish := func(id, status, detail string) {
		if err := q().Updates(map[string]any{"wa_msg_id": id, "delivery_status": status, "send_error": detail, "next_retry_at": nil}).Error; err != nil {
			log.Printf("Gagal mencatat percobaan chat %d: %v", row.ID, err)
			return
		}
		reconcileBufferedReceipt(row.AgentID, id)
		publishInboxEvent(row.AgentID, row.Sender, "delivery")
	}
	if row.WAMsgID != "" {
		finish(row.WAMsgID, "uncertain", gateway.ErrUnknown.Error())
		return
	}
	req, err := gateway.NewRequest(row.AgentID, "chat_retry", fmt.Sprint(row.ID), []string{row.Sender, row.Reply, row.MediaType, row.MediaPath, row.ReplyTo})
	if err != nil {
		return
	}
	sender := senderFor(row.AgentID, device)
	result, found, err := sender.Lookup(req)
	if !found && err == nil {
		image := !row.FromHuman && row.MediaType == "image"
		if (strings.TrimSpace(row.Reply) == "" && !image) || row.Sender == "" || (!image && row.MediaType != "") {
			markSendFailed(row, "Isi atau lampiran pesan tidak tersedia")
			return
		}
		payload := services.Outbound{To: row.Sender, Type: "text", Text: row.Reply, ReplyTo: row.ReplyTo, Automatic: !row.FromHuman, Immediate: row.FromHuman}
		if image {
			data, readErr := os.ReadFile(row.MediaPath)
			if readErr != nil {
				markSendFailed(row, "Salinan gambar tidak tersedia")
				return
			}
			payload.Type, payload.Bytes, payload.MIME = "image", data, row.Mimetype
		} else if !row.FromHuman {
			payload.Delay = services.AdaptiveAIReplyDelay(row.Reply)
		}
		payload.BeforeSend = func() error {
			if q().Count(&current).Error != nil || current != 1 {
				return errAutomaticReplyPaused
			}
			if !retryReplyStillAllowed(row) {
				return errAutomaticReplyPaused
			}
			if err := retryEvidenceStillCurrent(row); err != nil {
				return err
			}
			if image {
				var validation error
				if row.FlowImageJSON != "" {
					validation = validateFlowImageRetry(row, payload.Bytes)
				} else {
					validation = services.ValidateAIImageRetry(context.Background(), row.AgentID, row.AIImageJSON, payload.Bytes)
				}
				if validation != nil {
					return errAutomaticEvidenceChanged
				}
			}
			return nil
		}
		if err = payload.BeforeSend(); err == nil {
			result, err = sender.Send(context.Background(), req, payload)
		}
	}
	switch {
	case err == nil:
		finish(result.MessageID, result.Status, "")
	case errors.Is(err, gateway.ErrProcessing):
		return
	case result.Status == "uncertain" || errors.Is(err, gateway.ErrUnknown):
		finish(result.MessageID, "uncertain", gateway.ErrUnknown.Error())
	case errors.Is(err, errAutomaticReplyPaused):
		markSendFailed(row, "Balasan otomatis dibatalkan karena percakapan dialihkan atau berubah")
	case errors.Is(err, gateway.ErrRejected), errors.Is(err, gateway.ErrConflict), recipientRejected(err), errors.Is(err, errAutomaticEvidenceChanged):
		markSendFailed(row, err.Error())
	case errors.Is(err, gateway.ErrStore):
		log.Printf("Belum dapat memastikan status percobaan chat %d", row.ID)
	default:
		rescheduleSendRetry(row, err.Error())
	}
}

func retryEvidenceStillCurrent(row models.ChatHistory) error {
	if row.FromHuman {
		return nil
	}
	if row.AIEvidenceJSON != "" {
		if err := services.ValidateAnswerDelivery(context.Background(), row.AgentID, row.Sender, row.Reply, row.AIEvidenceJSON); err != nil {
			return fmt.Errorf("%w: %v", errAutomaticEvidenceChanged, err)
		}
		return nil
	}
	if row.ReplyKind == models.ChatReplyKindAutomation || row.ReplyKind == models.ChatReplyKindHandoff || row.FlowImageJSON != "" || row.Reply == humanFacingHoldReply || row.Reply == legacyCoordinatingHoldReply || row.Reply == legacyHumanFacingHoldReply {
		return nil
	}
	// Old untyped AI rows cannot prove which source version was approved.
	return errAutomaticEvidenceChanged
}

func retryReplyStillAllowed(row models.ChatHistory) bool {
	if row.FromHuman {
		return true
	}
	ai := row.ReplyKind == models.ChatReplyKindAI || row.AIEvidenceJSON != "" || row.AIImageJSON != ""
	if ai && !currentAIRetry(row) {
		return false
	}
	if !automaticReplyStillAllowed(row.AgentID, row.Sender) {
		return false
	}
	if row.ReplyKind == models.ChatReplyKindHandoff {
		return handoffNoticeStillWaiting(row.AgentID, row.Sender, row.HandoffID)
	}
	if ai {
		return !resolveHandoffState(row.AgentID, row.Sender).active
	}
	// Only the original transfer notice may be retried while waiting for CS.
	// Exact text is retained only for pending notices from older installations.
	return row.Reply == humanFacingHoldReply || row.Reply == legacyCoordinatingHoldReply || row.Reply == legacyHumanFacingHoldReply || !resolveHandoffState(row.AgentID, row.Sender).active
}

func rescheduleSendRetry(row models.ChatHistory, errMsg string) {
	nextCount := row.RetryCount + 1
	if nextCount > maxSendRetries() {
		markSendFailed(row, errMsg)
		return
	}
	next := time.Now().Add(retryDelay(nextCount))
	if err := database.DB.Model(&models.ChatHistory{}).Where("id = ? AND delivery_status = ?", row.ID, "pending_retry").Updates(map[string]any{
		"retry_count":   nextCount,
		"send_error":    errMsg,
		"next_retry_at": &next,
	}).Error; err != nil {
		log.Printf("failed-send retry reschedule error (chat %d): %v", row.ID, err)
	} else {
		publishInboxEvent(row.AgentID, row.Sender, "delivery")
	}
}

func markSendFailed(row models.ChatHistory, errMsg string) {
	if err := database.DB.Model(&models.ChatHistory{}).Where("id = ? AND delivery_status = ?", row.ID, "pending_retry").Updates(map[string]any{
		"delivery_status": "failed_send",
		"send_error":      errMsg,
		"next_retry_at":   nil,
	}).Error; err != nil {
		log.Printf("failed-send retry mark failed error (chat %d): %v", row.ID, err)
	} else {
		publishInboxEvent(row.AgentID, row.Sender, "delivery")
	}
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

// A later resume must not resurrect a model draft from before a handoff.
// Leave operator messages, deterministic menus and uncertain sends alone.
func cancelPendingAIReplies(tx *gorm.DB, agentID uint, sender string) error {
	q := tx.Model(&models.ChatHistory{}).Where("agent_id = ? AND delivery_status = ? AND from_human = ? AND COALESCE(wa_msg_id, '') = ''", agentID, "pending_retry", false).
		Where("reply_kind = ? OR COALESCE(ai_evidence_json, '') <> '' OR COALESCE(ai_image_json,'') <> ''", models.ChatReplyKindAI)
	if sender != "" {
		q = q.Where("sender = ?", sender)
	}
	return q.Updates(map[string]any{"delivery_status": "failed_send", "send_error": "Balasan AI dibatalkan karena status percakapan atau pengaturan berubah.", "next_retry_at": nil}).Error
}

func currentAIRetry(row models.ChatHistory) bool {
	var agent models.Agent
	if database.DB.Select("id", "ai_enabled").First(&agent, row.AgentID).Error != nil || !agent.AIEnabled {
		return false
	}
	var n int64
	if err := database.DB.Model(&models.ConversationWork{}).Where("agent_id = ? AND sender = ? AND resolved_at >= ?", row.AgentID, row.Sender, row.CreatedAt).Count(&n).Error; err != nil || n != 0 {
		return false
	}
	// WhatsApp receipts may be recorded out of order. A newer successful
	// response to this customer supersedes an unsent draft, never the reverse.
	err := database.DB.Model(&models.ChatHistory{}).Where("agent_id = ? AND sender = ? AND id <> ?", row.AgentID, row.Sender, row.ID).
		Where("created_at > ? OR (created_at = ? AND id > ?)", row.CreatedAt, row.CreatedAt, row.ID).
		Where("COALESCE(media_type,'') <> 'call' AND (reply <> '' OR (from_human = ? AND media_type <> ''))", true).
		Where("COALESCE(delivery_status, '') IN ?", []string{"sent", "delivered", "read", "read_inferred", "played", ""}).Count(&n).Error
	return err == nil && n == 0
}
