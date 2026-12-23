// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types"
)

var ErrMentionMember = errors.New("Periksa anggota grup dan pilih ulang nama yang disebut.")
var ErrInvite = errors.New("Undangan tidak valid, sudah diganti, atau kedaluwarsa.")
var ErrInviteCheck = errors.New("WhatsApp belum mengonfirmasi status grup. Periksa grup di WhatsApp sebelum mencoba lagi.")
var inviteCode = regexp.MustCompile("^[a-zA-Z0-9_-]{16,64}$")
var participantID = regexp.MustCompile("^[0-9]{1,32}@(s[.]whatsapp[.]net|lid)$")

func isMemberOf(g *types.GroupInfo, pn, lid types.JID) bool {
	for _, p := range g.Participants {
		if sameParticipant(p, pn, lid) {
			return true
		}
	}
	return false
}

// A summary and the mention picker both require a fresh membership check.
// Neither grants permission to edit the group.
func (w *waInstance) inboxMemberGroup(ctx context.Context, group string) (*whatsmeow.Client, *types.GroupInfo, error) {
	if !groupAddress.MatchString(group) {
		return nil, nil, ErrGroupInput
	}
	c, err := w.blockClient()
	if err != nil {
		return nil, nil, ErrWAOffline
	}
	jid, err := types.ParseJID(group)
	if err != nil {
		return nil, nil, ErrGroupInput
	}
	g, err := c.GetGroupInfo(ctx, jid)
	if err != nil || g == nil || g.JID != jid || c.Store.ID == nil || !isMemberOf(g, *c.Store.ID, c.Store.LID) {
		return nil, nil, ErrMentionMember
	}
	return c, g, nil
}

// Group chat participants are available to members, even without admin rights.
// Only use WhatsApp's primary JID. A hidden LID must never become a phone number.
func (w *waInstance) InboxMentionMembers(ctx context.Context, group string, targetIDs ...string) ([]GroupPerson, error) {
	c, g, err := w.inboxMemberGroup(ctx, group)
	if err != nil {
		return nil, err
	}
	// The picker needs the roster. At send time recheck the live group
	// but only look up names and LID mappings for the selected recipients.
	targets := make(map[string]bool, len(targetIDs))
	for _, id := range targetIDs {
		targets[id] = true
	}
	names, _ := w.CachedContactNames(ctx)
	members := make([]GroupPerson, 0, len(g.Participants))
	seenPhone := make(map[string]bool)
	for _, p := range g.Participants {
		if ctx.Err() != nil {
			return nil, ErrGroupUpdate
		}
		if len(targets) > 0 && !targets[p.JID.String()] {
			continue
		}
		if sameParticipant(p, *c.Store.ID, c.Store.LID) || !participantID.MatchString(p.JID.String()) {
			continue
		}
		person := groupPerson(ctx, c, g, p, names)
		// When WA includes both PN and LID, list the verified number once.
		// Never merge unverified LIDs or rewrite an explicitly selected ID.
		if len(targets) == 0 && person.Number != "" {
			if seenPhone[person.Number] {
				continue
			}
			seenPhone[person.Number] = true
		}
		members = append(members, person)
	}
	return members, nil
}

var visibleTag = regexp.MustCompile(`(^|[[:space:](\[{,;:])@([0-9]+)\b`)

// Only explicit, visible mentions are allowed. Resolve names for local history
// from the current group, never from labels supplied by the browser.
func ResolveInboxMentions(text string, ids []string, members []GroupPerson) (string, []string, error) {
	byID := make(map[string]GroupPerson, len(members))
	for _, p := range members {
		if !p.Self && participantID.MatchString(p.ID) {
			byID[p.ID] = p
		}
	}
	labels := map[string]string{}
	targets := []string{}
	seen := map[string]bool{}
	for _, id := range ids {
		if seen[id] {
			continue
		}
		p, ok := byID[id]
		if !ok {
			return "", nil, ErrMentionMember
		}
		user, _, _ := strings.Cut(id, "@")
		if _, exists := labels[user]; exists {
			return "", nil, ErrMentionMember
		}
		label := strings.Join(strings.Fields(p.Name), " ")
		if label == "" {
			label = p.Number
		}
		if label == "" {
			label = "Anggota"
		}
		labels[user] = label
		targets = append(targets, id)
		seen[id] = true
	}
	found := map[string]bool{}
	display := visibleTag.ReplaceAllStringFunc(text, func(token string) string {
		prefix, user, _ := strings.Cut(token, "@")
		if label, ok := labels[user]; ok {
			found[user] = true
			return prefix + "@" + label
		}
		return token
	})
	if len(targets) == 0 || len(found) != len(targets) {
		return "", nil, ErrMentionMember
	}
	return display, targets, nil
}

