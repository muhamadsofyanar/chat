// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"errors"
	"fmt"
	"time"

	waProto "go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"
)

var ErrWAOffline = errors.New("nomor WhatsApp sedang tidak tersambung")
var ErrWARestricted = errors.New("WhatsApp sedang membatasi pengiriman dari nomor ini")

// Outbound carries one message, prepared once for a campaign or on demand for
// an API call. Only the gateway owns the identifier passed to SendOutbound.
type Outbound struct {
	Interactive                *InteractiveReply
	Poll                       *InboxPoll
	Location                   *InboxLocation
	Mentions                   []string
	PreviewLink                string `json:"-"`
	ForwardID                  string
	To, Type, Text, ReplyTo    string
	ContactName, ContactNumber string
	Media                      *PreparedMedia
	Bytes                      []byte
	MIME, Filename             string
	Audio                      AudioMediaOptions
	ViewOnce                   bool
	Campaign                   bool
	Account                    string
	Card                       *InboxContactCard
	Quote                      *waProto.ContextInfo
	Footer                     string
	Buttons                    []ReplyButton
	Automatic, Immediate       bool
	Delay                      time.Duration
	BeforeSend                 func() error `json:"-"`
}

func (w *waInstance) NewOutboundID() (string, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if !w.readyLocked() || !w.client.IsConnected() || !w.client.IsLoggedIn() {
		return "", ErrWAOffline
	}
	return w.client.GenerateMessageID(), nil
}

func (m Outbound) payload(jid types.JID) (*waProto.Message, error) {
	if err := m.validateViewOnce(); err != nil {
		return nil, err
	}
	if m.ForwardID != "" {
		if m.ViewOnce || m.Quote != nil || m.ReplyTo != "" {
			return nil, errors.New("pesan tidak dapat diteruskan")
		}
		m.Quote = &waProto.ContextInfo{IsForwarded: proto.Bool(true), ForwardingScore: proto.Uint32(1)}
	}
	switch m.Type {
	case "poll", "location":
		return m.richPayload()
	case "interactive":
		native, err := m.Interactive.payload()
		if err != nil && m.Text != "" {
			return textMessage(jid, m.Text, ""), nil
		}
		return native, err
	case "buttons":
		return replyButtonsMessage(m.Text, m.Footer, m.Buttons)
	case "", "text":
		if len(m.Mentions) > 0 {
			if jid.Server != types.GroupServer || m.ForwardID != "" {
				return nil, ErrMentionMember
			}
			if m.Quote == nil {
				m.Quote = &waProto.ContextInfo{}
			} else {
				m.Quote = proto.Clone(m.Quote).(*waProto.ContextInfo)
			}
			m.Quote.MentionedJID = m.Mentions
		}
		if m.Quote != nil {
			return &waProto.Message{ExtendedTextMessage: &waProto.ExtendedTextMessage{Text: proto.String(m.Text), ContextInfo: m.Quote}}, nil
		}
		return textMessage(jid, m.Text, m.ReplyTo), nil
	case "contact":
		if m.Card != nil {
			card := *m.Card
			if err := card.Normalize(); err != nil {
				return nil, err
			}
			return card.message(m.Quote), nil
		}
		number := NormalizePhone(m.ContactNumber)
		if valid, reason := ValidatePhoneForWA(number); !valid {
			return nil, fmt.Errorf("nomor kartu kontak tidak valid: %s", reason)
		}
		name := m.ContactName
		if name == "" {
			name = number
		}
		return contactMessage(m.Text, name, number), nil
	case "image", "video", "document", "audio", "sticker":
		if m.Media == nil || m.Media.mediaType != m.Type {
			return nil, errors.New("lampiran belum tersedia")
		}
		msg := m.Media.message(m.Text)
		quote := m.Quote
		if quote == nil && m.ReplyTo != "" {
			quote = &waProto.ContextInfo{StanzaID: proto.String(m.ReplyTo), Participant: proto.String(jid.ToNonAD().String())}
		}
		if quote != nil {
			switch m.Type {
			case "sticker":
				msg.StickerMessage.ContextInfo = quote
			case "image":
				msg.ImageMessage.ContextInfo = quote
			case "video":
				msg.VideoMessage.ContextInfo = quote
			case "document":
				msg.DocumentMessage.ContextInfo = quote
			case "audio":
				msg.AudioMessage.ContextInfo = quote
			}
		}
		if m.ViewOnce {
			if m.Type == "image" {
				msg.ImageMessage.ViewOnce = proto.Bool(true)
			} else {
				msg.VideoMessage.ViewOnce = proto.Bool(true)
			}
			return &waProto.Message{ViewOnceMessageV2: &waProto.FutureProofMessage{Message: msg}}, nil
		}
		return msg, nil
	default:
		return nil, errors.New("tipe pesan tidak didukung")
	}
}

