// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types"
)

type GroupAction struct {
	Group        string   `json:"group"`
	Action       string   `json:"action"`
	Value        string   `json:"value"`
	Enabled      *bool    `json:"enabled"`
	Participants []string `json:"participants"`
	Photo        []byte   `json:"photo"`
	AllowUnsaved bool     `json:"-"`
}
type GroupPerson struct {
	ID        string     `json:"id"`
	Name      string     `json:"name,omitempty"`
	Number    string     `json:"number,omitempty"`
	Self      bool       `json:"self,omitempty"`
	Owner     bool       `json:"owner,omitempty"`
	Admin     bool       `json:"admin,omitempty"`
	Requested *time.Time `json:"requested,omitempty"`
}
type GroupOverview struct {
	Group               string        `json:"group"`
	Name                string        `json:"name"`
	Topic               string        `json:"topic"`
	Locked              bool          `json:"locked"`
	Announce            bool          `json:"announce"`
	Approval            bool          `json:"approval"`
	Members             []GroupPerson `json:"members"`
	Requests            []GroupPerson `json:"requests"`
	RequestsUnavailable bool          `json:"requests_unavailable"`
}
type GroupResult struct {
	CanResetInvite bool   `json:"can_reset_invite,omitempty"`
	Group          string `json:"group"`
	Link           string `json:"link,omitempty"`
	Failed         int    `json:"failed,omitempty"`
}

var ErrGroupPermission = errors.New("Izin grup WhatsApp tidak mengizinkan tindakan ini. Muat ulang info grup.")
var ErrGroupAdmin = errors.New("Nomor ini harus menjadi admin grup.")
var ErrGroupInput = errors.New("Periksa data grup dan status anggota.")
var ErrGroupContact = errors.New("Kontak WhatsApp berubah. Muat ulang daftar dan pilih anggota lagi.")
var ErrGroupUpdate = errors.New("WhatsApp belum mengonfirmasi perubahan. Muat ulang grup sebelum mencoba lagi.")
var groupAddress = regexp.MustCompile(`^[0-9]{1,32}(-[0-9]{1,32})?@g\.us$`)

// The ChatLoop tenant-admin guard applies to all changes. Within WhatsApp,
// sharing a link follows Add other members, while revoking it is admin-only.
type GroupAccess struct {
	Admin         bool `json:"admin"`
	CanAddMembers bool `json:"can_add_members"`
	CanEditInfo   bool `json:"can_edit_info"`
}

func groupAccess(c *whatsmeow.Client, g *types.GroupInfo) GroupAccess {
	if c == nil || c.Store == nil || c.Store.ID == nil || g == nil || g.Suspended {
		return GroupAccess{}
	}
	for _, p := range g.Participants {
		if !sameParticipant(p, *c.Store.ID, c.Store.LID) {
			continue
		}
		admin := p.IsAdmin || p.IsSuperAdmin
		return GroupAccess{Admin: admin,
			CanAddMembers: admin || g.MemberAddMode == types.GroupMemberAddModeAllMember,
			CanEditInfo:   admin || !g.IsLocked,
		}
	}
	return GroupAccess{}
}

func (access GroupAccess) authorize(action string) error {
	switch action {
	case "add", "invite":
		if !access.CanAddMembers {
			return ErrGroupPermission
		}
	case "topic", "photo":
		if !access.CanEditInfo {
			return ErrGroupPermission
		}
	default:
		if !access.Admin {
			return ErrGroupAdmin
		}
	}
	return nil
}

func groupForAction(ctx context.Context, client *whatsmeow.Client, raw, action string) (*types.GroupInfo, error) {
	if !groupAddress.MatchString(raw) {
		return nil, ErrGroupInput
	}
	jid, err := types.ParseJID(raw)
	if err != nil {
		return nil, ErrGroupInput
	}
	g, err := client.GetGroupInfo(ctx, jid)
	if err != nil || g == nil || g.JID != jid {
		return nil, errors.New("Grup tidak dapat dimuat dari WhatsApp.")
	}
	if err := groupAccess(client, g).authorize(action); err != nil {
		return nil, err
	}
	return g, nil
}

func sameParticipant(p types.GroupParticipant, pn, lid types.JID) bool {
	for _, key := range []types.JID{p.JID, p.PhoneNumber, p.LID} {
		if key.IsEmpty() {
			continue
		}
		if !pn.IsEmpty() && key.ToNonAD() == pn.ToNonAD() || !lid.IsEmpty() && key.ToNonAD() == lid.ToNonAD() {
			return true
		}
	}
	return false
}

