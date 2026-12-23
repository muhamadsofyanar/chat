// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"errors"
	"strings"
	"unicode"
	"unicode/utf8"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"google.golang.org/protobuf/proto"
)

type InboxContactCard struct {
	Name   string `json:"name"`
	Number string `json:"number"`
}

func (card *InboxContactCard) Normalize() error {
	card.Name = strings.TrimSpace(card.Name)
	if card.Name == "" || utf8.RuneCountInString(card.Name) > 128 || strings.ContainsFunc(card.Name, unicode.IsControl) {
		return errors.New("isi nama kontak dalam satu baris, maksimal 128 karakter")
	}
	card.Number = NormalizePhone(card.Number)
	if ok, reason := ValidatePhoneForWA(card.Number); !ok {
		return errors.New("nomor pada kartu kontak tidak valid: " + reason)
	}
	return nil
}

func (card InboxContactCard) Text() string { return card.Name + "\n+" + card.Number }

func (card InboxContactCard) message(quote *waE2E.ContextInfo) *waE2E.Message {
	return &waE2E.Message{ContactMessage: &waE2E.ContactMessage{
		DisplayName: proto.String(card.Name), Vcard: proto.String(buildVCard(card.Name, card.Number)), ContextInfo: quote,
	}}
}

func (w *waInstance) SendInboxContact(to string, card InboxContactCard, quote *waE2E.ContextInfo) (string, error) {
	if err := card.Normalize(); err != nil {
		return "", err
	}
	jid, err := recipientJID(to)
	if err != nil {
		return "", err
	}
	w.mu.Lock()
	client := w.client
	w.mu.Unlock()
	if client == nil || !client.IsConnected() || !client.IsLoggedIn() {
		return "", whatsmeow.ErrNotConnected
	}
	ctx, cancel := context.WithTimeout(context.Background(), interactiveWASendTimeout)
	defer cancel()
	res, err := w.sendChatPayload(ctx, client, jid, card.message(quote), chatSendOptions(jid, ""))
	return res.ID, normalizeWASendError(err, interactiveWASendTimeout)
}

// Keep just names and phone numbers in the Inbox preview, including when
// WhatsApp sends several cards together. Local numbers retain their original format.
func inboxContactContent(m *waE2E.Message) (string, *waE2E.ContextInfo, bool) {
	if card := m.GetContactMessage(); card != nil {
		return contactPreview(card), card.GetContextInfo(), true
	}
	if bundle := m.GetContactsArrayMessage(); bundle != nil {
		var cards []string
		for _, card := range bundle.GetContacts() {
			if card != nil {
				cards = append(cards, contactPreview(card))
			}
		}
		if len(cards) != 0 {
			return strings.Join(cards, "\n\n"), bundle.GetContextInfo(), true
		}
	}
	return "", nil, false
}

func contactPreview(card *waE2E.ContactMessage) string {
	name := strings.Join(strings.Fields(card.GetDisplayName()), " ")
	var numbers []string
	lines := strings.ReplaceAll(card.GetVcard(), "\r\n", "\n")
	lines = strings.NewReplacer("\n ", "", "\n\t", "").Replace(lines)
	for _, line := range strings.Split(lines, "\n") {
		header, value, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		property, _, _ := strings.Cut(strings.ToUpper(header), ";")
		if i := strings.LastIndexByte(property, '.'); i >= 0 {
			property = property[i+1:]
		}
		switch property {
		case "FN":
			if name == "" {
				name = strings.Join(strings.Fields(strings.NewReplacer(`\,`, ",", `\;`, ";", `\\`, `\`, `\n`, " ", `\N`, " ").Replace(value)), " ")
			}
		case "TEL":
			number := strings.TrimSpace(value)
			if len(number) >= 4 && strings.EqualFold(number[:4], "tel:") {
				number = number[4:]
			}
			if ok, _ := ValidatePhoneForWA(NormalizePhone(number)); ok {
				numbers = append(numbers, number)
			}
		}
	}
	if name == "" {
		name = "Kontak WhatsApp"
	}
	return strings.Join(append([]string{name}, numbers...), "\n")
}