func (m Outbound) validateViewOnce() error {
	if m.ViewOnce && m.Type != "image" && m.Type != "video" {
		return errors.New("sekali lihat hanya untuk foto dan video")
	}
	return nil
}

func (m Outbound) allowed() error {
	if err := m.validateViewOnce(); err != nil {
		return err
	}
	if m.Automatic && !AutomaticRecipientAllowed(m.To) {
		return errors.New("penerima berada di luar cakupan uji balasan otomatis")
	}
	if m.BeforeSend != nil {
		return m.BeforeSend()
	}
	return nil
}

// The boolean distinguishes a preparation error (nothing went on the wire)
// from a lost acknowledgement. An error after submission is not a safe retry.
func (w *waInstance) SendOutbound(ctx context.Context, id string, m Outbound) (bool, error) {
	if id == "" {
		return false, errors.New("ID pengiriman kosong")
	}
	to, err := recipientJID(m.To)
	if err != nil {
		return false, err
	}
	if err = w.CheckOutbound(m.To, m.Campaign); err != nil {
		return false, err
	}
	if err = m.allowed(); err != nil {
		return false, err
	}
	w.mu.Lock()
	client, ready, account := w.client, w.readyLocked(), w.account
	w.mu.Unlock()
	if m.Account != "" && m.Account != account {
		return false, ErrWAAccountChanged
	}
	if !ready || !client.IsConnected() || !client.IsLoggedIn() {
		return false, ErrWAOffline
	}
	if m.Media == nil && len(m.Bytes) > 0 {
		m.Media, err = w.PrepareMedia(m.Type, m.MIME, m.Filename, m.Bytes, m.Audio)
		if err != nil {
			return false, err
		}
	}
	if m.Type == "interactive" {
		if err = w.prepareCards(ctx, &m); err != nil {
			return false, err
		}
	}
	payload, err := m.payload(to)
	if err != nil {
		return false, err
	}
	if (m.Type == "" || m.Type == "text") && m.PreviewLink != "" {
		attachInboxLink(ctx, w.agentID, payload, m.PreviewLink)
	}
	timeout := interactiveWASendTimeout
	if m.Media != nil {
		timeout = mediaWASendTimeout
	}
	delay := max(0, min(m.Delay, 60*time.Second))
	if !m.Automatic && !m.Immediate && (m.Type == "text" || m.Type == "") {
		delay = humanDelay(m.Text)
	}
	ctx, cancel := context.WithTimeout(ctx, timeout+delay)
	defer cancel()
	if delay > 0 {
		_ = client.SendPresence(ctx, types.PresenceAvailable)
		target := chatPresenceTarget(ctx, client, to)
		_ = client.SendChatPresence(ctx, target, types.ChatPresenceComposing, types.ChatPresenceMediaText)
		err = waitWASendDelay(ctx, delay)
		_ = client.SendChatPresence(ctx, target, types.ChatPresencePaused, types.ChatPresenceMediaText)
		if err != nil {
			return false, err
		}
	}
	// Check again after upload/typing, including account replacement.
	if err = w.CheckOutbound(m.To, m.Campaign); err != nil {
		return false, err
	}
	if err = m.allowed(); err != nil {
		return false, err
	}
	w.mu.Lock()
	current := w.readyLocked() && w.client == client && w.account == account
	w.mu.Unlock()
	if !current || !client.IsConnected() || !client.IsLoggedIn() {
		return false, ErrWAOffline
	}
	if ctx.Err() != nil {
		return false, ctx.Err()
	}
	if to.Server == types.GroupServer {
		currentClient, g, e := w.inboxMemberGroup(ctx, to.String())
		if e != nil {
			return false, e
		}
		if currentClient != client {
			return false, ErrWAAccountChanged
		}
		if reason := groupWriteReason(g, botIsAdminOf(client, g)); reason != "" {
			return false, errors.New(reason)
		}
	}
	extra := chatSendOptions(to, id)
	if payload.GetInteractiveMessage() != nil {
		nodes := nativeFlowBizNodes()
		if m.Interactive != nil && m.Interactive.Kind == "location" {
			nodes = nativeFlowNodes("send_location", "2")
		}
		extra.AdditionalNodes = &nodes
	}
	if m.Automatic {
		rememberAutomaticReply(w.agentID, id)
	}
	_, err = w.sendChatPayload(ctx, client, to, payload, extra)
	return true, normalizeWASendError(err, timeout)
}
