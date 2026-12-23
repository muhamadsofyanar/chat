// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"errors"
	"sync"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/appstate"
	"go.mau.fi/whatsmeow/proto/waSyncAction"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"google.golang.org/protobuf/proto"
	"wa-assistant/backend/models"
)

type InboxIdentity struct {
	Saved    string     `json:"saved,omitempty"`
	Push     string     `json:"push,omitempty"`
	Business string     `json:"business,omitempty"`
	Online   *bool      `json:"online,omitempty"`
	Seen     *time.Time `json:"seen,omitempty"`
}
type InboxBusiness struct {
	Address    string                      `json:"address,omitempty"`
	Email      string                      `json:"email,omitempty"`
	Categories []string                    `json:"categories,omitempty"`
	Hours      []types.BusinessHoursConfig `json:"hours,omitempty"`
	Zone       string                      `json:"timezone,omitempty"`
}

// The stream only announces a change. Online status and timestamps stay in
// the short-lived account cache and are read through the private chat API.
var onInboxPresence func(agentID uint, sender string)

func SetInboxPresenceHandler(h func(agentID uint, sender string)) {
	onInboxPresence = h
}

type peerActivity struct {
	requested, updated time.Time
	online             bool
	seen               time.Time
}
type inboxPresence struct {
	sync.Mutex
	source  *whatsmeow.Client
	entries map[string]peerActivity
}

