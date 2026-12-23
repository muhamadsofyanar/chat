// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/appstate"
	"go.mau.fi/whatsmeow/proto/waCommon"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/proto/waWeb"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

var (
	errInboxRecoveryPending  = errors.New("pemulihan daftar chat sudah diminta")
	errInboxRecoveryEmpty    = errors.New("respons pemulihan WhatsApp tidak memuat data daftar chat")
	errInboxRecoveryRejected = errors.New("data pemulihan WhatsApp belum dapat diterapkan")
)

type InboxStateSyncStatus struct {
	State     string    `json:"state"`
	Error     string    `json:"error,omitempty"`
	CheckedAt time.Time `json:"checked_at"`
}

func (w *waInstance) InboxStateSyncStatus() InboxStateSyncStatus {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.inboxStateSync
}

func (w *waInstance) recordInboxStateSync(state string, err error) {
	status := InboxStateSyncStatus{State: state, CheckedAt: time.Now()}
	// Never expose protocol keys, MACs, database errors or request payloads.
	switch {
	case err == nil:
	case appStateRateLimited(err):
		status.State = "waiting"
		status.Error = "WhatsApp membatasi sinkronisasi sementara. Status chat akan diperiksa lagi secara berkala."
	case recoverableInboxStateError(err):
		status.Error = "Data status chat dari WhatsApp tidak lolos pemeriksaan sinkronisasi."
	case errors.Is(err, errInboxRecoveryPending):
		status.State = "waiting"
		status.Error = "Status daftar chat belum terpulihkan. Sinkronisasi akan dicoba lagi otomatis."
	case errors.Is(err, errInboxRecoveryEmpty):
		status.Error = "Respons pemulihan WhatsApp tidak memuat data daftar chat."
	case errors.Is(err, errInboxRecoveryRejected):
		status.Error = "Data pemulihan WhatsApp belum dapat diterapkan."
	case errors.Is(err, context.DeadlineExceeded):
		status.State = "waiting"
		status.Error = "Batas waktu sinkronisasi berakhir; data terbaru belum dapat dipastikan."
	case errors.Is(err, context.Canceled):
		status.Error = "Sinkronisasi terhenti sebelum selesai."
	case errors.Is(err, whatsmeow.ErrNotConnected):
		status.Error = "WhatsApp belum tersambung."
	default:
		status.Error = "Status daftar chat belum berhasil disinkronkan."
	}
	w.mu.Lock()
	w.inboxStateSync = status
	w.mu.Unlock()
}

func appStateRateLimited(err error) bool {
	var iqErr *whatsmeow.IQError
	return errors.Is(err, whatsmeow.ErrAppStateRateLimited) || (errors.As(err, &iqErr) && iqErr.Code == 429)
}

func recoverableInboxStateError(err error) bool {
	return errors.Is(err, appstate.ErrMismatchingLTHash) ||
		errors.Is(err, appstate.ErrMismatchingPatchMAC) ||
		errors.Is(err, appstate.ErrMismatchingContentMAC) ||
		errors.Is(err, appstate.ErrMismatchingIndexMAC)
}

// Read the server collection with its normal integrity checks. When the
// collection cannot be verified, ask the linked primary device for its recovery
// snapshot. This does not reset the account or log out linked devices.
func (w *waInstance) syncInboxAppState(ctx context.Context, client *whatsmeow.Client, full bool) error {
	w.inboxStateSyncMu.Lock()
	defer w.inboxStateSyncMu.Unlock()
	if err := ctx.Err(); err != nil {
		return err
	}
	w.recordInboxStateSync("syncing", nil)
	err := client.FetchAppState(ctx, appstate.WAPatchRegularLow, full, false)
	if recoverableInboxStateError(err) {
		err = w.recoverInboxAppState(ctx, func(ctx context.Context) error {
			response, sendErr := client.SendPeerMessage(ctx, whatsmeow.BuildAppStateRecoveryRequest(appstate.WAPatchRegularLow))
			w.mu.Lock()
			if w.inboxRecoveryDone != nil {
				w.inboxRecoveryID = response.ID
			}
			w.mu.Unlock()
			return sendErr
		})
	}
	if err != nil {
		w.recordInboxStateSync("failed", err)
	} else {
		w.recordInboxStateSync("synced", nil)
	}
	return err
}

func (w *waInstance) recoverInboxAppState(ctx context.Context, send func(context.Context) error) error {
	w.mu.Lock()
	if !w.inboxRecoveryAt.IsZero() && time.Since(w.inboxRecoveryAt) < 5*time.Minute {
		w.mu.Unlock()
		return errInboxRecoveryPending
	}
	w.inboxRecoveryAt = time.Now()
	w.inboxRecoveryID = ""
	done := make(chan error, 1)
	w.inboxRecoveryDone = done
	w.mu.Unlock()
	defer func() {
		w.mu.Lock()
		if w.inboxRecoveryDone == done {
			w.inboxRecoveryDone = nil
		}
		w.mu.Unlock()
	}()
	w.recordInboxStateSync("recovering", nil)
	if err := send(ctx); err != nil {
		return fmt.Errorf("permintaan pemulihan daftar chat gagal: %w", err)
	}
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		return fmt.Errorf("data pemulihan daftar chat belum diterima: %w", ctx.Err())
	}
}

