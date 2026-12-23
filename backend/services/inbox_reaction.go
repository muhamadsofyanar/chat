// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	"go.mau.fi/whatsmeow/types"
	"wa-assistant/backend/models"
)

// ValidateReactionEmoji menerima satu emoji (termasuk urutan ZWJ/variation
// selector) atau string kosong untuk mencabut reaksi. Teks biasa ditolak
// agar endpoint reaksi tidak disalahgunakan sebagai jalur kirim pesan.
func ValidateReactionEmoji(emoji string) bool {
	emoji = strings.TrimSpace(emoji)
	if emoji == "" {
		return true
	}
	// Numeric keycaps are emoji even though their base is an ASCII digit.
	if emoji[0] >= '0' && emoji[0] <= '9' && (emoji[1:] == "\u20e3" || emoji[1:] == "\ufe0f\u20e3") {
		return true
	}
	if utf8.RuneCountInString(emoji) > 16 {
		return false
	}
	for _, r := range emoji {
		if unicode.IsLetter(r) || unicode.IsDigit(r) || unicode.IsSpace(r) {
			return false
		}
	}
	return true
}

// reactionAuthorJID menentukan penulis asli pesan target, mengikuti aturan
// yang sama dengan kutipan Inbox: pesan keluar = akun sendiri, pesan grup =
// partisipan pengirim, pesan pribadi = lawan bicara.
func reactionAuthorJID(row models.ChatHistory, chat, own types.JID) (types.JID, error) {
	if strings.TrimSpace(row.WAMsgID) == "" || row.Revoked || row.MediaType == "call" || row.MediaType == "system" {
		return types.EmptyJID, fmt.Errorf("pesan untuk reaksi tidak tersedia")
	}
	if IsOutgoingHistoryMessage(row) {
		if own.IsEmpty() {
			return types.EmptyJID, fmt.Errorf("akun WhatsApp belum login")
		}
		return own.ToNonAD(), nil
	}
	if row.ParticipantJID != "" {
		parsed, err := types.ParseJID(row.ParticipantJID)
		if err != nil || parsed.IsEmpty() || (parsed.Server != types.DefaultUserServer && parsed.Server != types.HiddenUserServer) {
			return types.EmptyJID, fmt.Errorf("identitas pengirim pesan tidak valid; sinkronkan riwayat")
		}
		return parsed.ToNonAD(), nil
	}
	if chat.Server == types.GroupServer {
		return types.EmptyJID, fmt.Errorf("identitas pengirim pesan grup belum tersedia; sinkronkan riwayat sebelum bereaksi")
	}
	return chat.ToNonAD(), nil
}

// SendInboxReaction mengirim (atau mencabut, bila emoji kosong) reaksi emoji
// pada satu pesan di percakapan Inbox.
func (w *waInstance) SendInboxReaction(to string, row models.ChatHistory, emoji string) error {
	emoji = strings.TrimSpace(emoji)
	if !ValidateReactionEmoji(emoji) {
		return fmt.Errorf("emoji reaksi tidak valid")
	}
	if row.AgentID != w.agentID || NormalizeInboxSender(row.Sender) != NormalizeInboxSender(to) {
		return fmt.Errorf("pesan untuk reaksi bukan bagian dari percakapan ini")
	}
	chat, err := recipientJID(to)
	if err != nil {
		return err
	}
	w.mu.Lock()
	client := w.client
	w.mu.Unlock()
	if client == nil || !client.IsConnected() {
		return fmt.Errorf("client WA tidak terhubung")
	}
	if client.Store.ID == nil {
		return fmt.Errorf("akun WhatsApp belum login")
	}
	author, err := reactionAuthorJID(row, chat, *client.Store.ID)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), interactiveWASendTimeout)
	defer cancel()
	_, err = client.SendMessage(ctx, chat, client.BuildReaction(chat, author, types.MessageID(strings.TrimSpace(row.WAMsgID)), emoji))
	if err != nil {
		return normalizeWASendError(err, interactiveWASendTimeout)
	}
	return nil
}