// Retain only short-lived snapshots for chats actually opened by an operator.
// An accepted subscription on its own says nothing about online status.
func (p *inboxPresence) snapshot(client *whatsmeow.Client, number string, now time.Time) (peerActivity, bool) {
	p.Lock()
	defer p.Unlock()
	if p.source != client || p.entries == nil {
		p.entries = map[string]peerActivity{}
		p.source = client
	}
	for n, e := range p.entries {
		if now.Sub(e.requested) > time.Minute {
			delete(p.entries, n)
		}
	}
	e := p.entries[number]
	subscribe := now.Sub(e.requested) > 30*time.Second
	if subscribe {
		e.requested = now
		p.entries[number] = e
	}
	if now.Sub(e.updated) > 45*time.Second {
		e.updated = time.Time{}
	}
	return e, subscribe
}
func (w *waInstance) observePresence(client *whatsmeow.Client, event *events.Presence) {
	if client == nil || event.From.Server == types.GroupServer {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	number, err := phoneNumberForJID(ctx, client, event.From)
	if err != nil || number == "" {
		return
	}
	if w.peerPresence.update(client, number, !event.Unavailable, event.LastSeen, time.Now()) && onInboxPresence != nil {
		onInboxPresence(w.agentID, number)
	}
}

func (p *inboxPresence) update(client *whatsmeow.Client, number string, online bool, seen, now time.Time) bool {
	p.Lock()
	defer p.Unlock()
	e, ok := p.entries[number]
	if !ok || client != p.source || now.Sub(e.requested) > time.Minute {
		return false
	}
	// A denied or missing timestamp clears any previous last-seen value.
	if online || seen.Unix() <= 0 || seen.After(now) {
		seen = time.Time{}
	}
	changed := now.Sub(e.updated) > 45*time.Second || e.online != online || !e.seen.Equal(seen)
	e.updated, e.online, e.seen = now, online, seen
	p.entries[number] = e
	return changed
}

func (w *waInstance) InboxIdentity(ctx context.Context, number string) (InboxIdentity, error) {
	var out InboxIdentity
	client, err := w.blockClient()
	if err != nil {
		return out, err
	}
	jid, err := recipientJID(number)
	if err != nil {
		return out, err
	}
	info, err := client.Store.Contacts.GetContact(ctx, jid)
	if err != nil {
		return out, err
	}
	out.Saved = savedContactName(info)
	out.Push, out.Business = info.PushName, info.BusinessName
	// Only a verified alias of this number on this device may fill blanks.
	if client.Store.LIDs != nil && (out.Saved == "" || out.Push == "" || out.Business == "") {
		if lid, err := client.Store.LIDs.GetLIDForPN(ctx, jid); err == nil && lid.Server == types.HiddenUserServer && lid.User != "" {
			if alias, e := client.Store.Contacts.GetContact(ctx, lid); e == nil {
				if out.Saved == "" {
					out.Saved = savedContactName(alias)
				}
				if out.Push == "" {
					out.Push = alias.PushName
				}
				if out.Business == "" {
					out.Business = alias.BusinessName
				}
			}
		}
	}
	if w.InboxBlocked(number) {
		return out, nil
	}
	snapshot, subscribe := w.peerPresence.snapshot(client, number, time.Now())
	if subscribe {
		w.ensureInboxPresence(client)
		_ = client.SubscribePresence(ctx, jid)
	}
	if !snapshot.updated.IsZero() {
		out.Online = &snapshot.online
		if !snapshot.online && snapshot.seen.Unix() > 0 && !snapshot.seen.After(time.Now()) {
			out.Seen = &snapshot.seen
		}
	}
	return out, nil
}
func (w *waInstance) InboxBusiness(ctx context.Context, number string) (InboxBusiness, error) {
	var out InboxBusiness
	client, err := w.blockClient()
	if err != nil {
		return out, err
	}
	jid, err := recipientJID(number)
	if err != nil {
		return out, err
	}
	p, err := client.GetBusinessProfile(ctx, jid)
	if err != nil || p == nil {
		return out, err
	}
	out.Address, out.Email, out.Hours, out.Zone = p.Address, p.Email, p.BusinessHours, p.BusinessHoursTimeZone
	for _, cat := range p.Categories {
		if cat.Name != "" {
			out.Categories = append(out.Categories, cat.Name)
		}
	}
	return out, nil
}

func inboxExpiry(days int) (time.Duration, error) {
	switch days {
	case 0, 1, 7, 90:
		return time.Duration(days) * 24 * time.Hour, nil
	}
	return 0, errors.New("durasi pesan sementara tidak valid")
}
func (w *waInstance) SetInboxExpiry(ctx context.Context, sender string, days int) error {
	interval, err := inboxExpiry(days)
	if err != nil {
		return err
	}
	client, err := w.blockClient()
	if err != nil {
		return err
	}
	jid, err := recipientJID(sender)
	if err != nil {
		return err
	}
	if jid.Server == types.GroupServer {
		g, err := client.GetGroupInfo(ctx, jid)
		if err != nil {
			return err
		}
		if g == nil || !botIsAdminOf(client, g) {
			return errors.New("hanya admin grup yang dapat mengubah durasi")
		}
	}
	now := time.Now()
	if err := client.SetDisappearingTimer(ctx, jid, interval, now); err != nil {
		return err
	}
	return RecordInboxExpiry(w.agentID, sender, uint32(interval/time.Second), now.Unix())
}

func deleteForMePatch(target types.JID, row models.ChatHistory) (appstate.PatchInfo, error) {
	// The same message key is used for star and delete-for-me, including group authors.
	if row.CreatedAt.IsZero() || (row.Message != "" && row.Reply != "") {
		return appstate.PatchInfo{}, errors.New("identitas pesan tidak lengkap")
	}
	patch, err := buildStarPatch(target, []models.ChatHistory{row}, false)
	if err != nil {
		return appstate.PatchInfo{}, err
	}
	m := &patch.Mutations[0]
	m.Index[0] = appstate.IndexDeleteMessageForMe
	m.Version = 3
	m.Value = &waSyncAction.SyncActionValue{DeleteMessageForMeAction: &waSyncAction.DeleteMessageForMeAction{
		DeleteMedia: proto.Bool(true), MessageTimestamp: proto.Int64(row.CreatedAt.Unix()),
	}}
	return patch, nil
}
func (w *waInstance) DeleteForMe(ctx context.Context, row models.ChatHistory) error {
	client, jid, err := w.inboxPatchTarget(ctx, row.Sender)
	if err != nil {
		return err
	}
	patch, err := deleteForMePatch(jid, row)
	if err != nil {
		return err
	}
	return client.SendAppState(ctx, patch)
}

var onDeleteForMe func(uint, string, string, bool)

func SetDeleteForMeHandler(h func(uint, string, string, bool)) { onDeleteForMe = h }
func (w *waInstance) handleDeleteForMe(client *whatsmeow.Client, event *events.DeleteForMe) {
	if client == nil || onDeleteForMe == nil || event.FromFullSync || event.Action == nil || event.MessageID == "" {
		return
	}
	sender := inboxPresenceSender(client, types.MessageSource{Chat: event.ChatJID})
	if sender != "" {
		onDeleteForMe(w.agentID, sender, event.MessageID, event.IsFromMe)
	}
}