type GroupInvitation struct {
	Group    string `json:"group"`
	Name     string `json:"name"`
	Topic    string `json:"topic,omitempty"`
	Count    int    `json:"count,omitempty"`
	Approval bool   `json:"approval,omitempty"`
	State    string `json:"state"`
}

type inviteClient interface {
	GetGroupInfoFromLink(context.Context, string) (*types.GroupInfo, error)
	JoinGroupWithLink(context.Context, string) (types.JID, error)
	GetGroupInfo(context.Context, types.JID) (*types.GroupInfo, error)
}

func inspectInvitation(ctx context.Context, c inviteClient, code, expected string, pn, lid types.JID) (GroupInvitation, *types.GroupInfo, error) {
	var out GroupInvitation
	if !inviteCode.MatchString(code) || expected != "" && !groupAddress.MatchString(expected) {
		return out, nil, ErrInvite
	}
	g, err := c.GetGroupInfoFromLink(ctx, code)
	if errors.Is(err, whatsmeow.ErrInviteLinkRevoked) || errors.Is(err, whatsmeow.ErrInviteLinkInvalid) {
		return out, nil, ErrInvite
	}
	if err != nil || g == nil || !groupAddress.MatchString(g.JID.String()) {
		return out, nil, ErrInviteCheck
	}
	if expected != "" && expected != g.JID.String() {
		return out, nil, ErrInvite
	}
	out = GroupInvitation{Group: g.JID.String(), Name: g.Name, Topic: g.Topic, Approval: g.IsJoinApprovalRequired, Count: max(g.ParticipantCount, len(g.Participants)), State: "preview"}
	if isMemberOf(g, pn, lid) {
		out.State = "member"
		return out, g, nil
	}
	if expected == "" {
		return out, nil, nil
	}
	// Only a second, explicitly confirmed call may join. Re-resolve the code
	// above so the displayed group and the target cannot diverge.
	joined, err := c.JoinGroupWithLink(ctx, code)
	if err != nil || joined != g.JID {
		return GroupInvitation{}, nil, ErrInviteCheck
	}
	// The library returns a JID for a pending request too. Never create a chat
	// until WhatsApp shows this account as an actual participant.
	current, err := c.GetGroupInfo(ctx, joined)
	if err == nil && current != nil && current.JID == joined && isMemberOf(current, pn, lid) {
		out.State = "joined"
		out.Name = current.Name
		return out, current, nil
	}
	if out.Approval {
		out.State = "requested"
	} else {
		out.State = "unconfirmed"
	}
	return out, nil, nil
}

func (w *waInstance) InboxInvitation(ctx context.Context, code, expected string) (GroupInvitation, error) {
	c, err := w.blockClient()
	if err != nil || c.Store.ID == nil {
		return GroupInvitation{}, ErrWAOffline
	}
	result, g, err := inspectInvitation(ctx, c, code, expected, *c.Store.ID, c.Store.LID)
	if err == nil && g != nil && expected != "" {
		if g.GroupCreated.IsZero() {
			g.GroupCreated = time.Now()
		}
		w.rememberInboxGroup(g)
	}
	return result, err
}

var groupInviteURLPattern = regexp.MustCompile(`^(?:https?://)?(?:www\.)?chat\.whatsapp\.com/([a-zA-Z0-9_-]{16,64})/?(?:\?[^ #]*)?$`)

func ExtractGroupInviteCode(raw string) string {
	raw = strings.TrimSpace(raw)
	if m := groupInviteURLPattern.FindStringSubmatch(raw); m != nil {
		return m[1]
	}
	if inviteCode.MatchString(raw) {
		return raw
	}
	return ""
}

// JoinGroupInviteCode previews or joins a WhatsApp group using a raw invite code or link.
func (w *waInstance) JoinGroupInviteCode(ctx context.Context, raw string, previewOnly bool) (GroupInvitation, error) {
	code := ExtractGroupInviteCode(raw)
	if code == "" {
		return GroupInvitation{}, ErrInvite
	}
	preview, err := w.InboxInvitation(ctx, code, "")
	if err != nil || previewOnly || preview.State == "member" {
		return preview, err
	}
	return w.InboxInvitation(ctx, code, preview.Group)
}
