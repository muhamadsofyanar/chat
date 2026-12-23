// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types"
	"wa-assistant/backend/models"
)

// The stored receipt is scoped to one poll. Neither device addresses nor
// the pseudonyms are returned to the browser as voter IDs.
func PollVoterKey(id string, jid types.JID) string {
	if id == "" || jid.IsEmpty() {
		return ""
	}
	key := sha256.Sum256([]byte(id + "|" + jid.ToNonAD().String()))
	return hex.EncodeToString(key[:])
}

type PollIdentity struct {
	JID    types.JID
	Number string
	Mine   bool
}

// Resolve candidates strictly from the active account and this conversation.
// Use local LID mappings only. Never look up unrelated WhatsApp users.
func (w *waInstance) PollIdentities(ctx context.Context, owner, chat string, participants []string) []PollIdentity {
	w.mu.Lock()
	client := w.client
	w.mu.Unlock()
	var peers []PollIdentity
	seen := map[types.JID]bool{}
	add := func(jid types.JID, number string, mine bool) {
		jid = jid.ToNonAD()
		if jid.IsEmpty() || jid.User == "" || seen[jid] {
			return
		}
		seen[jid] = true
		peers = append(peers, PollIdentity{jid, number, mine})
	}
	for _, number := range []string{owner, chat} {
		if ok, _ := ValidatePhoneForWA(number); !ok {
			continue
		}
		pn := types.NewJID(number, types.DefaultUserServer)
		add(pn, number, number == owner)
		if client != nil && client.Store != nil {
			if number == owner {
				add(client.Store.GetLID(), number, true)
			}
			if client.Store.LIDs != nil {
				lid, _ := client.Store.LIDs.GetLIDForPN(ctx, pn)
				add(lid, number, number == owner)
			}
		}
	}
	if IsGroupJID(chat) {
		for _, raw := range participants {
			jid, err := types.ParseJID(raw)
			if err != nil || (jid.Server != types.DefaultUserServer && jid.Server != types.HiddenUserServer) {
				continue
			}
			number, _ := phoneNumberForJID(ctx, client, jid)
			if valid, _ := ValidatePhoneForWA(number); !valid {
				number = ""
			}
			mine := number != "" && number == owner
			add(jid, number, mine)
			if number != "" {
				add(types.NewJID(number, types.DefaultUserServer), number, mine)
			}
		}
	}
	return peers
}

func pollMessageInfo(row models.ChatHistory, chat, own types.JID) (*types.MessageInfo, error) {
	if row.MediaType != "poll" || row.Revoked || row.WAMsgID == "" {
		return nil, errors.New("polling tidak tersedia")
	}
	author, err := reactionAuthorJID(row, chat, own)
	if err != nil {
		return nil, err
	}
	return &types.MessageInfo{
		MessageSource: types.MessageSource{Chat: chat, Sender: author, IsFromMe: IsOutgoingHistoryMessage(row), IsGroup: chat.Server == types.GroupServer},
		ID:            row.WAMsgID, Timestamp: row.CreatedAt,
	}, nil
}

var ErrInboxPollUnavailable = errors.New("Data polling di perangkat tertaut belum lengkap. Buka polling di WhatsApp.")

// Encrypt and send a replacement ballot, including an empty vote to withdraw.
// Only persist the local event after WhatsApp accepts the update.
func (w *waInstance) SendInboxPollVote(ctx context.Context, row models.ChatHistory, names []string) (PollVote, error) {
	if row.AgentID != w.agentID || NormalizeInboxSender(row.Sender) != row.Sender || IsWhatsAppServiceSender(row.Sender) {
		return PollVote{}, errors.New("chat tidak valid")
	}
	if err := w.CheckOutbound(row.Sender, false); err != nil {
		return PollVote{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, interactiveWASendTimeout)
	defer cancel()
	client, chat, err := w.inboxPatchTarget(ctx, row.Sender)
	if err != nil {
		return PollVote{}, err
	}
	own := client.Store.GetJID().ToNonAD()
	if own.IsEmpty() {
		return PollVote{}, ErrWAOffline
	}
	author := own
	if chat.Server == types.HiddenUserServer || chat.Server == types.GroupServer {
		if lid := client.Store.GetLID(); !lid.IsEmpty() {
			author = lid.ToNonAD()
		}
	}
	info, err := pollMessageInfo(row, chat, author)
	if err != nil {
		return PollVote{}, err
	}
	payload, err := client.BuildPollVote(ctx, info, names)
	if errors.Is(err, whatsmeow.ErrOriginalMessageSecretNotFound) {
		return PollVote{}, ErrInboxPollUnavailable
	}
	if err != nil {
		return PollVote{}, err
	}
	if _, err = client.SendMessage(ctx, chat, payload); err != nil {
		return PollVote{}, err
	}
	return PollVote{Sender: row.Sender, ID: row.WAMsgID, Voter: PollVoterKey(row.WAMsgID, own),
		Alternate: PollVoterKey(row.WAMsgID, client.Store.GetLID()), At: payload.GetPollUpdateMessage().GetSenderTimestampMS(), Choices: whatsmeow.HashPollOptions(names)}, nil
}
