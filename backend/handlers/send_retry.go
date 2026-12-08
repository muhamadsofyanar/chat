// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"go.mau.fi/whatsmeow/types"

	"wa-assistant/backend/config"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

var errPreviousDeliveryUncertain = errors.New("bagian berikutnya ditahan karena pengiriman sebelumnya belum dipastikan")
var errAutomaticEvidenceChanged = errors.New("sumber balasan berubah atau bukti persetujuan tidak tersedia")

func deliveryFields(sendErr error) (status string, errMsg string, nextRetryAt *time.Time) {
	if sendErr == nil {
		return "sent", "", nil
	}
	if errors.Is(sendErr, services.ErrWASendTimeout) {
		return "uncertain", sendErr.Error(), nil
	}
	if errors.Is(sendErr, errPreviousDeliveryUncertain) || errors.Is(sendErr, errAutomaticEvidenceChanged) {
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
		imageReply := !row.FromHuman && row.MediaType == "image"
		if (strings.TrimSpace(row.Reply) == "" && !imageReply) || row.Sender == "" {
			markSendFailed(row, "payload retry kosong")
			continue
		}
		if !retryReplyStillAllowed(row) {
			markSendFailed(row, "Balasan otomatis dibatalkan karena percakapan dialihkan ke CS")
			continue
		}
		if err := retryEvidenceStillCurrent(row); err != nil {
			markSendFailed(row, err.Error())
			continue
		}
		if !services.WA(row.AgentID).IsConnected() {
			rescheduleSendRetry(row, "client WA tidak terhubung")
			continue
		}
		var sendErr error
		var messageID string
		if imageReply {
			data, err := os.ReadFile(row.MediaPath)
			validateImage := func() error {
				if row.FlowImageJSON != "" {
					return validateFlowImageRetry(row, data)
				}
				return services.ValidateAIImageRetry(context.Background(), row.AgentID, row.AIImageJSON, data)
			}
			if err != nil || validateImage() != nil {
				markSendFailed(row, "Gambar dibatalkan karena sumber atau salinan lampiran berubah")
				continue
			}
			messageID, sendErr = services.WA(row.AgentID).SendAutomaticImageAndGetID(row.Sender, row.Reply, row.Mimetype, data, func() error {
				if err := retryEvidenceStillCurrent(row); err != nil {
					return err
				}
				if !retryReplyStillAllowed(row) || validateImage() != nil {
					return errAutomaticReplyPaused
				}
				return nil
			})
		} else if row.FromHuman {
			messageID, sendErr = services.WA(row.AgentID).SendTextAndGetID(row.Sender, row.Reply)
		} else {
			messageID, sendErr = services.WA(row.AgentID).SendAutomaticReplyAndGetID(types.NewJID(row.Sender, types.DefaultUserServer), row.Reply, func() error {
				if err := retryEvidenceStillCurrent(row); err != nil {
					return err
				}
				if !retryReplyStillAllowed(row) {
					return errAutomaticReplyPaused
				}
				return nil
			})
		}
		if errors.Is(sendErr, errAutomaticEvidenceChanged) {
			markSendFailed(row, sendErr.Error())
			continue
		}
		if errors.Is(sendErr, errAutomaticReplyPaused) {
			markSendFailed(row, "Balasan otomatis dibatalkan karena percakapan dialihkan ke CS")
			continue
		}
		if sendErr != nil {
			if errors.Is(sendErr, services.ErrWASendTimeout) {
				database.DB.Model(&models.ChatHistory{}).Where("id = ? AND delivery_status = ?", row.ID, "pending_retry").Updates(map[string]any{"wa_msg_id": strings.TrimSpace(messageID), "delivery_status": "uncertain", "send_error": sendErr.Error(), "next_retry_at": nil})
				reconcileBufferedReceipt(row.AgentID, messageID)
				publishInboxEvent(row.AgentID, row.Sender, "delivery")
				continue
			}
			rescheduleSendRetry(row, sendErr.Error())
			continue
		}
		if err := database.DB.Model(&models.ChatHistory{}).Where("id = ? AND delivery_status = ?", row.ID, "pending_retry").Updates(map[string]any{
			"wa_msg_id":       strings.TrimSpace(messageID),
			"delivery_status": "sent",
			"send_error":      "",
			"next_retry_at":   nil,
		}).Error; err != nil {
			log.Printf("failed-send retry update sent error (chat %d): %v", row.ID, err)
		} else {
			reconcileBufferedReceipt(row.AgentID, messageID)
			publishInboxEvent(row.AgentID, row.Sender, "delivery")
		}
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
	if !automaticReplyStillAllowed(row.AgentID, row.Sender) {
		return false
	}
	if row.ReplyKind == models.ChatReplyKindHandoff {
		return handoffNoticeStillWaiting(row.AgentID, row.Sender, row.HandoffID)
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