func (w *waInstance) completeInboxStateSync(recovery bool) {
	w.mu.Lock()
	if !recovery && w.inboxRecoveryDone != nil {
		w.mu.Unlock()
		return
	}
	if recovery && w.inboxRecoveryDone != nil {
		w.inboxRecoveryDone <- nil
		w.inboxRecoveryDone = nil
	}
	w.mu.Unlock()
	w.recordInboxStateSync("synced", nil)
}

// whatsmeow applies authenticated recovery responses before dispatching the
// Message event. An acknowledgement alone is not proof of a restored snapshot.
func (w *waInstance) handleInboxRecoveryPeerResponse(event *events.Message) bool {
	if event == nil || !event.Info.IsFromMe || event.Info.Category != "peer" || event.Info.Sender.Device != 0 {
		return false
	}
	response := unwrapHistoryMessage(event.Message).GetProtocolMessage().GetPeerDataOperationRequestResponseMessage()
	if response == nil || response.GetPeerDataOperationRequestType() != waE2E.PeerDataOperationRequestType_COMPANION_SYNCD_SNAPSHOT_FATAL_RECOVERY {
		return false
	}
	w.mu.Lock()
	done := w.inboxRecoveryDone
	if done == nil || (w.inboxRecoveryID != "" && w.inboxRecoveryID != response.GetStanzaID()) {
		w.mu.Unlock()
		return true
	}
	err := errInboxRecoveryEmpty
	for _, result := range response.GetPeerDataOperationResult() {
		if len(result.GetSyncdSnapshotFatalRecoveryResponse().GetCollectionSnapshot()) > 0 {
			err = errInboxRecoveryRejected
			break
		}
	}
	done <- err
	w.inboxRecoveryDone = nil
	w.mu.Unlock()
	w.recordInboxStateSync("failed", err)
	return true
}

// Seed pins already stored by whatsmeow, including older groups that have no
// local messages. Later pin/unpin events remain authoritative in the handler.
func (w *waInstance) restoreCachedChatPins(ctx context.Context, client *whatsmeow.Client) error {
	if onChatPin == nil || client == nil || client.Store == nil || client.Store.ChatSettings == nil {
		return nil
	}
	jids := make(map[types.JID]bool)
	if database.DB != nil {
		var senders []string
		if err := database.DB.WithContext(ctx).Model(&models.InboxReadState{}).
			Where("agent_id = ? AND pin_changed_at IS NULL", w.agentID).Pluck("sender", &senders).Error; err != nil {
			return err
		}
		for _, sender := range senders {
			jid, err := recipientJID(sender)
			if err == nil {
				jids[jid] = true
			}
		}
	}
	for _, group := range w.CachedGroups() {
		jid, err := types.ParseJID(group.JID)
		if err == nil {
			jids[jid] = true
		}
	}
	if client.Store.Contacts != nil {
		contacts, err := client.Store.Contacts.GetAllContacts(ctx)
		if err != nil {
			return err
		}
		for jid := range contacts {
			jids[jid] = true
		}
	}
	for jid := range jids {
		settings, err := client.Store.ChatSettings.GetChatSettings(ctx, jid)
		if err != nil {
			return err
		}
		if jid.Server == types.DefaultUserServer && client.Store.LIDs != nil {
			lid, err := client.Store.LIDs.GetLIDForPN(ctx, jid)
			if err != nil {
				return err
			}
			if !lid.IsEmpty() {
				lidSettings, err := client.Store.ChatSettings.GetChatSettings(ctx, lid)
				if err != nil {
					return err
				}
				if lidSettings.Found {
					settings = lidSettings
				}
			}
		}
		if settings.Found && settings.Pinned {
			if sender := w.callSender(jid); sender != "" {
				w.storeHistoricalChatPin(sender, 1)
			}
		}
	}
	return nil
}

type MessagePinUpdate struct {
	Sender         string
	MessageID      string
	EventMessageID string // Protocol action ID, distinct from the pinned target.
	Pinned         bool
	ChangedAt      time.Time
	ExpiresAt      *time.Time
	ActorJID       string
	ActorName      string
	ActorFromMe    bool
	ActionOnly     bool // A protocol stub proves the activity, but not its target or expiry.
}

type MessagePinHandler func(agentID uint, update MessagePinUpdate) error

var onMessagePin MessagePinHandler

type ChatPinUpdate struct {
	Sender      string
	Pinned      bool
	ChangedAt   time.Time
	FromHistory bool
}

type ChatPinHandler func(agentID uint, update ChatPinUpdate) error

var onChatPin ChatPinHandler

func SetChatPinHandler(handler ChatPinHandler) { onChatPin = handler }

// A linked phone can send a pin or a label before history supplies the
// LID -> phone mapping. Retain only the newest value for each unresolved key.
// An empty labelID denotes the chat pin. Never turn an LID into a phone number.
type chatSettingKey struct {
	jid     types.JID
	labelID string
}
type waitingChatSetting struct {
	enabled   bool
	at, until time.Time
}