func groupPhone(ctx context.Context, client *whatsmeow.Client, p types.GroupParticipant) string {
	jid := p.PhoneNumber
	if jid.IsEmpty() {
		jid = p.JID
	}
	number, _ := phoneNumberForJID(ctx, client, jid)
	return number
}

func groupPerson(ctx context.Context, client *whatsmeow.Client, g *types.GroupInfo, p types.GroupParticipant, names map[string]string) GroupPerson {
	number := groupPhone(ctx, client, p)
	person := GroupPerson{ID: p.JID.String(), Name: p.DisplayName, Number: number, Admin: p.IsAdmin || p.IsSuperAdmin, Self: sameParticipant(p, *client.Store.ID, client.Store.LID), Owner: p.IsSuperAdmin || sameParticipant(p, g.OwnerPN, g.OwnerJID)}
	// Prefer the phone book even if WhatsApp identified this member by LID.
	if name := names[number]; name != "" {
		person.Name = GroupParticipantName(name, "")
		return person
	}
	if client.Store.Contacts != nil {
		jid := p.JID
		if !p.PhoneNumber.IsEmpty() {
			jid = p.PhoneNumber
		}
		info, e := client.Store.Contacts.GetContact(ctx, jid)
		if e == nil {
			for _, name := range []string{info.FullName, info.FirstName, info.PushName, info.BusinessName} {
				if strings.TrimSpace(name) != "" {
					person.Name = GroupParticipantName(name, "")
					break
				}
			}
		}
	}
	return person
}

// Read-only roster for an account that is a member, including non-admins.
func (w *waInstance) GroupRoster(ctx context.Context, raw string) (GroupOverview, error) {
	client, g, err := w.inboxMemberGroup(ctx, raw)
	if err != nil {
		return GroupOverview{}, err
	}
	w.rememberInboxGroup(g)
	names, _ := w.CachedContactNames(ctx)
	out := GroupOverview{Group: raw, Name: g.Name, Announce: g.IsAnnounce, Members: make([]GroupPerson, 0, len(g.Participants))}
	for _, p := range g.Participants {
		if ctx.Err() != nil {
			return GroupOverview{}, ErrGroupUpdate
		}
		member := groupPerson(ctx, client, g, p, names)
		member.ID = ""
		out.Members = append(out.Members, member)
	}
	return out, nil
}

func (w *waInstance) InboxGroupEditor(ctx context.Context, raw, shortcut string) (GroupOverview, error) {
	switch shortcut {
	case "", "add", "topic", "photo":
	default:
		return GroupOverview{}, ErrGroupInput
	}
	var out GroupOverview
	client, err := w.blockClient()
	if err != nil {
		return out, ErrGroupUpdate
	}
	g, err := groupForAction(ctx, client, raw, shortcut)
	if err != nil {
		return out, err
	}
	// The card only needs the topic or the numbers to omit from the contact
	// picker. Never fetch pending requests or admin details for shortcuts.
	if shortcut != "" {
		out = GroupOverview{Group: raw, Name: g.Name}
		if shortcut == "topic" {
			out.Topic = g.Topic
		}
		if shortcut == "add" {
			out.Members = make([]GroupPerson, 0, len(g.Participants))
			for _, p := range g.Participants {
				if ctx.Err() != nil {
					return GroupOverview{}, ErrGroupUpdate
				}
				if number := groupPhone(ctx, client, p); number != "" {
					out.Members = append(out.Members, GroupPerson{Number: number})
				}
			}
		}
		return out, nil
	}
	names, _ := w.CachedContactNames(ctx)
	out = GroupOverview{Group: raw, Name: g.Name, Topic: g.Topic, Locked: g.IsLocked, Announce: g.IsAnnounce, Approval: g.IsJoinApprovalRequired, Members: []GroupPerson{}, Requests: []GroupPerson{}}
	for _, p := range g.Participants {
		if ctx.Err() != nil {
			return GroupOverview{}, ErrGroupUpdate
		}
		out.Members = append(out.Members, groupPerson(ctx, client, g, p, names))
	}
	requests, err := client.GetGroupRequestParticipants(ctx, g.JID)
	if err != nil {
		out.RequestsUnavailable = true
		return out, nil
	}
	for _, r := range requests {
		person := groupPerson(ctx, client, g, types.GroupParticipant{JID: r.JID}, names)
		person.Requested = &r.RequestedAt
		out.Requests = append(out.Requests, person)
	}
	return out, nil
}

