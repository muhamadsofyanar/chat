// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"wa-assistant/backend/models"
)

var (
	ErrInboxBlocked     = errors.New("nomor ini diblokir di WhatsApp")
	ErrBlockUnconfirmed = errors.New("perubahan daftar blokir belum terkonfirmasi")
	ErrBlockMissing     = errors.New("nomor tidak ada dalam daftar blokir akun ini")
)

type BlockedContact struct {
	Key    string `json:"key"`
	Number string `json:"number,omitempty"`
	Name   string `json:"name,omitempty"`
	target types.JID
}

// A complete server snapshot belongs to one socket. Keep it immutable for
// concurrent send checks. Never wait for a network call on the send path.
type inboxBlockSnapshot struct {
	client  *whatsmeow.Client
	fetched time.Time
	entries []BlockedContact
	byPhone map[string]types.JID
}
type inboxBlocks struct {
	mu      sync.Mutex
	current atomic.Pointer[inboxBlockSnapshot]
}
type blockDevice interface {
	GetBlocklist(context.Context, string) (*types.Blocklist, error)
	UpdateBlocklist(context.Context, types.JID, events.BlocklistChangeAction, string) (*types.Blocklist, error)
}

func makeBlockSnapshot(ctx context.Context, client *whatsmeow.Client, list *types.Blocklist) *inboxBlockSnapshot {
	snapshot := &inboxBlockSnapshot{client: client, fetched: time.Now(), byPhone: map[string]types.JID{}}
	seen := map[types.JID]bool{}
	for _, item := range list.Items {
		target, pn := item.LID.ToNonAD(), item.PN.ToNonAD()
		if target.Server == types.DefaultUserServer {
			pn = target
		}
		if target.Server == types.HiddenUserServer && pn.IsEmpty() && client != nil && client.Store != nil && client.Store.LIDs != nil {
			pn, _ = client.Store.LIDs.GetPNForLID(ctx, target)
		}
		if target.IsEmpty() {
			target = pn
		}
		if target.IsEmpty() || (target.Server != types.DefaultUserServer && target.Server != types.HiddenUserServer) || seen[target] {
			continue
		}
		seen[target] = true
		// An unresolved LID is not a telephone number. Expose an opaque lookup
		// key for unblocking it without accepting arbitrary JIDs from a browser.
		hash := sha256.Sum256([]byte(target.String()))
		entry := BlockedContact{Key: hex.EncodeToString(hash[:16]), target: target}
		if valid, _ := ValidatePhoneForWA(pn.User); valid && pn.Server == types.DefaultUserServer {
			entry.Number = pn.User
			snapshot.byPhone[pn.User] = target
		}
		snapshot.entries = append(snapshot.entries, entry)
	}
	sort.Slice(snapshot.entries, func(i, j int) bool {
		a, b := snapshot.entries[i], snapshot.entries[j]
		if a.Number == b.Number {
			return a.Key < b.Key
		}
		return b.Number == "" || (a.Number != "" && a.Number < b.Number)
	})
	return snapshot
}

func (w *waInstance) blockClient() (*whatsmeow.Client, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if !w.readyLocked() || !w.client.IsConnected() || !w.client.IsLoggedIn() {
		return nil, ErrWAOffline
	}
	return w.client, nil
}

func (w *waInstance) InboxBlocked(sender string) bool {
	snapshot := w.blocks.current.Load()
	if snapshot == nil || sender == "" || IsGroupJID(sender) {
		return false
	}
	w.mu.Lock()
	current := snapshot.client == w.client
	w.mu.Unlock()
	_, blocked := snapshot.byPhone[NormalizePhone(sender)]
	return current && blocked
}

// Serialize reads and changes so a delayed list cannot undo a newer mutation.
// Never retry a mutation on an ambiguous timeout; refresh the list instead.
func (b *inboxBlocks) load(ctx context.Context, client *whatsmeow.Client, device blockDevice, force bool) (*inboxBlockSnapshot, error) {
	if old := b.current.Load(); !force && old != nil && old.client == client && time.Since(old.fetched) < 30*time.Second {
		return old, nil
	}
	list, err := device.GetBlocklist(ctx, "")
	if err != nil {
		return nil, err
	}
	if list == nil {
		return nil, ErrBlockUnconfirmed
	}
	next := makeBlockSnapshot(ctx, client, list)
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	b.current.Store(next)
	return next, nil
}

func (w *waInstance) inboxBlockSnapshot(ctx context.Context, force bool) (*inboxBlockSnapshot, error) {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	w.blocks.mu.Lock()
	defer w.blocks.mu.Unlock()
	client, err := w.blockClient()
	if err != nil {
		return nil, err
	}
	return w.blocks.load(ctx, client, client, force)
}

// Inspect one chat without cloning or returning the rest of the blocklist.
func (w *waInstance) InboxBlockStatus(ctx context.Context, sender string) (bool, error) {
	_, err := w.inboxBlockSnapshot(ctx, false)
	return w.InboxBlocked(sender), err
}

