// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"strings"
	"time"

	"go.mau.fi/whatsmeow/types"
	"wa-assistant/backend/services"
)

const maxDebounceWait = 12 * time.Second

func adaptiveDebounceDelay(text string) time.Duration {
	text = strings.TrimSpace(text)
	if strings.HasSuffix(text, "?") || strings.HasSuffix(text, "？") || isRepeatOrderConfirmation(text) {
		return 1500 * time.Millisecond
	}
	if len(strings.Fields(text)) >= 10 || strings.HasSuffix(text, ".") || strings.HasSuffix(text, "!") {
		return 2 * time.Second
	}
	if len(strings.Fields(text)) <= 3 {
		return 5 * time.Second
	}
	return 3 * time.Second
}

// Typing extends a burst only briefly. A missing "paused" event cannot keep it
// open forever, and even continuously refreshed composing has a hard deadline.
func pendingTextDeadline(p *pendingText, now time.Time) time.Time {
	due := p.dueAt
	if p.composingUntil.After(now) && due.Before(now.Add(3*time.Second)) {
		due = now.Add(3 * time.Second)
		if due.After(p.composingUntil) {
			due = p.composingUntil
		}
	}
	limit := p.firstAt.Add(maxDebounceWait)
	if p.recording {
		limit = p.firstAt.Add(30 * time.Second)
	}
	if due.After(limit) {
		due = limit
	}
	return due
}

// Caller holds debounceMu. Generation + pointer checks stop an expired old
// timer from draining a new burst after Stop races with its callback.
func schedulePendingTextLocked(agentID uint, sender types.JID, p *pendingText) {
	if p.timer != nil {
		p.timer.Stop()
	}
	p.generation++
	generation := p.generation
	key := debounceKey(agentID, sender)
	due := pendingTextDeadline(p, time.Now())
	p.timer = time.AfterFunc(time.Until(due), func() {
		defer services.WA(agentID).HoldAccount()()
		debounceMu.Lock()
		if pending[key] != p || p.generation != generation {
			debounceMu.Unlock()
			return
		}
		if pendingTextDeadline(p, time.Now()).After(time.Now()) {
			schedulePendingTextLocked(agentID, sender, p)
			debounceMu.Unlock()
			return
		}
		delete(pending, key)
		debounceMu.Unlock()
		processPendingText(agentID, sender, p)
	})
}

func updatePendingChatPresence(agentID uint, sender string, active bool, voice ...bool) {
	recording := len(voice) > 0 && voice[0]
	until := noteConversationActivity(agentID, sender, 0, active, recording)
	jid := types.NewJID(sender, types.DefaultUserServer)
	debounceMu.Lock()
	defer debounceMu.Unlock()
	if p := pending[debounceKey(agentID, jid)]; p != nil {
		p.composingUntil = until
		p.recording = recording && active
		schedulePendingTextLocked(agentID, jid, p)
	}
}
