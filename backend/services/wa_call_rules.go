// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"errors"
	"strings"
	"sync"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types"
)

type InboxCall struct {
	Sender, Key, Kind string
	CallID, Media     string
	At                time.Time
	Reject            func(context.Context) error
}

type inboxCallHandler func(agentID uint, call InboxCall)

var onInboxCall inboxCallHandler

func SetInboxCallHandler(fn inboxCallHandler) { onInboxCall = fn }

type liveOffer struct {
	key, sender string
	creator     types.JID
	at          time.Time
	ended       bool
}
type inboxCallOffers struct {
	sync.Mutex
	source *whatsmeow.Client
	calls  map[string]liveOffer
}

// Only an observed, live personal offer can arm these rules. An app-state
// resync, group call, unanswered signaling end, or a historical stub cannot.
func (p *inboxCallOffers) end(client *whatsmeow.Client, id string, clear bool) {
	p.Lock()
	defer p.Unlock()
	if p.source != client {
		return
	}
	if clear {
		delete(p.calls, id)
		return
	}
	if offer, ok := p.calls[id]; ok {
		offer.ended = true
		p.calls[id] = offer
	}
}
func (w *waInstance) trackInboxOffer(client *whatsmeow.Client, meta types.BasicCallMeta, mediaKind string) {
	if client == nil || onInboxCall == nil || meta.CallID == "" || !meta.GroupJID.IsEmpty() || meta.CallCreator.IsEmpty() || time.Since(meta.Timestamp) > 15*time.Second || time.Until(meta.Timestamp) > 5*time.Second {
		return
	}
	if mediaKind != "video" {
		mediaKind = "voice"
	}
	creator := meta.CallCreator
	if creator.Server == types.HiddenUserServer && !meta.CallCreatorAlt.IsEmpty() {
		creator = meta.CallCreatorAlt
	}
	number := w.callSender(creator)
	if ok, _ := ValidatePhoneForWA(number); !ok || number == w.Account() || IsWhatsAppServiceSender(number) {
		return
	}
	if !meta.From.IsEmpty() && meta.From.ToNonAD() != meta.CallCreator.ToNonAD() && w.callSender(meta.From) != number {
		return
	}
	p := &w.liveOffers
	p.Lock()
	if p.source != client || p.calls == nil {
		p.source = client
		p.calls = make(map[string]liveOffer)
	}
	for id, o := range p.calls {
		if time.Since(o.at) > 2*time.Minute {
			delete(p.calls, id)
		}
	}
	if _, exists := p.calls[meta.CallID]; exists {
		p.Unlock()
		return
	}
	key := callHistoryID(number, meta.CallID)
	p.calls[meta.CallID] = liveOffer{sender: number, creator: meta.CallCreator, at: meta.Timestamp, key: key}
	p.Unlock()
	w.goForClient(client, "inboxOffer", func() {
		onInboxCall(w.agentID, InboxCall{Sender: number, Key: key, CallID: meta.CallID, Media: mediaKind, At: meta.Timestamp, Kind: "offer", Reject: func(ctx context.Context) error {
			p.Lock()
			o, ok := p.calls[meta.CallID]
			valid := p.source == client && ok && !o.ended && time.Since(o.at) < 15*time.Second
			if valid {
				delete(p.calls, meta.CallID)
			}
			p.Unlock()
			if !valid {
				return errors.New("panggilan sudah berakhir")
			}
			return client.RejectCall(ctx, meta.CallCreator, meta.CallID)
		}})
	})
}

var ErrCallNotActive = errors.New("panggilan aktif tidak ditemukan atau sudah berakhir")

// RejectLiveCall rejects an active incoming WhatsApp call previously observed
// via CallOffer on the current connected socket.
func (w *waInstance) RejectLiveCall(ctx context.Context, callID string) (string, error) {
	callID = strings.TrimSpace(callID)
	if callID == "" {
		return "", ErrCallNotActive
	}
	client, err := w.blockClient()
	if err != nil {
		return "", err
	}
	p := &w.liveOffers
	p.Lock()
	o, ok := p.calls[callID]
	valid := p.source == client && ok && !o.ended && !o.creator.IsEmpty() && time.Since(o.at) < 60*time.Second
	if valid {
		delete(p.calls, callID)
	}
	p.Unlock()
	if !valid {
		return "", ErrCallNotActive
	}
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	if err := client.RejectCall(ctx, o.creator, callID); err != nil {
		return "", err
	}
	return o.sender, nil
}
func (w *waInstance) confirmInboxMissed(client *whatsmeow.Client, m HistoricalMessage) {
	if client == nil || onInboxCall == nil || m.Call == nil || !m.Call.Incoming || m.FromMe || m.Call.Status != "missed" || time.Since(m.Timestamp) > 2*time.Minute || time.Until(m.Timestamp) > 5*time.Second {
		return
	}
	p := &w.liveOffers
	p.Lock()
	defer p.Unlock()
	if p.source != client {
		return
	}
	for id, o := range p.calls {
		if o.sender != m.Sender || time.Since(o.at) > 2*time.Minute {
			continue
		}
		// Some stubs use a different ID. Accept only an exact start time then.
		if o.key != m.WAMsgID && o.at.Unix() != m.Timestamp.Unix() {
			continue
		}
		delete(p.calls, id)
		w.goForClient(client, "inboxMissed", func() { onInboxCall(w.agentID, InboxCall{Sender: o.sender, Key: o.key, At: o.at, Kind: "missed"}) })
		return
	}
}