func (w *waInstance) receiveChatSetting(jid types.JID, labelID string, enabled bool, at time.Time) {
	w.chatSettingMu.Lock()
	defer w.chatSettingMu.Unlock()
	key := chatSettingKey{jid.ToNonAD(), labelID}
	w.mu.Lock()
	client := w.client
	w.mu.Unlock()
	if w.settingsClient != client {
		w.settingsClient, w.waitingSettings = client, nil
	}
	if pending, ok := w.waitingSettings[key]; ok && pending.at.After(at) {
		return
	}
	if w.applyChatSetting(key, enabled, at) {
		delete(w.waitingSettings, key)
		return
	}
	if w.waitingSettings == nil {
		w.waitingSettings = make(map[chatSettingKey]waitingChatSetting)
	}
	if _, exists := w.waitingSettings[key]; exists || len(w.waitingSettings) < 4096 {
		w.waitingSettings[key] = waitingChatSetting{enabled, at, time.Now().Add(30 * time.Minute)}
	}
}

func (w *waInstance) retryChatSettings() {
	w.chatSettingMu.Lock()
	defer w.chatSettingMu.Unlock()
	if len(w.waitingSettings) == 0 {
		return
	}
	w.mu.Lock()
	client := w.client
	w.mu.Unlock()
	if w.settingsClient != client {
		w.settingsClient, w.waitingSettings = client, nil
		return
	}
	now := time.Now()
	for key, setting := range w.waitingSettings {
		if now.After(setting.until) || w.applyChatSetting(key, setting.enabled, setting.at) {
			delete(w.waitingSettings, key)
		}
	}
}

func (w *waInstance) applyChatSetting(key chatSettingKey, enabled bool, at time.Time) bool {
	if key.labelID != "" && key.jid.Server == types.GroupServer {
		return true
	}
	sender := w.callSender(key.jid)
	if sender == "" {
		return key.jid.Server != types.HiddenUserServer
	}
	if key.labelID != "" {
		if onLabelAssoc != nil {
			onLabelAssoc(w.agentID, sender, key.jid.String(), key.labelID, enabled)
		}
	} else if onChatPin != nil {
		if !validPinTime(at) {
			if enabled {
				w.storeHistoricalChatPin(sender, 1)
			}
			return true
		}
		if err := onChatPin(w.agentID, ChatPinUpdate{Sender: sender, Pinned: enabled, ChangedAt: at}); err != nil {
			log.Printf("WA agent %d: gagal menyimpan status chat tersemat: %v", w.agentID, err)
		}
	}
	return true
}

