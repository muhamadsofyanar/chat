// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"errors"
	"strings"
	"time"

	"go.mau.fi/whatsmeow/proto/waCommon"
	wa "go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"google.golang.org/protobuf/proto"
	"wa-assistant/backend/models"
)

type MessageEdit struct {
	Sender, ID, Text, Participant, ParticipantAlt string
	FromMe                                        bool
	At                                            time.Time
}

var onMessageEdit func(uint, MessageEdit) error

func SetMessageEditHandler(handler func(uint, MessageEdit) error) { onMessageEdit = handler }

// Edits are mutations of existing stanzas, never a fresh customer turn.
func parseTextEdit(v *events.Message, sender string) (MessageEdit, bool) {
	p := unwrapHistoryMessage(v.Message).GetProtocolMessage()
	if p.GetType() != wa.ProtocolMessage_MESSAGE_EDIT {
		p = unwrapHistoryMessage(v.RawMessage).GetProtocolMessage()
	}
	if p.GetType() != wa.ProtocolMessage_MESSAGE_EDIT {
		return MessageEdit{}, v.IsEdit || v.Info.Edit == types.EditAttributeMessageEdit
	}
	key := p.GetKey()
	body := p.GetEditedMessage()
	text := body.GetConversation()
	if text == "" {
		text = body.GetExtendedTextMessage().GetText()
	}
	if sender == "" || strings.TrimSpace(text) == "" || key.GetID() == "" || viewOnceLabel(body, false) != "" {
		return MessageEdit{}, true
	}
	if remote := key.GetRemoteJID(); remote != "" && NormalizeInboxSender(remote) != sender && remote != v.Info.Chat.ToNonAD().String() && remote != v.Info.SenderAlt.ToNonAD().String() && remote != v.Info.RecipientAlt.ToNonAD().String() {
		return MessageEdit{}, true
	}
	at := time.UnixMilli(p.GetTimestampMS())
	if !validPinTime(at) {
		at = v.Info.Timestamp
	}
	if !validPinTime(at) || at.After(time.Now().Add(5*time.Minute)) {
		return MessageEdit{}, true
	}
	return MessageEdit{Sender: sender, ID: key.GetID(), Text: text, FromMe: v.Info.IsFromMe, At: at, Participant: v.Info.Sender.ToNonAD().String(), ParticipantAlt: v.Info.SenderAlt.ToNonAD().String()}, true
}

func (w *waInstance) handleTextEdit(v *events.Message) bool {
	if !v.IsEdit && v.Info.Edit != types.EditAttributeMessageEdit && v.Message.GetEditedMessage() == nil && v.Message.GetProtocolMessage().GetType() != wa.ProtocolMessage_MESSAGE_EDIT {
		return false
	}
	sender := w.callSender(v.Info.Chat)
	if sender == "" && !v.Info.IsGroup {
		if v.Info.IsFromMe {
			sender = w.callSender(v.Info.RecipientAlt)
		} else {
			sender = w.callSender(v.Info.SenderAlt)
		}
	}
	change, handled := parseTextEdit(v, sender)
	if change.ID != "" && onMessageEdit != nil {
		_ = onMessageEdit(w.agentID, change)
	}
	return handled
}

func (w *waInstance) EditInboxText(ctx context.Context, row models.ChatHistory, text string) (time.Time, error) {
	client, chat, err := w.inboxPatchTarget(ctx, row.Sender)
	if err != nil {
		return time.Time{}, err
	}
	body := &wa.Message{Conversation: proto.String(text)}
	link := FirstInboxLink(text)
	if !row.LinkPreviewDisabled || link != FirstInboxLink(row.Reply) {
		attachInboxLink(ctx, w.agentID, body, link)
	}
	edit := client.BuildEdit(chat, row.WAMsgID, body)
	at := time.UnixMilli(edit.GetEditedMessage().GetMessage().GetProtocolMessage().GetTimestampMS())
	ctx, cancel := context.WithTimeout(ctx, interactiveWASendTimeout)
	defer cancel()
	_, err = client.SendMessage(ctx, chat, edit)
	return at, normalizeWASendError(err, interactiveWASendTimeout)
}

func inboxPinPayload(target types.JID, row models.ChatHistory, seconds uint32, now time.Time) (*wa.Message, error) {
	if seconds != 0 && seconds != 86400 && seconds != 7*86400 && seconds != 30*86400 {
		return nil, errors.New("durasi sematan tidak valid")
	}
	if row.WAMsgID == "" || row.Revoked || row.MediaType == MediaViewOnce || row.MediaType == "call" || row.MediaType == "system" {
		return nil, errors.New("pesan tidak tersedia")
	}
	own := IsOutgoingHistoryMessage(row)
	key := &waCommon.MessageKey{RemoteJID: proto.String(target.ToNonAD().String()), FromMe: proto.Bool(own), ID: proto.String(row.WAMsgID)}
	if !own && target.Server == types.GroupServer {
		participant, err := types.ParseJID(row.ParticipantJID)
		if err != nil || participant.IsEmpty() || (participant.Server != types.DefaultUserServer && participant.Server != types.HiddenUserServer) {
			return nil, errors.New("identitas anggota grup tidak tersedia")
		}
		key.Participant = proto.String(participant.ToNonAD().String())
	}
	kind := wa.PinInChatMessage_PIN_FOR_ALL
	if seconds == 0 {
		kind = wa.PinInChatMessage_UNPIN_FOR_ALL
	}
	return &wa.Message{PinInChatMessage: &wa.PinInChatMessage{Key: key, Type: kind.Enum(), SenderTimestampMS: proto.Int64(now.UnixMilli())}, MessageContextInfo: &wa.MessageContextInfo{MessageAddOnDurationInSecs: proto.Uint32(seconds)}}, nil
}

func (w *waInstance) SetMessagePinned(ctx context.Context, row models.ChatHistory, seconds uint32) (MessagePinUpdate, error) {
	client, chat, err := w.inboxPatchTarget(ctx, row.Sender)
	if err != nil {
		return MessagePinUpdate{}, err
	}
	now := time.Now().Truncate(time.Millisecond)
	msg, err := inboxPinPayload(chat, row, seconds, now)
	if err != nil {
		return MessagePinUpdate{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, interactiveWASendTimeout)
	defer cancel()
	result, err := client.SendMessage(ctx, chat, msg)
	if err != nil {
		return MessagePinUpdate{}, normalizeWASendError(err, interactiveWASendTimeout)
	}
	update := MessagePinUpdate{Sender: row.Sender, MessageID: row.WAMsgID, EventMessageID: result.ID, ChangedAt: now, ActorFromMe: true, Pinned: seconds > 0}
	if seconds > 0 {
		until := now.Add(time.Duration(seconds) * time.Second)
		update.ExpiresAt = &until
	}
	return update, nil
}
