// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"hash/maphash"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"wa-assistant/backend/services"
)

// Session-only actor keys let two group members with the same display name
// pause independently. Never send a participant JID to the browser.
var inboxActorSeed = maphash.MakeSeed()

func inboxActor(id uint, group, participant string) string {
	if participant == "" || !services.IsGroupJID(group) {
		return ""
	}
	user, server, ok := strings.Cut(participant, "@")
	if !ok || user == "" {
		return ""
	}
	user, _, _ = strings.Cut(user, ":")
	return strconv.FormatUint(maphash.String(inboxActorSeed, strconv.FormatUint(uint64(id), 10)+"/"+group+"/"+user+"@"+server), 36)
}

type activeTypingKey struct {
	agent         uint
	sender, actor string
}
type activeTyping struct {
	event   InboxEvent
	account string
	until   time.Time
	timer   *time.Timer
}

// A short live snapshot for connecting tabs and the existing HTTP fallback.
// Never store typing in the database, notification cursor or replay history.
type inboxActivityCache struct {
	sync.Mutex
	entries map[activeTypingKey]*activeTyping
}

var liveTyping = inboxActivityCache{entries: make(map[activeTypingKey]*activeTyping)}

func (c *inboxActivityCache) change(event InboxEvent, account string) {
	key := activeTypingKey{event.AgentID, event.Sender, event.Actor}
	c.Lock()
	defer c.Unlock()
	if old := c.entries[key]; old != nil {
		old.timer.Stop()
		delete(c.entries, key)
	}
	if event.Kind != "typing" || !event.Active || len(c.entries) >= 1024 {
		return
	}
	ttl := 8 * time.Second
	if event.Recording {
		ttl = 18 * time.Second
	}
	state := &activeTyping{event: event, account: account, until: time.Now().Add(ttl)}
	state.timer = time.AfterFunc(ttl, func() {
		c.Lock()
		defer c.Unlock()
		if c.entries[key] == state {
			delete(c.entries, key)
		}
	})
	c.entries[key] = state
}

func (c *inboxActivityCache) snapshot(ids []uint) []InboxEvent {
	owners := make(map[uint]string, len(ids))
	for _, id := range ids {
		owners[id] = services.WA(id).Account()
	}
	c.Lock()
	defer c.Unlock()
	var active []InboxEvent
	for key, state := range c.entries {
		if owner, ok := owners[key.agent]; !ok || owner != state.account {
			continue
		}
		e := state.event
		e.RemainingMS = time.Until(state.until).Milliseconds()
		if e.RemainingMS > 0 {
			active = append(active, e)
		}
	}
	// Rebuild in live order so a group's most recent participant stays visible.
	sort.Slice(active, func(i, j int) bool { return active[i].Revision < active[j].Revision })
	// Keep the ready frame below the browser's stream buffer limit.
	if len(active) > 48 {
		active = active[len(active)-48:]
	}
	return active
}