// Re-read label associations missed by earlier versions on previously linked
// business accounts. Apply only label events. Never clear existing rows on a
// partial snapshot, rerun the customer message pipeline or send a patch.
func (w *waInstance) restoreInboxLabels() {
	if onLabelAssoc == nil || database.DB == nil {
		return
	}
	var existing int64
	if err := database.DB.Model(&models.Label{}).Where("agent_id = ?", w.agentID).Limit(1).Count(&existing).Error; err != nil || existing == 0 {
		return
	}
	w.labelSyncMu.Lock()
	defer w.labelSyncMu.Unlock()
	w.mu.Lock()
	client := w.client
	w.mu.Unlock()
	if client == nil || !client.IsConnected() || !client.IsLoggedIn() {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	entries, err := w.fetchRegularSnapshot(ctx, client)
	if err != nil {
		log.Printf("WA agent %d: sinkronisasi label tertunda", w.agentID)
		return
	}
	for _, entry := range entries {
		switch entry.(type) {
		case *events.LabelEdit, *events.LabelAssociationChat:
			w.handleEvent(entry)
		}
	}
}

func (w *waInstance) handleChatPin(event *events.Pin) {
	if event == nil || event.Action == nil || onChatPin == nil {
		return
	}
	w.receiveChatSetting(event.JID, "", event.Action.GetPinned(), event.Timestamp)
}

// History provides a pin marker but cannot date a later unpin. Seed only;
// app-state pin/unpin events remain authoritative after the first observation.
func (w *waInstance) storeHistoricalChatPin(sender string, marker uint32) {
	if onChatPin == nil || marker == 0 {
		return
	}
	at := time.Unix(int64(marker), 0)
	if !validPinTime(at) {
		at = time.Unix(0, 0)
	}
	if err := onChatPin(w.agentID, ChatPinUpdate{Sender: sender, Pinned: true, ChangedAt: at, FromHistory: true}); err != nil {
		log.Printf("WA agent %d: gagal menyimpan sematan chat dari riwayat: %v", w.agentID, err)
	}
}

type ChatArchiveUpdate struct {
	Sender      string
	Archived    bool
	ChangedAt   time.Time
	FromHistory bool
	// FromFullSync menandai event dari snapshot app-state: membuktikan
	// bendera arsip di server, BUKAN keberadaan percakapan di HP.
	FromFullSync bool
}

// MessageReactionUpdate adalah satu reaksi emoji pada pesan WhatsApp.
// Emoji kosong berarti reaksi dicabut. Mine = reaksi dari akun sendiri.
type MessageReactionUpdate struct {
	Sender      string
	WAMsgID     string
	Reactor     string
	ReactorName string
	Emoji       string
	Mine        bool
	FromHistory bool
	Timestamp   time.Time
}

type MessageReactionHandler func(agentID uint, update MessageReactionUpdate) error

var onMessageReaction MessageReactionHandler

func SetMessageReactionHandler(handler MessageReactionHandler) { onMessageReaction = handler }

// reactionFromParsed mengambil ReactionMessage dari pesan terparse,
// termasuk yang terenkripsi (grup pengumuman komunitas) via dekripsi.
func (w *waInstance) reactionFromParsed(v *events.Message) *waE2E.ReactionMessage {
	if v == nil || v.Message == nil {
		return nil
	}
	if reaction := v.Message.GetReactionMessage(); reaction != nil {
		return reaction
	}
	if v.Message.GetEncReactionMessage() != nil && w.client != nil {
		if reaction, err := w.client.DecryptReaction(context.Background(), v); err == nil {
			return reaction
		} else {
			log.Printf("WA agent %d: gagal dekripsi reaksi terenkripsi: %v", w.agentID, err)
		}
	}
	return nil
}

func (w *waInstance) handleMessageReaction(v *events.Message) bool {
	if v == nil || v.Message == nil || onMessageReaction == nil {
		return false
	}
	reaction := w.reactionFromParsed(v)
	if reaction == nil && v.Message.GetEncReactionMessage() != nil {
		// Reaksi terenkripsi yang tak bisa dibuka: telan agar tidak
		// jatuh menjadi bubble kosong.
		return true
	}
	if reaction == nil || reaction.GetKey() == nil || strings.TrimSpace(reaction.GetKey().GetID()) == "" {
		return false
	}
	sender := w.callSender(v.Info.Chat)
	if sender == "" {
		// Reaksi dikenali tetapi chat tak terpetakan: telan agar tidak
		// jatuh menjadi bubble kosong.
		return true
	}
	update := MessageReactionUpdate{
		Sender: sender, WAMsgID: strings.TrimSpace(reaction.GetKey().GetID()),
		Emoji: reaction.GetText(), Timestamp: v.Info.Timestamp, Mine: v.Info.IsFromMe,
	}
	if !v.Info.IsFromMe {
		if v.Info.Chat.Server == types.GroupServer {
			participant := v.Info.Sender
			if participant.Server == types.HiddenUserServer && !v.Info.SenderAlt.IsEmpty() {
				participant = v.Info.SenderAlt
			}
			update.Reactor = participant.User
		} else {
			update.Reactor = sender
		}
		update.ReactorName = strings.TrimSpace(v.Info.PushName)
	}
	if err := onMessageReaction(w.agentID, update); err != nil {
		log.Printf("WA agent %d: gagal menyimpan reaksi pesan: %v", w.agentID, err)
	}
	return true
}

type ChatArchiveHandler func(agentID uint, update ChatArchiveUpdate) error

var onChatArchive ChatArchiveHandler

func SetChatArchiveHandler(handler ChatArchiveHandler) { onChatArchive = handler }

type ChatDeleteHandler func(agentID uint, sender string) error

var onChatDelete ChatDeleteHandler

func SetChatDeleteHandler(handler ChatDeleteHandler) { onChatDelete = handler }

func (w *waInstance) handleChatDelete(event *events.DeleteChat) {
	if event == nil || onChatDelete == nil {
		return
	}
	sender := w.callSender(event.JID)
	if sender == "" {
		return
	}
	if err := onChatDelete(w.agentID, sender); err != nil {
		log.Printf("WA agent %d: gagal menghapus chat yang dihapus di perangkat lain: %v", w.agentID, err)
	}
}

func (w *waInstance) handleChatArchive(event *events.Archive) {
	if event == nil || event.Action == nil || onChatArchive == nil {
		return
	}
	sender := w.callSender(event.JID)
	if sender == "" {
		return
	}
	// Selama full sync regular_low, catat kebenaran snapshot server agar
	// seed arsip basi (mutasinya sudah dihapus di server) bisa dibersihkan.
	w.archiveSeenMu.Lock()
	if w.archiveSeen != nil {
		w.archiveSeen[sender] = event.Action.GetArchived()
	}
	w.archiveSeenMu.Unlock()
	if err := onChatArchive(w.agentID, ChatArchiveUpdate{Sender: sender, Archived: event.Action.GetArchived(), ChangedAt: event.Timestamp, FromFullSync: event.FromFullSync}); err != nil {
		log.Printf("WA agent %d: gagal menyimpan status arsip chat: %v", w.agentID, err)
	}
}

// reconcileSeedArchived membersihkan status arsip kelas seed (bertanda
// epoch/kosong) yang tidak lagi ada di snapshot server hasil full sync.
// whatsmeow mengabaikan mutasi REMOVE app-state, jadi tanpa sweep ini chat
// yang sudah dikeluarkan dari arsip di HP tetap terarsip selamanya.
// Status dari event live/aksi pengguna (timestamp nyata) tidak disentuh.
func (w *waInstance) reconcileSeedArchived(ctx context.Context, seen map[string]bool) error {
	if onChatArchive == nil || database.DB == nil {
		return nil
	}
	type archiveStateRow struct {
		Sender           string
		ArchiveChangedAt *time.Time
	}
	var states []archiveStateRow
	if err := database.DB.WithContext(ctx).Model(&models.InboxReadState{}).
		Select("sender, archive_changed_at").
		Where("agent_id = ? AND archived = ?", w.agentID, true).Scan(&states).Error; err != nil {
		return err
	}
	for _, state := range states {
		if state.ArchiveChangedAt != nil && state.ArchiveChangedAt.After(time.Unix(1, 0)) {
			continue
		}
		sender := NormalizeInboxSender(state.Sender)
		if sender == "" || seen[sender] {
			continue
		}
		w.storeHistoricalChatArchive(sender, false)
	}
	return nil
}

// Snapshot (riwayat/store) hanya menabur status arsip awal dua arah; event
// arsip langsung dan aksi pengguna sesudahnya selalu lebih berwenang
// (penjaga waktu di handler).
func (w *waInstance) storeHistoricalChatArchive(sender string, archived bool) {
	if onChatArchive == nil {
		return
	}
	if err := onChatArchive(w.agentID, ChatArchiveUpdate{Sender: sender, Archived: archived, FromHistory: true}); err != nil {
		log.Printf("WA agent %d: gagal menyimpan arsip chat dari riwayat: %v", w.agentID, err)
	}
}

// Seed status arsip yang sudah disimpan whatsmeow, sejajar dengan sematan
// chat. Ini memulihkan perubahan arsip yang event app-state langsungnya
// terlewat — misalnya JID @lid yang mapping nomornya belum tersedia saat
// event tiba, atau arsip yang diubah saat perangkat ini offline.
func (w *waInstance) restoreCachedChatArchives(ctx context.Context, client *whatsmeow.Client) error {
	if onChatArchive == nil || client == nil || client.Store == nil || client.Store.ChatSettings == nil {
		return nil
	}
	jids := make(map[types.JID]bool)
	pendingSeed := make(map[string]bool)
	if database.DB != nil {
		type archiveStateRow struct {
			Sender           string
			ArchiveChangedAt *time.Time
		}
		var states []archiveStateRow
		if err := database.DB.WithContext(ctx).Model(&models.InboxReadState{}).
			Select("sender, archive_changed_at").
			Where("agent_id = ?", w.agentID).Scan(&states).Error; err != nil {
			return err
		}
		for _, state := range states {
			// Status dari event live/aksi pengguna tetap berwenang penuh.
			if state.ArchiveChangedAt != nil && state.ArchiveChangedAt.After(time.Unix(1, 0)) {
				continue
			}
			sender := NormalizeInboxSender(state.Sender)
			if sender == "" {
				continue
			}
			pendingSeed[sender] = true
			if jid, err := recipientJID(state.Sender); err == nil {
				jids[jid] = true
			}
		}
	}
	for _, group := range w.CachedGroups() {
		if jid, err := types.ParseJID(group.JID); err == nil {
			jids[jid] = true
		}
	}
	if client.Store.Contacts != nil {
		contacts, err := client.Store.Contacts.GetAllContacts(ctx)
		if err != nil {
			return err
		}
		for jid := range contacts {
			jids[jid] = true
		}
	}
	for jid := range jids {
		settings, err := client.Store.ChatSettings.GetChatSettings(ctx, jid)
		if err != nil {
			return err
		}
		if jid.Server == types.DefaultUserServer && client.Store.LIDs != nil {
			lid, err := client.Store.LIDs.GetLIDForPN(ctx, jid)
			if err != nil {
				return err
			}
			if !lid.IsEmpty() {
				lidSettings, err := client.Store.ChatSettings.GetChatSettings(ctx, lid)
				if err != nil {
					return err
				}
				if lidSettings.Found {
					settings = lidSettings
				}
			}
		}
		if !settings.Found {
			continue
		}
		sender := w.callSender(jid)
		if sender == "" {
			continue
		}
		// Jangan buat baris state baru untuk kontak yang tidak terarsip;
		// koreksi dua arah hanya untuk thread yang seed-nya masih tertunda.
		if !settings.Archived && !pendingSeed[sender] {
			continue
		}
		w.storeHistoricalChatArchive(sender, settings.Archived)
	}
	return nil
}

type MessageStarUpdate struct {
	Sender    string
	IDs       []string
	Starred   bool
	ChangedAt time.Time
}

var onMessageStar func(uint, MessageStarUpdate) error

func SetMessageStarHandler(handler func(uint, MessageStarUpdate) error) { onMessageStar = handler }

func (w *waInstance) handleMessageStar(event *events.Star) {
	if event == nil || event.Action == nil || event.Action.Starred == nil || event.MessageID == "" || onMessageStar == nil {
		return
	}
	if event.ChatJID.Server != types.DefaultUserServer && event.ChatJID.Server != types.HiddenUserServer && event.ChatJID.Server != types.GroupServer {
		return
	}
	if sender := w.callSender(event.ChatJID); sender != "" {
		if err := onMessageStar(w.agentID, MessageStarUpdate{Sender: sender, IDs: []string{event.MessageID}, Starred: event.Action.GetStarred(), ChangedAt: event.Timestamp}); err != nil {
			log.Printf("WA agent %d: status bintang belum tersimpan: %v", w.agentID, err)
		}
	}
}

// One account patch for all selected messages. Never accept a participant or
// message direction from the browser. Those belong to the original stanza.
func buildStarPatch(target types.JID, rows []models.ChatHistory, starred bool) (appstate.PatchInfo, error) {
	patch := appstate.PatchInfo{Type: appstate.WAPatchRegularHigh, Timestamp: time.Now().Truncate(time.Millisecond)}
	for _, row := range rows {
		if row.WAMsgID == "" || row.Revoked || row.MediaType == MediaViewOnce || row.MediaType == "system" || row.MediaType == "call" {
			return appstate.PatchInfo{}, errors.New("pesan tidak dapat diberi bintang")
		}
		outgoing := IsOutgoingHistoryMessage(row)
		participant := target
		if target.Server == types.GroupServer && !outgoing {
			parsed, err := types.ParseJID(row.ParticipantJID)
			if err != nil || parsed.IsEmpty() || (parsed.Server != types.DefaultUserServer && parsed.Server != types.HiddenUserServer) {
				return appstate.PatchInfo{}, errors.New("identitas anggota grup belum tersedia")
			}
			participant = parsed.ToNonAD()
		}
		mutation := appstate.BuildStar(target.ToNonAD(), participant.ToNonAD(), row.WAMsgID, outgoing, starred)
		patch.Mutations = append(patch.Mutations, mutation.Mutations...)
	}
	if len(patch.Mutations) == 0 {
		return appstate.PatchInfo{}, errors.New("pilih pesan terlebih dahulu")
	}
	return patch, nil
}

func (w *waInstance) SetMessagesStarred(ctx context.Context, sender string, rows []models.ChatHistory, starred bool) (time.Time, error) {
	client, target, err := w.inboxPatchTarget(ctx, sender)
	if err != nil {
		return time.Time{}, err
	}
	patch, err := buildStarPatch(target, rows, starred)
	if err != nil {
		return time.Time{}, err
	}
	return patch.Timestamp, client.SendAppState(ctx, patch)
}

func (w *waInstance) inboxPatchTarget(ctx context.Context, sender string) (*whatsmeow.Client, types.JID, error) {
	w.mu.Lock()
	client := w.client
	w.mu.Unlock()
	if client == nil || !client.IsConnected() || !client.IsLoggedIn() {
		return nil, types.EmptyJID, ErrWAOffline
	}
	target, err := recipientJID(sender)
	if err != nil {
		return nil, types.EmptyJID, err
	}
	if target.Server == types.DefaultUserServer && client.Store.LIDs != nil {
		lid, err := client.Store.LIDs.GetLIDForPN(ctx, target)
		if err != nil {
			return nil, types.EmptyJID, err
		}
		if !lid.IsEmpty() {
			target = lid
		}
	}
	return client, target.ToNonAD(), nil
}

// SetChatRead changes the chat marker across linked devices. Unlike opening a
// message it does not send individual read receipts or undo earlier receipts.
func (w *waInstance) SetChatRead(ctx context.Context, sender string, read bool, lastAt time.Time) (time.Time, error) {
	client, target, err := w.inboxPatchTarget(ctx, sender)
	if err != nil {
		return time.Time{}, err
	}
	patch := appstate.BuildMarkChatAsRead(target, read, lastAt, nil)
	patch.Timestamp = time.Now().Truncate(time.Millisecond)
	return patch.Timestamp, client.SendAppState(ctx, patch)
}

// SetChatPinned uses the same PN/LID mapping as labels. Never mark a change
// locally before the linked account acknowledges the patch.
func (w *waInstance) SetChatPinned(ctx context.Context, sender string, pinned bool) (time.Time, error) {
	client, target, err := w.inboxPatchTarget(ctx, sender)
	if err != nil {
		return time.Time{}, err
	}
	patch := appstate.BuildPin(target.ToNonAD(), pinned)
	patch.Timestamp = time.Now().Truncate(time.Millisecond)
	return patch.Timestamp, client.SendAppState(ctx, patch)
}

// SetChatArchived mengarsipkan atau mengeluarkan chat lewat app-state
// WhatsApp persis seperti WhatsApp Web (index "archive").
func (w *waInstance) SetChatArchived(ctx context.Context, target types.JID, archived bool, lastMessageAt time.Time) error {
	w.mu.Lock()
	client := w.client
	w.mu.Unlock()
	if client == nil || !client.IsLoggedIn() {
		return errors.New("WhatsApp belum tersambung")
	}
	if lastMessageAt.IsZero() {
		lastMessageAt = time.Now()
	}
	return client.SendAppState(ctx, appstate.BuildArchive(target.ToNonAD(), archived, lastMessageAt, nil))
}

func SetMessagePinHandler(handler MessagePinHandler) { onMessagePin = handler }

func validPinTime(at time.Time) bool { return at.Year() >= 2020 && at.Year() <= 2100 }

func messagePinUpdate(sender string, key *waCommon.MessageKey, fallbackID string, kind int32, serverMS, senderMS int64, fallback time.Time, duration uint32, parent time.Time, dependent bool, aliases ...string) (MessagePinUpdate, bool) {
	update := MessagePinUpdate{Sender: NormalizeInboxSender(sender), MessageID: strings.TrimSpace(key.GetID()), Pinned: kind == 1}
	if update.MessageID == "" {
		update.MessageID = strings.TrimSpace(fallbackID)
	}
	if update.Sender == "" || update.MessageID == "" || len(update.MessageID) > 128 || (kind != 1 && kind != 2) {
		return update, false
	}
	if remote := key.GetRemoteJID(); remote != "" && NormalizeInboxSender(remote) != update.Sender {
		matches := false
		for _, alias := range aliases {
			if remote == alias {
				matches = true
			}
		}
		if !matches {
			return update, false
		}
	}
	for _, ms := range []int64{serverMS, senderMS} {
		if ms > 0 && validPinTime(time.UnixMilli(ms)) {
			update.ChangedAt = time.UnixMilli(ms)
			break
		}
	}
	if update.ChangedAt.IsZero() {
		update.ChangedAt = fallback
	}
	if !validPinTime(update.ChangedAt) {
		return update, false
	}
	if update.Pinned && duration > 0 {
		base := update.ChangedAt
		if dependent {
			base = parent
		}
		if validPinTime(base) {
			expires := base.Add(time.Duration(duration) * time.Second)
			update.ExpiresAt = &expires
		}
	}
	return update, true
}

// Pins may arrive as an action message, metadata on the original message, or
// history add-ons. None is customer text and none should trigger AI or unread.
func historyPinEventCount(web *waWeb.WebMessageInfo) int {
	count := 0
	if unwrapHistoryMessage(web.GetMessage()).GetPinInChatMessage() != nil {
		count++
	}
	if web.GetPinInChat() != nil {
		count++
	}
	for _, addon := range web.GetMessageAddOns() {
		if unwrapHistoryMessage(addon.GetMessageAddOn()).GetPinInChatMessage() != nil {
			count++
		}
	}
	return count
}

func historyMessagePins(web *waWeb.WebMessageInfo, sender string, aliases ...string) []MessagePinUpdate {
	if web == nil {
		return nil
	}
	updates := []MessagePinUpdate{}
	parent := time.Unix(int64(web.GetMessageTimestamp()), 0)
	appendPin := func(key *waCommon.MessageKey, fallbackID string, kind int32, serverMS, senderMS int64, duration uint32, dependent bool) *MessagePinUpdate {
		if update, ok := messagePinUpdate(sender, key, fallbackID, kind, serverMS, senderMS, parent, duration, parent, dependent, aliases...); ok {
			updates = append(updates, update)
			return &updates[len(updates)-1]
		}
		return nil
	}
	message := unwrapHistoryMessage(web.GetMessage())
	if pin := message.GetPinInChatMessage(); pin != nil {
		ctx := message.GetMessageContextInfo()
		if ctx == nil {
			ctx = web.GetMessage().GetMessageContextInfo()
		}
		setPinActionActor(appendPin(pin.GetKey(), "", int32(pin.GetType()), 0, pin.GetSenderTimestampMS(), ctx.GetMessageAddOnDurationInSecs(), ctx.GetMessageAddOnExpiryType() == waE2E.MessageContextInfo_DEPENDENT_ON_PARENT), web.GetKey(), web.GetParticipant(), web.GetPushName())
	}
	if pin := web.GetPinInChat(); pin != nil {
		ctx := pin.GetMessageAddOnContextInfo()
		update := appendPin(pin.GetKey(), web.GetKey().GetID(), int32(pin.GetType()), pin.GetServerTimestampMS(), pin.GetSenderTimestampMS(), ctx.GetMessageAddOnDurationInSecs(), ctx.GetMessageAddOnExpiryType() == waE2E.MessageContextInfo_DEPENDENT_ON_PARENT)
		if web.GetMessageStubType() == waWeb.WebMessageInfo_PINNED_MESSAGE_IN_CHAT {
			setPinActionActor(update, web.GetKey(), web.GetParticipant(), web.GetPushName())
		}
	}
	for _, addon := range web.GetMessageAddOns() {
		message := unwrapHistoryMessage(addon.GetMessageAddOn())
		if pin := message.GetPinInChatMessage(); pin != nil {
			ctx := addon.GetAddOnContextInfo()
			duration := ctx.GetMessageAddOnDurationInSecs()
			dependent := ctx.GetMessageAddOnExpiryType() == waE2E.MessageContextInfo_DEPENDENT_ON_PARENT
			if duration == 0 {
				messageCtx := message.GetMessageContextInfo()
				if messageCtx == nil {
					messageCtx = addon.GetMessageAddOn().GetMessageContextInfo()
				}
				duration = messageCtx.GetMessageAddOnDurationInSecs()
				dependent = messageCtx.GetMessageAddOnExpiryType() == waE2E.MessageContextInfo_DEPENDENT_ON_PARENT
			}
			senderMS := addon.GetSenderTimestampMS()
			if senderMS == 0 {
				senderMS = pin.GetSenderTimestampMS()
			}
			setPinActionActor(appendPin(pin.GetKey(), web.GetKey().GetID(), int32(pin.GetType()), addon.GetServerTimestampMS(), senderMS, duration, dependent), addon.GetMessageAddOnKey(), "", "")
		}
	}
	if len(updates) == 0 && IsGroupJID(sender) && web.GetMessageStubType() == waWeb.WebMessageInfo_PINNED_MESSAGE_IN_CHAT && validPinTime(parent) && web.GetKey().GetID() != "" {
		remote := NormalizeInboxSender(web.GetKey().GetRemoteJID())
		if remote == "" || remote == NormalizeInboxSender(sender) {
			update := MessagePinUpdate{Sender: NormalizeInboxSender(sender), Pinned: true, ChangedAt: parent, ActionOnly: true}
			setPinActionActor(&update, web.GetKey(), web.GetParticipant(), web.GetPushName())
			updates = append(updates, update)
		}
	}

	return updates
}

func (w *waInstance) handleMessagePin(event *events.Message) bool {
	message := unwrapHistoryMessage(event.Message)
	pin := message.GetPinInChatMessage()
	if pin == nil && event.SourceWebMsg.GetPinInChat() == nil && len(event.SourceWebMsg.GetMessageAddOns()) == 0 && event.SourceWebMsg.GetMessageStubType() != waWeb.WebMessageInfo_PINNED_MESSAGE_IN_CHAT {
		return false
	}
	// Even invalid or unsupported pin actions are consumed as protocol events.
	if onMessagePin == nil {
		return pin != nil
	}
	sender := ""
	if event.Info.Chat.Server == types.GroupServer {
		sender = event.Info.Chat.String()
	} else {
		chat := event.Info.Chat
		if chat.Server == types.HiddenUserServer {
			if event.Info.IsFromMe && !event.Info.RecipientAlt.IsEmpty() {
				chat = event.Info.RecipientAlt
			} else if !event.Info.IsFromMe && !event.Info.SenderAlt.IsEmpty() {
				chat = event.Info.SenderAlt
			}
		}
		if number, err := phoneNumberForJID(context.Background(), w.client, chat); err == nil {
			sender = number
		}
		if sender == "" && !event.Info.IsFromMe {
			sender = inboxPresenceSender(w.client, event.Info.MessageSource)
		}
	}
	if pin == nil {
		for _, update := range historyMessagePins(event.SourceWebMsg, sender, event.Info.Chat.String(), event.Info.RecipientAlt.String(), event.Info.SenderAlt.String()) {
			w.resolvePinActorName(&update)
			if err := onMessagePin(w.agentID, update); err != nil {
				log.Printf("WA agent %d: gagal menyimpan metadata sematan: %v", w.agentID, err)
			}
		}
		return isProtocolSystemNotification(event.SourceWebMsg) // Ordinary original messages still belong in the chat.
	}
	ctx := message.GetMessageContextInfo()
	if ctx == nil {
		ctx = event.Message.GetMessageContextInfo()
	}
	if ctx == nil {
		ctx = event.RawMessage.GetMessageContextInfo()
	}
	update, ok := messagePinUpdate(sender, pin.GetKey(), "", int32(pin.GetType()), 0, pin.GetSenderTimestampMS(), event.Info.Timestamp, ctx.GetMessageAddOnDurationInSecs(), time.Time{}, ctx.GetMessageAddOnExpiryType() == waE2E.MessageContextInfo_DEPENDENT_ON_PARENT, event.Info.Chat.String(), event.Info.RecipientAlt.String(), event.Info.SenderAlt.String())
	if ok {
		update.EventMessageID = string(event.Info.ID)
		update.ActorJID = event.Info.Sender.ToNonAD().String()
		update.ActorName = GroupParticipantName(event.Info.PushName, "")
		update.ActorFromMe = event.Info.IsFromMe
		w.resolvePinActorName(&update)
		if err := onMessagePin(w.agentID, update); err != nil {
			log.Printf("WA agent %d: gagal menyimpan sematan: %v", w.agentID, err)
		}
	}
	return true
}

// The action key identifies who pinned. The key inside PinInChatMessage identifies
// the original message and must never be used to infer the actor or "Anda".
func setPinActionActor(update *MessagePinUpdate, key *waCommon.MessageKey, participant, name string) {
	if update == nil || key == nil {
		return
	}
	update.EventMessageID = key.GetID()
	update.ActorJID = key.GetParticipant()
	if update.ActorJID == "" {
		update.ActorJID = participant
	}
	update.ActorName = GroupParticipantName(name, "")
	update.ActorFromMe = key.GetFromMe()
}

func (w *waInstance) resolvePinActorName(update *MessagePinUpdate) {
	if update.ActorFromMe || update.ActorName != "" || update.ActorJID == "" {
		return
	}
	update.ActorName = w.CachedParticipantNames(context.Background(), []string{update.ActorJID})[update.ActorJID]
}