func (w *waInstance) InboxBlocklist(ctx context.Context) ([]BlockedContact, error) {
	snapshot, err := w.inboxBlockSnapshot(ctx, true)
	if err != nil {
		return nil, err
	}
	rows := append([]BlockedContact{}, snapshot.entries...)
	if len(rows) > 0 {
		names, _ := w.CachedContactNames(ctx)
		for i := range rows {
			rows[i].Name = names[rows[i].Number]
		}
	}
	return rows, nil
}

func (b *inboxBlocks) change(ctx context.Context, client *whatsmeow.Client, device blockDevice, sender, key string, blocked bool) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	old, err := b.load(ctx, client, device, true)
	if err != nil {
		return err
	}
	target, found := old.byPhone[sender]
	if key != "" {
		if blocked || sender != "" {
			return ErrBlockMissing
		}
		for _, entry := range old.entries {
			if entry.Key == key {
				target, found, sender = entry.target, true, entry.Number
				break
			}
		}
		if !found {
			return ErrBlockMissing
		}
	}
	if found == blocked {
		return nil
	}
	action := events.BlocklistChangeActionUnblock
	if blocked {
		if ok, _ := ValidatePhoneForWA(sender); !ok || IsWhatsAppServiceSender(sender) {
			return ErrBlockMissing
		}
		action = events.BlocklistChangeActionBlock
		target = types.NewJID(sender, types.DefaultUserServer)
	}
	list, err := device.UpdateBlocklist(ctx, target, action, "")
	if err != nil || list == nil || ctx.Err() != nil {
		// Preserve the last confirmed decisions but force a fresh read next time.
		stale := *old
		stale.fetched = time.Time{}
		b.current.Store(&stale)
		return ErrBlockUnconfirmed
	}
	next := makeBlockSnapshot(ctx, client, list)
	b.current.Store(next)
	_, inList := next.byPhone[sender]
	if (inList || list.IsBlocked(target)) != blocked {
		return ErrBlockUnconfirmed
	}
	return nil
}

func (w *waInstance) SetInboxBlocked(ctx context.Context, sender, key string, blocked bool) error {
	client, err := w.blockClient()
	if err != nil {
		return err
	}
	if sender != "" && sender == w.Account() {
		return ErrBlockMissing
	}
	ctx, cancel := context.WithTimeout(ctx, 12*time.Second)
	defer cancel()
	return w.blocks.change(ctx, client, client, sender, key, blocked)
}

func (w *waInstance) refreshInboxBlocks(source *whatsmeow.Client, notify bool) {
	if source == nil {
		return
	}
	w.goForClient(source, "syncBlocklist", func() {
		if _, err := w.inboxBlockSnapshot(context.Background(), true); err == nil && notify && onBlocklistChanged != nil {
			onBlocklistChanged(w.agentID)
		}
	})
}

var onBlocklistChanged func(uint)
var onAudioPlayed func(uint, string, []string, time.Time)

func SetInboxPrivacyHandlers(blocks func(uint), played func(uint, string, []string, time.Time)) {
	onBlocklistChanged = blocks
	onAudioPlayed = played
}

func InboxAudioSender(row models.ChatHistory) (types.JID, error) {
	if row.Revoked || row.FromHuman || row.MediaType != "audio" || strings.TrimSpace(row.WAMsgID) == "" || IsOutgoingHistoryMessage(row) || IsWhatsAppServiceSender(row.Sender) {
		return types.EmptyJID, errors.New("audio masuk tidak valid")
	}
	if !IsGroupJID(row.Sender) {
		if ok, _ := ValidatePhoneForWA(row.Sender); !ok {
			return types.EmptyJID, errors.New("nomor tidak valid")
		}
		return types.EmptyJID, nil
	}
	if NormalizeInboxSender(row.Sender) != row.Sender {
		return types.EmptyJID, errors.New("grup tidak valid")
	}
	sender, err := types.ParseJID(row.ParticipantJID)
	if err != nil || sender.IsEmpty() || sender.User == "" || (sender.Server != types.DefaultUserServer && sender.Server != types.HiddenUserServer) {
		return types.EmptyJID, errors.New("pengirim audio grup belum diketahui")
	}
	if strings.Trim(sender.User, "0123456789") != "" {
		return types.EmptyJID, errors.New("pengirim audio grup tidak valid")
	}
	return sender.ToNonAD(), nil
}

// The library automatically downgrades read receipts, but not played receipts.
// Keep private playback on the owner's devices if receipts are off or unknown.
func inboxPlayedReceipt(group bool, privacy types.PrivacySetting) types.ReceiptType {
	if !group && privacy != types.PrivacySettingAll {
		return types.ReceiptTypePlayedSelf
	}
	return types.ReceiptTypePlayed
}

func (w *waInstance) MarkInboxAudioPlayed(ctx context.Context, row models.ChatHistory, at time.Time) error {
	participant, err := InboxAudioSender(row)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	client, chat, err := w.inboxPatchTarget(ctx, row.Sender)
	if err != nil {
		return err
	}
	if row.Sender == w.Account() {
		return errors.New("chat pribadi sendiri")
	}
	if w.InboxBlocked(row.Sender) {
		return ErrInboxBlocked
	}
	receipt := inboxPlayedReceipt(IsGroupJID(row.Sender), client.GetPrivacySettings(ctx).ReadReceipts)
	return client.MarkRead(ctx, []types.MessageID{row.WAMsgID}, at, chat, participant, receipt)
}
