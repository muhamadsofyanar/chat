// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"fmt"
	"math/rand"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// Pin the active account for a short-lived operation. Never hold this lock
// across an event stream, QR pairing or disconnect.
func HoldActiveAccount(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		c.Abort()
		return
	}
	device := services.WA(id)
	defer device.HoldAccount()()
	if expected := c.GetHeader("X-WhatsApp-Account"); expected != "" && normalizedWhatsAppAccount(expected) != activeOrStoredAccount(id) {
		c.AbortWithStatusJSON(409, gin.H{"error": services.ErrWAAccountChanged.Error()})
		return
	}
	c.Next()
}

// Workers can run before WhatsApp reconnects. Use the persisted Inbox owner
// to recognize an acknowledged delivery even when the socket is not ready.
// The transport still requires a live, bound device before it can send.
func activeOrStoredAccount(id uint) string {
	if account := services.WA(id).Account(); account != "" {
		return account
	}
	var owner models.Agent
	if database.DB != nil && database.DB.Select("Number", "DeviceJID", "InboxOwnerNumber").Where("id = ?", id).Limit(1).Find(&owner).Error == nil {
		return agentAccount(owner)
	}
	return ""
}

func senderFor(id uint, device gateway.Device) gateway.Sender {
	return gateway.Sender{DB: database.DB, AgentID: id, Device: device, Account: activeOrStoredAccount(id)}
}

func submitOutbound(ctx context.Context, s gateway.Sender, purpose, key string, m services.Outbound) (gateway.Result, error) {
	// Do not serialize functions, raw files or native quote contents. The
	// referenced stanza, card fields and attachment digest identify the operation.
	var attachment string
	if key != "" && len(m.Bytes) > 0 {
		attachment = gateway.Digest(m.Bytes)
	}
	req, err := gateway.NewRequest(s.AgentID, purpose, key, struct {
		To, Type, Text, ReplyTo, Filename, MIME, Attachment string
		Card                                                *services.InboxContactCard
		Audio                                               services.AudioMediaOptions
		ViewOnce                                            bool                       `json:",omitempty"`
		PreviewLink                                         string                     `json:",omitempty"`
		ForwardID                                           string                     `json:",omitempty"`
		Poll                                                *services.InboxPoll        `json:",omitempty"`
		Location                                            *services.InboxLocation    `json:",omitempty"`
		Buttons                                             []services.ReplyButton     `json:",omitempty"`
		Interactive                                         *services.InteractiveReply `json:",omitempty"`
		Mentions                                            []string                   `json:",omitempty"`
	}{m.To, m.Type, m.Text, m.ReplyTo, m.Filename, m.MIME, attachment, m.Card, m.Audio, m.ViewOnce, m.PreviewLink, m.ForwardID, m.Poll, m.Location, m.Buttons, m.Interactive, m.Mentions})
	if err != nil {
		return gateway.Result{}, err
	}
	r, err := s.Send(ctx, req, m)
	// Existing split-reply and image policies stop on ErrWASendTimeout.
	// Apply the same prohibition to *all* lost acknowledgements, including
	// storing the result failing after the WhatsApp request left the server.
	if r.Status == "uncertain" || errors.Is(err, gateway.ErrProcessing) {
		return r, fmt.Errorf("%w: %w", services.ErrWASendTimeout, gateway.ErrUnknown)
	}
	return r, err
}

func sendChatOutbound(id uint, purpose string, m services.Outbound) (string, error) {
	r, err := submitOutbound(context.Background(), senderFor(id, services.WA(id)), purpose, "", m)
	return r.MessageID, err
}

func sendAutomaticOutbound(id uint, m services.Outbound, check func() error) (string, error) {
	m.Automatic = true
	m.BeforeSend = check
	return sendChatOutbound(id, "automatic", m)
}

func flowDelay(minSeconds, maxSeconds int) time.Duration {
	lo := max(0, min(30, minSeconds))
	hi := max(lo, min(30, maxSeconds))
	return time.Duration(lo+rand.Intn(hi-lo+1)) * time.Second
}

func submitInbox(c *gin.Context, id uint, device gateway.Device, m services.Outbound) (string, bool) {
	m.Immediate = true
	key := strings.TrimSpace(c.GetHeader("Idempotency-Key"))
	if err := gateway.ValidateKey(key); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return "", false
	}
	r, err := submitOutbound(c.Request.Context(), senderFor(id, device), "inbox", key, m)
	if r.Replayed {
		c.Header("Idempotency-Replayed", "true")
	}
	if err != nil {
		// Only a definitive transport rejection can release an uncertain
		// attempt. A generic HTTP failure may follow a successful send.
		if r.Status == "failed" {
			c.Header("X-Inbox-Delivery", "failed")
		}
		if r.MessageID != "" {
			c.Header("X-WhatsApp-Message-ID", r.MessageID)
		}
		if errors.Is(err, gateway.ErrConflict) || errors.Is(err, gateway.ErrStore) || errors.Is(err, services.ErrWARestricted) {
			writeGatewayError(c, id, r, err)
		} else {
			inboxSendError(c, err)
		}
		return "", false
	}
	if r.Replayed {
		var row models.ChatHistory
		if database.DB.Where("agent_id = ? AND wa_msg_id = ?", id, r.MessageID).First(&row).Error == nil {
			row.MediaAvailable = row.MediaPath != ""
			row.MediaDownloadable = row.MediaAvailable || len(row.MediaMetadata) > 0
			c.JSON(200, gin.H{"ok": true, "recorded": true, "wa_msg_id": r.MessageID, "message": row})
		} else {
			c.JSON(200, gin.H{"ok": true, "recorded": false, "wa_msg_id": r.MessageID, "warning": "Pengiriman sudah tercatat. Segarkan Inbox untuk melihat riwayat."})
		}
		return "", false
	}
	return r.MessageID, true
}
