// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"
	"unicode/utf8"

	"go.mau.fi/whatsmeow"
	wa "go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types/events"
	"google.golang.org/protobuf/proto"
)

type InboxLocation struct {
	Name      string   `json:"name"`
	Latitude  *float64 `json:"latitude"`
	Longitude *float64 `json:"longitude"`
}

func (p *InboxLocation) Validate() error {
	p.Name = strings.TrimSpace(p.Name)
	if p.Latitude == nil || p.Longitude == nil || math.IsNaN(*p.Latitude) || math.IsNaN(*p.Longitude) || math.Abs(*p.Latitude) > 90 || math.Abs(*p.Longitude) > 180 || utf8.RuneCountInString(p.Name) > 120 || strings.ContainsAny(p.Name, "\r\n") {
		return errors.New("nama atau koordinat lokasi tidak valid")
	}
	return nil
}
func (p InboxLocation) Text() string {
	return strings.TrimSpace(fmt.Sprintf("%s\nhttps://maps.google.com/?q=%.7f,%.7f", p.Name, *p.Latitude, *p.Longitude))
}

type InboxPoll struct {
	Question string   `json:"question"`
	Options  []string `json:"options"`
	Multiple bool     `json:"multiple"`
	Counts   []int    `json:"counts,omitempty"`
}

func (p *InboxPoll) Validate() error {
	p.Question = strings.TrimSpace(p.Question)
	if p.Question == "" || utf8.RuneCountInString(p.Question) > 255 || len(p.Options) < 2 || len(p.Options) > 12 {
		return errors.New("isi pertanyaan dan 2–12 pilihan")
	}
	seen := map[string]bool{}
	for i, s := range p.Options {
		s = strings.TrimSpace(s)
		key := strings.ToLower(s)
		if s == "" || seen[key] || utf8.RuneCountInString(s) > 100 || strings.ContainsAny(s, "\r\n") {
			return errors.New("pilihan wajib berbeda, masing-masing maksimal 100 karakter")
		}
		seen[key] = true
		p.Options[i] = s
	}
	p.Counts = nil
	return nil
}
func (p InboxPoll) JSON() string { raw, _ := json.Marshal(p); return string(raw) }
func (p InboxPoll) Text() string {
	return "📊 " + p.Question + "\n• " + strings.Join(p.Options, "\n• ")
}
func messagePoll(m *wa.Message) *InboxPoll {
	for _, source := range []*wa.PollCreationMessage{m.GetPollCreationMessage(), m.GetPollCreationMessageV2(), m.GetPollCreationMessageV3(), m.GetPollCreationMessageV5(), m.GetPollCreationMessageV6()} {
		if source == nil {
			continue
		}
		p := &InboxPoll{Question: source.GetName(), Multiple: source.GetSelectableOptionsCount() != 1}
		for _, opt := range source.GetOptions() {
			p.Options = append(p.Options, opt.GetOptionName())
		}
		if p.Validate() == nil {
			return p
		}
	}
	return nil
}

type PollVote struct {
	Sender, ID, Voter, Alternate string
	At                           int64
	Choices                      [][]byte
}

var onPollVote func(uint, PollVote) error

func SetPollVoteHandler(fn func(uint, PollVote) error) { onPollVote = fn }
func (w *waInstance) handlePollVote(client *whatsmeow.Client, v *events.Message) bool {
	update := v.Message.GetPollUpdateMessage()
	if update == nil {
		return false
	}
	if client == nil || onPollVote == nil {
		return true
	}
	chat := w.callSender(v.Info.Chat)
	id := update.GetPollCreationMessageKey().GetID()
	if chat == "" || id == "" || v.Info.Sender.IsEmpty() {
		return true
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	vote, err := client.DecryptPollVote(ctx, v)
	if err != nil || vote == nil {
		return true
	}
	at := update.GetSenderTimestampMS()
	if at <= 0 || at > time.Now().Add(time.Minute).UnixMilli() {
		at = v.Info.Timestamp.UnixMilli()
	}
	voter, alternate := v.Info.Sender.ToNonAD(), v.Info.SenderAlt.ToNonAD()
	if v.Info.IsFromMe && client.Store != nil && !client.Store.GetJID().IsEmpty() {
		voter, alternate = client.Store.GetJID(), client.Store.GetLID()
	} else if !alternate.IsEmpty() && alternate.Server == "s.whatsapp.net" {
		voter, alternate = alternate, voter
	} else if number, err := phoneNumberForJID(ctx, client, voter); err == nil && number != voter.User {
		alternate = voter
		voter, _ = recipientJID(number)
	}
	_ = onPollVote(w.agentID, PollVote{Sender: chat, ID: id, Voter: PollVoterKey(id, voter), Alternate: PollVoterKey(id, alternate), At: at, Choices: vote.GetSelectedOptions()})
	return true
}

func (m Outbound) richPayload() (*wa.Message, error) {
	switch m.Type {
	case "poll":
		if m.Poll == nil {
			return nil, errors.New("polling kosong")
		}
		if err := m.Poll.Validate(); err != nil {
			return nil, err
		}
		limit := 1
		if m.Poll.Multiple {
			limit = 0
		}
		return (&whatsmeow.Client{}).BuildPollCreation(m.Poll.Question, m.Poll.Options, limit), nil
	case "location":
		if m.Location == nil {
			return nil, errors.New("lokasi kosong")
		}
		if err := m.Location.Validate(); err != nil {
			return nil, err
		}
		return &wa.Message{LocationMessage: &wa.LocationMessage{Name: proto.String(m.Location.Name), DegreesLatitude: m.Location.Latitude, DegreesLongitude: m.Location.Longitude}}, nil
	}
	return nil, errors.New("tipe pesan tidak didukung")
}