func groupPhones(values []string, self string) ([]types.JID, error) {
	if len(values) == 0 || len(values) > 256 {
		return nil, ErrGroupInput
	}
	result := make([]types.JID, 0, len(values))
	seen := map[string]bool{}
	for _, value := range values {
		if strings.Contains(value, "@") {
			return nil, ErrGroupInput
		}
		n := NormalizePhone(value)
		if ok, _ := ValidatePhoneForWA(n); !ok || n == self || IsWhatsAppServiceSender(n) {
			return nil, ErrGroupInput
		}
		if !seen[n] {
			result = append(result, types.NewJID(n, types.DefaultUserServer))
			seen[n] = true
		}
	}
	return result, nil
}

// Recheck the selected contacts and the current membership before sending a
// single WhatsApp request. A phone number typed into search cannot be added.
func (w *waInstance) groupContacts(ctx context.Context, client *whatsmeow.Client, a GroupAction, current []types.GroupParticipant) ([]types.JID, error) {
	values := a.Participants
	if a.Action == "add" && len(values) == 0 && a.Value != "" {
		values = []string{a.Value} // Previous clients supplied one saved contact.
	}
	numbers, err := groupPhones(values, w.Account())
	if err != nil {
		return nil, err
	}
	if a.AllowUnsaved {
		existing := make(map[string]bool, len(current))
		for _, member := range current {
			if phone := groupPhone(ctx, client, member); phone != "" {
				existing[phone] = true
			}
		}
		filtered := make([]types.JID, 0, len(numbers))
		for _, jid := range numbers {
			if !existing[jid.User] {
				filtered = append(filtered, jid)
			}
		}
		if len(filtered) == 0 {
			return nil, ErrGroupInput
		}
		return filtered, nil
	}
	names, err := w.CachedContactNames(ctx)
	if err != nil || names == nil {
		return nil, ErrGroupContact
	}
	for _, member := range current {
		delete(names, groupPhone(ctx, client, member))
	}
	for _, jid := range numbers {
		if names[jid.User] == "" {
			return nil, ErrGroupContact
		}
	}
	return numbers, nil
}

func groupAddResult(requested int, changed []types.GroupParticipant, err error) (int, error) {
	if err != nil || requested < 1 || len(changed) == 0 || len(changed) > requested {
		return 0, ErrGroupUpdate
	}
	failed := requested - len(changed)
	for _, p := range changed {
		if p.Error != 0 || p.AddRequest != nil {
			failed++
		}
	}
	return failed, nil
}

func matchGroupMemberKey(p types.GroupParticipant, key string) bool {
	if key == "" {
		return false
	}
	if key == p.JID.String() || (!p.PhoneNumber.IsEmpty() && key == p.PhoneNumber.String()) || (!p.LID.IsEmpty() && key == p.LID.String()) {
		return true
	}
	if !strings.Contains(key, "@") {
		norm := NormalizePhone(key)
		if norm != "" && (p.JID.User == norm || p.PhoneNumber.User == norm) {
			return true
		}
	}
	return false
}

