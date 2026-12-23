// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"log"
	"strings"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// A second message with product actions is optional. Its failure must not put
// the first (already delivered) message back in the queue.
func sendBroadcastRecipient(b models.Broadcast, r models.BroadcastRecipient, agentID uint, to, text string, media *services.PreparedMedia, raw []byte, window blastWindow, campaign *broadcastCampaign) error {
	wa := services.WA(agentID)
	defer wa.HoldAccount()()
	if err := window.check(); err != nil {
		return err
	}
	s := gateway.Sender{AgentID: agentID, DB: database.DB, Device: wa, Account: wa.Account()}
	pool := parseAgentPool(b)
	guard := func() error {
		if err := window.check(); err != nil {
			return err
		}
		if campaign != nil && campaign.halted.Load() {
			return gateway.ErrAlreadyClaimed
		}
		if broadcastBlocked(pool, b.TargetType == "group") {
			return services.ErrWARestricted
		}
		return checkBlastRecipient(database.DB, b, pool, to)
	}
	if reason := senderBlastProtection(database.DB, agentID, s.Account, time.Now()).Reason; reason != "" {
		return reason
	}
	if err := guard(); err != nil {
		return err
	}
	msg := services.Outbound{To: to, Type: b.MediaType, Text: text, ContactName: b.ContactName, ContactNumber: b.ContactNumber, BeforeSend: guard,
		Media: media, Bytes: raw, MIME: b.Mimetype, Filename: b.FileName, Audio: services.AudioMediaOptions{VoiceNote: b.VoiceNote, Seconds: b.AudioSeconds}}
	if err := s.SendRecipient(context.Background(), r, msg); err != nil {
		return err
	}
	if b.TargetType != "group" && b.ProductID > 0 && strings.TrimSpace(b.ProductButtonsJSON) != "" {
		window.startBy = time.Time{}
		err := window.check()
		if err == nil {
			err = wa.CheckOutbound(to, true)
		}
		if err == nil {
			err = sendBroadcastProductButtons(b, agentID, to, guard)
		}
		if err != nil {
			log.Printf("Broadcast %d penerima %d: pesan utama terkirim, tombol belum terkonfirmasi: %v", b.ID, r.ID, err)
			detail := "Pesan utama terkirim. Pengiriman tombol belum terkonfirmasi."
			if errors.Is(err, errBlastStop) || errors.Is(err, errBlastConsent) {
				detail = "Pesan utama terkirim. Tombol dilewati karena izin kontak berubah."
			} else if errors.Is(err, services.ErrScheduleExpired) {
				detail = "Pesan utama terkirim. Tombol dilewati karena batas waktu tercapai."
			}
			database.DB.Model(&models.BroadcastRecipient{}).Where("id = ? AND status = ?", r.ID, "sent").
				Update("error", detail)
			// A restriction applies to remaining recipients, never retry the primary message.
			if action, _ := classifyBroadcastSendError(err); action == broadcastErrorWARestricted || blastHoldForError(err) != "" {
				return err
			}
		}
	}
	return nil
}

func broadcastBlocked(pool []uint, group bool) bool {
	for _, id := range pool {
		h := services.WA(id).DeviceHealth()
		if h.TemporaryBan || (!group && h.ReachoutLimited) {
			return true
		}
	}
	return false
}

func refreshBroadcastCounts(id uint) {
	if err := gateway.RefreshCounts(database.DB, id); err != nil {
		log.Printf("Gagal menghitung hasil broadcast %d: %v", id, err)
	}
}

func deliveryHalted(err error) bool {
	return errors.Is(err, gateway.ErrUnknown) || errors.Is(err, gateway.ErrStore) || errors.Is(err, gateway.ErrAlreadyClaimed)
}
