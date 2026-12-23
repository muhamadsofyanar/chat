// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"errors"
	"sort"
	"strconv"
	"strings"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/appstate"
	"go.mau.fi/whatsmeow/proto/waSyncAction"
	"go.mau.fi/whatsmeow/types/events"
)

// Quick replies belong to the linked device. ChatLoop campaign templates
// instead belong to the agent and must survive relinking a different number.
type WAQuickReply struct {
	ID       string `json:"id"`
	Shortcut string `json:"shortcut"`
	Message  string `json:"message"`
	at       int64
	revision uint64
}

type quickReplyCache struct {
	client   *whatsmeow.Client
	rows     map[string]WAQuickReply
	synced   bool
	revision uint64
}

func (cache *quickReplyCache) apply(event *events.AppState) {
	if event == nil || event.SyncActionValue == nil || len(event.Index) != 2 || event.Index[0] != appstate.IndexQuickReply || event.Index[1] == "" {
		return
	}
	action := event.GetQuickReplyAction()
	if action == nil {
		return
	}
	id := event.Index[1]
	at := event.GetTimestamp()
	if previous, ok := cache.rows[id]; ok && previous.at > at {
		return
	}
	cache.revision++
	row := WAQuickReply{ID: id, at: at, revision: cache.revision}
	if !action.GetDeleted() {
		row.Shortcut = strings.TrimPrefix(strings.TrimSpace(action.GetShortcut()), "/")
		row.Message = strings.TrimSpace(action.GetMessage())
	}
	// Keep the revision of a deletion, never its old text.
	cache.rows[id] = row
}

func (w *waInstance) quickReplyDeviceLocked(source *whatsmeow.Client) bool {
	if source == nil || w.client != source || !w.readyLocked() {
		return false
	}
	if w.quickReplies.client != source {
		w.quickReplies = quickReplyCache{client: source, rows: make(map[string]WAQuickReply)}
	}
	return true
}

func (w *waInstance) applyQuickReply(source *whatsmeow.Client, event *events.AppState) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.quickReplyDeviceLocked(source) {
		w.quickReplies.apply(event)
	}
}

func (w *waInstance) completeQuickReplySync(source *whatsmeow.Client) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.quickReplyDeviceLocked(source) {
		w.quickReplies.synced = true
	}
}

// The regular collection contains both labels and quick replies. All callers
// use labelSyncMu, while incremental events can still arrive during the fetch.
func (w *waInstance) fetchRegularSnapshot(ctx context.Context, client *whatsmeow.Client) ([]any, error) {
	w.mu.Lock()
	if !w.quickReplyDeviceLocked(client) {
		w.mu.Unlock()
		return nil, ErrWAAccountChanged
	}
	start := w.quickReplies.revision
	w.mu.Unlock()
	entries, err := client.DangerousInternals().FetchAppState(ctx, appstate.WAPatchRegular, true, false)
	if err != nil {
		return nil, err
	}
	if !w.storeQuickReplySnapshot(client, entries, start) {
		return nil, ErrWAAccountChanged
	}
	return entries, nil
}

func (w *waInstance) storeQuickReplySnapshot(client *whatsmeow.Client, entries []any, start uint64) bool {
	next := quickReplyCache{client: client, rows: make(map[string]WAQuickReply), synced: true, revision: start}
	for _, raw := range entries {
		if event, ok := raw.(*events.AppState); ok {
			next.apply(event)
		}
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if !w.quickReplyDeviceLocked(client) {
		return false
	}
	for id, row := range w.quickReplies.rows {
		remote, present := next.rows[id]
		if (present && row.at > remote.at) || (!present && row.revision > start) {
			next.rows[id] = row
		}
	}
	next.revision = max(next.revision, w.quickReplies.revision)
	w.quickReplies = next
	return true
}

func (w *waInstance) QuickReplies() ([]WAQuickReply, bool) {
	w.mu.Lock()
	defer w.mu.Unlock()
	rows := []WAQuickReply{}
	if !w.readyLocked() || w.quickReplies.client != w.client {
		return rows, false
	}
	for _, row := range w.quickReplies.rows {
		if row.Shortcut != "" && row.Message != "" {
			rows = append(rows, row)
		}
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].Shortcut < rows[j].Shortcut })
	return rows, w.quickReplies.synced
}

// Serialize snapshots and writes with label sync, which uses the same regular
// app-state collection. Only an explicit refresh or first write pulls a snapshot.
func (w *waInstance) refreshQuickReplies(ctx context.Context, client *whatsmeow.Client) error {
	if client == nil || !client.IsConnected() || !client.IsLoggedIn() {
		return ErrWAOffline
	}
	_, err := w.fetchRegularSnapshot(ctx, client)
	return err
}

func (w *waInstance) SyncQuickReplies(ctx context.Context) error {
	w.labelSyncMu.Lock()
	defer w.labelSyncMu.Unlock()
	w.mu.Lock()
	client := w.client
	w.mu.Unlock()
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	return w.refreshQuickReplies(ctx, client)
}

var ErrShortcutExists = errors.New("pintasan sudah ada di WhatsApp")

func quickReplyPatch(row WAQuickReply, now time.Time) appstate.PatchInfo {
	return appstate.PatchInfo{
		Type: appstate.WAPatchRegular, Timestamp: now,
		Mutations: []appstate.MutationInfo{{
			Index: []string{appstate.IndexQuickReply, row.ID}, Version: 2,
			Value: &waSyncAction.SyncActionValue{Timestamp: new(now.UnixMilli()), QuickReplyAction: &waSyncAction.QuickReplyAction{
				Shortcut: &row.Shortcut, Message: &row.Message, Count: new(int32), Deleted: new(bool),
			}},
		}},
	}
}

func (w *waInstance) CreateQuickReply(ctx context.Context, shortcut, message string) error {
	w.labelSyncMu.Lock()
	defer w.labelSyncMu.Unlock()
	w.mu.Lock()
	client := w.client
	synced := w.quickReplies.client == client && w.quickReplies.synced
	w.mu.Unlock()
	if client == nil || !client.IsConnected() || !client.IsLoggedIn() {
		return ErrWAOffline
	}
	ctx, cancel := context.WithTimeout(ctx, 35*time.Second)
	defer cancel()
	if !synced {
		if err := w.refreshQuickReplies(ctx, client); err != nil {
			return err
		}
	}
	now := time.Now()
	w.mu.Lock()
	if client != w.client || !w.readyLocked() {
		w.mu.Unlock()
		return ErrWAAccountChanged
	}
	for _, row := range w.quickReplies.rows {
		if strings.EqualFold(row.Shortcut, shortcut) {
			w.mu.Unlock()
			return ErrShortcutExists
		}
	}
	id := now.Unix()
	for w.quickReplies.rows[strconv.FormatInt(id, 10)].ID != "" {
		id++
	}
	w.mu.Unlock()
	row := WAQuickReply{ID: strconv.FormatInt(id, 10), Shortcut: shortcut, Message: message}
	patch := quickReplyPatch(row, now)
	if err := client.SendAppState(ctx, patch); err != nil {
		return err
	}
	m := patch.Mutations[0]
	w.applyQuickReply(client, &events.AppState{Index: m.Index, SyncActionValue: m.Value})
	return nil
}