func groupMemberChange(g *types.GroupInfo, action, key string, pn, lid types.JID) (types.JID, whatsmeow.ParticipantChange, error) {
	for _, p := range g.Participants {
		if !matchGroupMemberKey(p, key) || p.JID.IsEmpty() || p.IsSuperAdmin || sameParticipant(p, g.OwnerPN, g.OwnerJID) || sameParticipant(p, pn, lid) {
			continue
		}
		switch {
		case action == "remove":
			return p.JID, whatsmeow.ParticipantChangeRemove, nil
		case action == "promote" && !p.IsAdmin:
			return p.JID, whatsmeow.ParticipantChangePromote, nil
		case action == "demote" && p.IsAdmin:
			return p.JID, whatsmeow.ParticipantChangeDemote, nil
		}
	}
	return types.EmptyJID, "", ErrGroupInput
}
func confirmGroupChange(changed []types.GroupParticipant, err error) error {
	if err != nil || len(changed) != 1 || changed[0].Error != 0 || changed[0].AddRequest != nil {
		return errors.New("Perubahan anggota belum dikonfirmasi. Periksa izin dan privasi anggota.")
	}
	return nil
}
func validGroupName(name string) bool { return name != "" && utf8.RuneCountInString(name) <= 25 }
func (w *waInstance) ManageGroup(ctx context.Context, a GroupAction) (GroupResult, error) {
	var out GroupResult
	client, err := w.blockClient()
	if err != nil {
		return out, ErrGroupUpdate
	}
	value := strings.TrimSpace(a.Value)
	if a.Action == "leave" {
		// Explicitly leaving a group is available to any participant, via a tenant admin.
		if a.Value != a.Group || a.Enabled == nil || !*a.Enabled {
			return out, ErrGroupInput
		}
		current, g, e := w.inboxMemberGroup(ctx, a.Group)
		if e != nil || current != client {
			return out, ErrGroupUpdate
		}
		if err = client.LeaveGroup(ctx, g.JID); err != nil {
			return out, ErrGroupUpdate
		}
		if onGroupUpdate != nil {
			onGroupUpdate(w.agentID, GroupUpdate{Group: a.Group, Left: true, At: time.Now()})
		}
		return GroupResult{Group: a.Group}, nil
	}
	if a.Action == "create" {
		if !validGroupName(value) || a.Group != "" {
			return out, ErrGroupInput
		}
		members, err := w.groupContacts(ctx, client, a, nil)
		if err != nil {
			return out, err
		}
		g, err := client.CreateGroup(ctx, whatsmeow.ReqCreateGroup{Name: value, Participants: members})
		if err != nil || g == nil || g.JID.IsEmpty() {
			return out, ErrGroupUpdate
		}
		out.Group = g.JID.String()
		if g.Name == "" {
			g.Name = value
		}
		if g.GroupCreated.IsZero() {
			g.GroupCreated = time.Now()
		}
		w.rememberInboxGroup(g)
		for _, p := range g.Participants {
			if p.Error != 0 || p.AddRequest != nil {
				out.Failed++
			}
		}
	} else {
		// A cached card or an open dialog is never authorization for a write.
		g, err := groupForAction(ctx, client, a.Group, a.Action)
		if err != nil {
			return out, err
		}
		out.Group = a.Group
		jid := g.JID
		switch a.Action {
		case "invite", "reset_invite":
			out.Link, err = client.GetGroupInviteLink(ctx, jid, a.Action == "reset_invite")
			out.CanResetInvite = botIsAdminOf(client, g)
			if errors.Is(err, whatsmeow.ErrGroupInviteLinkUnauthorized) || errors.Is(err, whatsmeow.ErrNotInGroup) {
				return GroupResult{}, ErrGroupPermission
			}
		case "name":
			if !validGroupName(value) {
				return out, ErrGroupInput
			}
			err = client.SetGroupName(ctx, jid, value)
			if err == nil {
				w.rememberInboxGroup(&types.GroupInfo{JID: jid, GroupName: types.GroupName{Name: value}})
			}
		case "topic":
			if utf8.RuneCountInString(value) > 2048 {
				return out, ErrGroupInput
			}
			err = client.SetGroupTopic(ctx, jid, g.TopicID, "", value)
		case "photo":
			if !squarePhoto(a.Photo) {
				return out, ErrGroupInput
			}
			_, err = client.SetGroupPhoto(ctx, jid, a.Photo)
		case "locked", "announce", "approval":
			if a.Enabled == nil {
				return out, ErrGroupInput
			}
			switch a.Action {
			case "locked":
				err = client.SetGroupLocked(ctx, jid, *a.Enabled)
			case "announce":
				err = client.SetGroupAnnounce(ctx, jid, *a.Enabled)
			case "approval":
				err = client.SetGroupJoinApprovalMode(ctx, jid, *a.Enabled)
			}
		case "add":
			numbers, e := w.groupContacts(ctx, client, a, g.Participants)
			if e != nil {
				return out, e
			}
			changed, e := client.UpdateGroupParticipants(ctx, jid, numbers, whatsmeow.ParticipantChangeAdd)
			out.Failed, e = groupAddResult(len(numbers), changed, e)
			return out, e
		case "remove", "promote", "demote":
			target, action, e := groupMemberChange(g, a.Action, value, *client.Store.ID, client.Store.LID)
			if e != nil {
				return out, e
			}
			return out, confirmGroupChange(client.UpdateGroupParticipants(ctx, jid, []types.JID{target}, action))
		case "approve", "reject":
			pending, e := client.GetGroupRequestParticipants(ctx, jid)
			if e != nil {
				return out, ErrGroupUpdate
			}
			change := whatsmeow.ParticipantChangeApprove
			if a.Action == "reject" {
				change = whatsmeow.ParticipantChangeReject
			}
			for _, p := range pending {
				if !p.JID.IsEmpty() && (p.JID.String() == value || (!strings.Contains(value, "@") && p.JID.User == NormalizePhone(value))) {
					return out, confirmGroupChange(client.UpdateGroupRequestParticipants(ctx, jid, []types.JID{p.JID}, change))
				}
			}
			return out, ErrGroupInput
		default:
			return out, ErrGroupInput
		}
		if errors.Is(err, whatsmeow.ErrIQForbidden) || errors.Is(err, whatsmeow.ErrIQNotAuthorized) {
			return out, ErrGroupPermission
		}
		if err != nil {
			return out, ErrGroupUpdate
		}
	}
	return out, nil
}
