// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

// Empty database values belong to existing installations. Never subscribe an
// existing webhook to a new event without the administrator selecting it.
var defaultWebhookEvents = []string{"message.received", "message.status", "image.analyzed"}
var deviceWebhookEvents = []string{"device.connected", "device.disconnected", "device.logged_out", "device.temporary_ban", "device.reachout_timelock"}
var extraWebhookEvents = []string{"group.message", "message.reaction", "message.revoked", "message.edited", "poll.vote", "call.offer", "group.participants"}

func isKnownWebhookEvent(event string) bool {
	return slices.Contains(defaultWebhookEvents, event) ||
		slices.Contains(deviceWebhookEvents, event) ||
		slices.Contains(extraWebhookEvents, event)
}

func webhookSelection(raw string) []string {
	if raw == "" {
		return slices.Clone(defaultWebhookEvents)
	}
	return strings.Split(raw, ",")
}

func encodeWebhookEvents(events []string) (string, error) {
	if len(events) == 0 {
		return "", errors.New("pilih minimal satu jenis notifikasi")
	}
	var selected []string
	for _, e := range events {
		if !isKnownWebhookEvent(e) {
			return "", errors.New("jenis notifikasi webhook tidak dikenal")
		}
		if !slices.Contains(selected, e) {
			selected = append(selected, e)
		}
	}
	return strings.Join(selected, ","), nil
}

func webhookTarget(agentID uint, event string) (models.Agent, bool) {
	var agent models.Agent
	err := database.DB.Select("id", "number", "inbox_owner_number", "webhook_url", "webhook_secret", "webhook_events").First(&agent, agentID).Error
	return agent, err == nil && agent.WebhookURL != "" && slices.Contains(webhookSelection(agent.WebhookEvents), event)
}

func OnDeviceHealthEvent(event string, h models.WADeviceHealth) {
	if !slices.Contains(deviceWebhookEvents, event) {
		return
	}
	at := time.Now().Unix()

	a, ok := webhookTarget(h.AgentID, event)
	if !ok || whatsappAccountChanged(h.Account, agentAccount(a)) {
		return
	}
	number := h.Account
	if number == "" {
		number = a.Number
	}
	body, err := json.Marshal(struct {
		Event     string                `json:"event"`
		AgentID   uint                  `json:"agent_id"`
		Number    string                `json:"number"`
		Timestamp int64                 `json:"timestamp"`
		Health    models.WADeviceHealth `json:"health"`
	}{event, h.AgentID, number, at, h})
	if err == nil {
		queueWebhook(a, event, body, 0)
	}
}
