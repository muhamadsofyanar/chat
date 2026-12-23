// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"log"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types/events"
	"gorm.io/gorm/clause"
)

// StartDeviceHealth restores restriction signals before any device or sender
// starts. The connection itself always comes from the live WhatsApp client.
func StartDeviceHealth(notify func(string, models.WADeviceHealth)) error {
	var states []models.WADeviceHealth
	if err := database.DB.Find(&states).Error; err != nil {
		return err
	}
	for _, s := range states {
		w := WA(s.AgentID)
		w.health = s
	}
	persistDeviceHealth = func(event string, state models.WADeviceHealth) {
		if err := database.DB.Clauses(clause.OnConflict{UpdateAll: true}).Create(&state).Error; err != nil {
			log.Printf("Status perangkat WhatsApp %d gagal disimpan: %v", state.AgentID, err)
		}
		if notify != nil {
			notify(event, state)
		}
	}
	return nil
}

// Set at startup, before event handlers are registered.
var persistDeviceHealth func(string, models.WADeviceHealth)

func currentHealth(h models.WADeviceHealth, now time.Time) models.WADeviceHealth {
	if day := now.Format(time.DateOnly); h.ReconnectDay != day {
		h.ReconnectDay, h.Reconnects = day, 0
	}
	if h.ReachoutUntil != nil && !now.Before(*h.ReachoutUntil) {
		h.ReachoutLimited, h.ReachoutUntil = false, nil
	}
	if h.BanUntil != nil && !now.Before(*h.BanUntil) {
		h.TemporaryBan, h.BanUntil = false, nil
	}
	return h
}

func (w *waInstance) DeviceHealth() models.WADeviceHealth {
	w.healthMu.Lock()
	defer w.healthMu.Unlock()
	return currentHealth(w.health, time.Now())
}

func (w *waInstance) recordDeviceEvent(source *whatsmeow.Client, evt any, now time.Time) {
	w.healthMu.Lock()
	defer w.healthMu.Unlock()
	w.mu.Lock()
	if source != nil && source != w.client {
		w.mu.Unlock()
		return
	}
	account := ""
	if w.client != nil {
		account = w.client.Store.GetJID().User
	}
	w.mu.Unlock()
	h := currentHealth(w.health, now)
	if account != "" && h.Account != "" && account != h.Account {
		h = currentHealth(models.WADeviceHealth{}, now)
	}
	if account != "" {
		h.Account = account
	}
	h.AgentID = w.agentID
	event := ""
	reason := ""
	switch v := evt.(type) {
	case *events.Connected:
		if h.LastDisconnectedAt != nil && h.LastConnectedAt != nil && h.LastDisconnectedAt.After(*h.LastConnectedAt) && h.LastReason != "logged_out" {
			h.Reconnects++
		}
		if w.online && h.Account == w.health.Account {
			return
		}
		h.LastConnectedAt = &now
		// A fresh session can supersede an undated ban. A known deadline
		// remains binding, even if the socket happens to reconnect earlier.
		if h.BanUntil == nil {
			h.TemporaryBan = false
		}
		w.online = true
		event = "device.connected"
	case *events.NotifyAccountReachoutTimelock:
		until := v.TimeEnforcementEnds.Time
		if v.IsActive && until.Unix() > 0 && !now.Before(until) {
			return // delayed notification for an expired restriction
		}
		active := v.IsActive
		if h.ReachoutLimited == active && (!active || (h.ReachoutUntil == nil && until.Unix() <= 0) || (h.ReachoutUntil != nil && h.ReachoutUntil.Equal(until))) {
			return
		}
		h.ReachoutLimited, h.ReachoutUntil = active, nil
		if active && until.Unix() > 0 {
			h.ReachoutUntil = &until
		}
		event = "device.reachout_timelock"
	case *events.Disconnected:
		if !w.online && h.LastDisconnectedAt != nil {
			return
		}
		reason = "disconnected"
	case *events.LoggedOut:
		if !w.online && h.LastReason == "logged_out" {
			return
		}
		reason = "logged_out"
	case *events.StreamReplaced:
		reason = "session_replaced"
	case *events.ClientOutdated:
		reason = "client_outdated"
	case *events.ConnectFailure:
		reason = "connect_failed"
	case *events.TemporaryBan:
		h.TemporaryBan, h.BanUntil = true, nil
		if v.Expire > 0 {
			until := now.Add(v.Expire)
			h.BanUntil = &until
		}
		reason = "temporary_ban"
	default:
		return
	}
	if reason != "" {
		w.online = false
		h.LastDisconnectedAt, h.LastReason = &now, reason
		event = "device.disconnected"
		if reason == "temporary_ban" || reason == "logged_out" {
			event = "device." + reason
		}
	}
	w.health = h
	if persistDeviceHealth != nil {
		persistDeviceHealth(event, h)
	}
}

// A reach-out timelock only concerns initiating private conversations. During
// the restriction we require an actual incoming message before allowing replies.
func (w *waInstance) CheckOutbound(to string, campaign bool) error {
	if w.InboxBlocked(to) {
		return ErrInboxBlocked
	}
	h := w.DeviceHealth()
	if h.TemporaryBan {
		return ErrWARestricted
	}
	if !h.ReachoutLimited || IsGroupJID(to) {
		return nil
	}
	if campaign {
		return ErrWARestricted
	}
	var known int64
	if database.DB == nil || database.DB.Model(&models.ChatHistory{}).
		Where("agent_id = ? AND sender = ? AND (message <> '' OR (media_type <> '' AND from_human = ? AND COALESCE(reply, '') = ''))", w.agentID, NormalizePhone(to), false).
		Limit(1).Select("1").Scan(&known).Error != nil || known == 0 {
		return ErrWARestricted
	}
	return nil
}
