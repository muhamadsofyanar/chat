// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"strings"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
)

// A creator is not necessarily the person who added this account. A join
// via a link has no such actor, even if the group has a known creator.
func joinedGroupActor(e *events.JoinedGroup) string {
	if e.Reason != "invite" {
		for _, id := range []*types.JID{e.SenderPN, e.Sender} {
			if id != nil && participantID.MatchString(id.ToNonAD().String()) {
				return id.ToNonAD().String()
			}
		}
	}
	return ""
}

// Do not include the roster, pending requests or an invite link in this view.
type InboxGroupIntro struct {
	Left        bool       `json:"left,omitempty"`
	SendBlocked string     `json:"send_blocked,omitempty"`
	Group       string     `json:"group"`
	Name        string     `json:"name"`
	Topic       string     `json:"topic,omitempty"`
	Count       int        `json:"count"`
	Contacts    *int       `json:"contacts,omitempty"`
	Created     *time.Time `json:"created_at,omitempty"`
	Creator     string     `json:"creator,omitempty"`
	AddedBy     string     `json:"added_by,omitempty"`
	GroupAccess
}

func (w *waInstance) InboxGroupIntro(ctx context.Context, group, addedBy string) (InboxGroupIntro, error) {
	c, g, err := w.inboxMemberGroup(ctx, group)
	if err != nil {
		return InboxGroupIntro{}, err
	}
	names, _ := w.CachedContactNames(ctx)
	out := groupIntro(ctx, c, g, names, addedBy)
	return out, ctx.Err()
}

func groupIntro(ctx context.Context, c *whatsmeow.Client, g *types.GroupInfo, names map[string]string, addedBy string) InboxGroupIntro {
	out := InboxGroupIntro{Group: g.JID.String(), Name: g.Name, Topic: g.Topic, GroupAccess: groupAccess(c, g), Count: max(g.ParticipantCount, len(g.Participants))}
	out.SendBlocked = groupWriteReason(g, out.Admin)
	if g.GroupCreated.Unix() > 0 {
		out.Created = &g.GroupCreated
	}
	added, _ := types.ParseJID(addedBy)
	contacts := 0
	for _, p := range g.Participants {
		if ctx.Err() != nil {
			break
		}
		if !sameParticipant(p, *c.Store.ID, c.Store.LID) && names != nil && names[groupPhone(ctx, c, p)] != "" {
			contacts++
		}
	}
	// A missing address book or an incomplete roster cannot prove zero.
	if names != nil && out.Count == len(g.Participants) {
		out.Contacts = &contacts
	}
	actor := func(primary, alternate types.JID) string {
		if primary.IsEmpty() && alternate.IsEmpty() {
			return ""
		}
		p := types.GroupParticipant{JID: primary, PhoneNumber: alternate}
		for _, member := range g.Participants {
			if sameParticipant(member, primary, alternate) {
				p = member
				break
			}
		}
		if sameParticipant(p, *c.Store.ID, c.Store.LID) {
			return "Anda"
		}
		person := groupPerson(ctx, c, g, p, names)
		return GroupParticipantName(person.Name, person.Number)
	}
	out.Creator = actor(g.OwnerJID, g.OwnerPN)
	if participantID.MatchString(addedBy) {
		if name := actor(added, types.EmptyJID); name != "Anda" {
			out.AddedBy = name
		}
	}
	return out
}

// Resolve only tokens present on this page using the linked device. In
// particular, older messages can contain the device's own @LID as plain text.
// Keep the stored stanza intact for quotes, forwarding and sync.
type InboxGroupDisplay struct {
	client *whatsmeow.Client
	cache  map[string]string
}

func (w *waInstance) GroupDisplay() *InboxGroupDisplay {
	w.mu.Lock()
	defer w.mu.Unlock()
	return &InboxGroupDisplay{client: w.client, cache: map[string]string{}}
}

func (d *InboxGroupDisplay) ParticipantPhone(ctx context.Context, raw string) string {
	jid, err := types.ParseJID(raw)
	if err != nil {
		return ""
	}
	number, _ := phoneNumberForJID(ctx, d.client, jid)
	return number
}

func (d *InboxGroupDisplay) mentionName(ctx context.Context, key string) string {
	c := d.client
	if c == nil || c.Store == nil || c.Store.ID == nil {
		return ""
	}
	if key == c.Store.ID.User || key == c.Store.LID.User {
		if name := strings.TrimSpace(c.Store.PushName); name != "" {
			return GroupParticipantName(name, "")
		}
		return "Anda"
	}
	if c.Store.Contacts == nil {
		return ""
	}
	// Exact address book hits only. Never format an unknown LID as a phone.
	lid := types.NewJID(key, types.HiddenUserServer)
	ids := []types.JID{lid, types.NewJID(key, types.DefaultUserServer)}
	if c.Store.LIDs != nil {
		if pn, err := c.Store.LIDs.GetPNForLID(ctx, lid); err == nil && !pn.IsEmpty() {
			ids = append(ids, pn)
		}
	}
	for _, id := range ids {
		if info, err := c.Store.Contacts.GetContact(ctx, id); err == nil {
			if name := savedContactName(info); name != "" {
				return GroupParticipantName(name, "")
			}
		}
	}
	return ""
}

func (d *InboxGroupDisplay) Mentions(ctx context.Context, text string) map[string]string {
	if !strings.Contains(text, "@") {
		return nil
	}
	var names map[string]string
	for _, match := range visibleTag.FindAllStringSubmatch(text, 128) {
		key := match[2]
		if len(key) > 32 || ctx.Err() != nil {
			continue
		}
		name, ok := d.cache[key]
		if !ok && len(d.cache) < 256 {
			name = strings.Join(strings.Fields(d.mentionName(ctx, key)), " ")
			d.cache[key] = name
		}
		if name != "" {
			if names == nil {
				names = map[string]string{}
			}
			names[key] = name
		}
	}
	return names
}

func (d *InboxGroupDisplay) Preview(ctx context.Context, text string) string {
	labels := d.Mentions(ctx, text)
	if len(labels) == 0 {
		return text
	}
	return visibleTag.ReplaceAllStringFunc(text, func(token string) string {
		prefix, user, _ := strings.Cut(token, "@")
		if label := labels[user]; label != "" {
			return prefix + "@" + label
		}
		return token
	})
}
