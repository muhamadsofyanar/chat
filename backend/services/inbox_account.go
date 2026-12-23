// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"bytes"
	"context"
	"errors"
	"image/jpeg"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/appstate"
	"go.mau.fi/whatsmeow/types"
)

// This is the selected linked account, never the dashboard user's profile.
type AccountOverview struct {
	Name    string                          `json:"name"`
	Number  string                          `json:"number"`
	Privacy map[string]types.PrivacySetting `json:"privacy,omitempty"`
}

func (w *waInstance) AccountOverview(ctx context.Context) (AccountOverview, error) {
	c, e := w.blockClient()
	if e != nil {
		return AccountOverview{}, e
	}
	out := AccountOverview{Name: c.Store.PushName, Number: w.Account()}
	if p, err := c.TryFetchPrivacySettings(ctx, true); err == nil && p != nil {
		out.Privacy = map[string]types.PrivacySetting{"last": p.LastSeen, "online": p.Online, "photo": p.Profile, "about": p.Status, "read": p.ReadReceipts, "groups": p.GroupAdd, "calls": p.CallAdd}
	}
	return out, nil
}

func squarePhoto(photo []byte) bool {
	if len(photo) > 1024*1024 {
		return false
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(photo))
	if err != nil || cfg.Width != cfg.Height || cfg.Width < 192 || cfg.Width > 1024 {
		return false
	}
	_, err = jpeg.Decode(bytes.NewReader(photo))
	return err == nil
}

func (w *waInstance) UpdateAccount(ctx context.Context, action, name string, photo []byte) error {
	c, e := w.blockClient()
	if e != nil {
		return e
	}
	name = strings.TrimSpace(name)
	switch action {
	case "name":
		if name == "" || utf8.RuneCountInString(name) > 25 || strings.IndexFunc(name, unicode.IsControl) >= 0 {
			return ErrGroupInput
		}
		return c.SendAppState(ctx, appstate.BuildSettingPushName(name))
	case "photo":
		if !squarePhoto(photo) {
			return ErrGroupInput
		}
		// An empty target is the current account's own avatar.
		_, e = c.SetGroupPhoto(ctx, types.EmptyJID, photo)
		return e
	}
	return ErrGroupInput
}

type InboxChannel struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	About     string `json:"about,omitempty"`
	Count     int    `json:"count"`
	Following bool   `json:"following"`
	Managed   bool   `json:"managed"`
	Link      string `json:"link,omitempty"`
}
type ChannelPost struct {
	Downloadable bool      `json:"downloadable,omitempty"`
	ID           int       `json:"id"`
	At           time.Time `json:"at"`
	Text         string    `json:"text"`
	Kind         string    `json:"kind,omitempty"`
}
type ChannelPage struct {
	Live    bool           `json:"live,omitempty"`
	List    []InboxChannel `json:"list,omitempty"`
	Channel *InboxChannel  `json:"channel,omitempty"`
	Posts   []ChannelPost  `json:"posts,omitempty"`
}

var channelID = regexp.MustCompile(`^[0-9]{5,32}@newsletter$`)
var invitePath = regexp.MustCompile(`^(?:https://(?:www\.)?whatsapp\.com/channel/)?([a-zA-Z0-9_-]{8,80})/?(?:\?[^ #]*)?$`)
var ErrChannel = errors.New("Saluran belum tersedia")

func channelView(n *types.NewsletterMetadata) InboxChannel {
	t := n.ThreadMeta
	out := InboxChannel{ID: n.ID.String(), Name: t.Name.Text, Count: t.SubscriberCount, About: t.Description.Text}
	if n.ViewerMeta != nil {
		role := n.ViewerMeta.Role
		out.Managed = role == types.NewsletterRoleOwner || role == types.NewsletterRoleAdmin
		out.Following = out.Managed || role == types.NewsletterRoleSubscriber
	}
	if code := invitePath.FindStringSubmatch(t.InviteCode); code != nil {
		out.Link = "https://whatsapp.com/channel/" + code[1]
	}
	return out
}

// Keep channels out of Inbox, CRM, customer unread counts and AI.
func (w *waInstance) Channels(ctx context.Context, action, id, link string) (ChannelPage, error) {
	var out ChannelPage
	c, e := w.blockClient()
	if e != nil {
		return out, e
	}
	if action == "search" {
		return searchChannels(ctx, c, link)
	}
	if action == "list" {
		subs, err := c.GetSubscribedNewsletters(ctx)
		if err != nil {
			return out, err
		}
		for _, n := range subs {
			if n == nil || !channelID.MatchString(n.ID.String()) {
				continue
			}
			ch := channelView(n)
			ch.Following = true
			out.List = append(out.List, ch)
		}
		sort.Slice(out.List, func(i, j int) bool { return out.List[i].Name < out.List[j].Name })
		return out, nil
	}
	if action == "preview" || action == "follow" {
		m := invitePath.FindStringSubmatch(strings.TrimSpace(link))
		if m == nil {
			return out, ErrChannel
		}
		n, err := c.GetNewsletterInfoWithInvite(ctx, m[1])
		if err != nil || n == nil || !channelID.MatchString(n.ID.String()) {
			return out, ErrChannel
		}
		ch := channelView(n)
		subs, err := c.GetSubscribedNewsletters(ctx)
		if err != nil {
			return out, err
		}
		for _, sub := range subs {
			if sub != nil && sub.ID == n.ID {
				ch.Managed = channelView(sub).Managed
				ch.Following = true
				break
			}
		}
		if action == "follow" {
			if ch.ID != id || ch.Following {
				return out, ErrChannel
			}
			if e = c.FollowNewsletter(ctx, n.ID); e != nil {
				return out, e
			}
			ch.Following = true
		}
		out.Channel = &ch
		return out, nil
	}
	if !channelID.MatchString(id) || (action != "posts" && action != "unfollow") {
		return out, ErrChannel
	}
	jid, channel, err := followedChannel(ctx, c, id)
	if err != nil {
		return out, err
	}
	out.Channel = channel
	if action == "unfollow" {
		if out.Channel.Managed {
			return out, ErrChannel
		}
		if e = c.UnfollowNewsletter(ctx, jid); e != nil {
			return out, e
		}
		out.Channel.Following = false
		return out, nil
	}
	posts, err := c.GetNewsletterMessages(ctx, jid, &whatsmeow.GetNewsletterMessagesParams{Count: 30})
	if err != nil {
		return out, err
	}
	out.Live = w.channels.renew(ctx, c, jid)
	for _, p := range posts {
		if p == nil || p.Message == nil {
			continue
		}
		body, kind, _, _, _, _ := historicalMessageContent(p.Message)
		if body == "" && kind == "" {
			continue
		}
		_, ext := channelFile(p.Message)
		out.Posts = append(out.Posts, ChannelPost{Downloadable: ext != "", ID: int(p.MessageServerID), At: p.Timestamp, Text: body, Kind: kind})
	}
	sort.Slice(out.Posts, func(i, j int) bool { return out.Posts[i].At.After(out.Posts[j].At) })
	return out, nil
}
