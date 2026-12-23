// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"errors"
	"log"

	"go.mau.fi/whatsmeow"
)

var ErrWAAccountChanged = errors.New("akun WhatsApp berubah, muat ulang nomor sebelum mengirim")

// HoldAccount prevents a switch between reading a conversation/job and
// committing its result. Acquire only at the outer request or worker boundary.
// The read lock does not serialize concurrent sends or block a disconnect.
func (w *waInstance) HoldAccount() func() {
	w.accountMu.RLock()
	return w.accountMu.RUnlock
}

func (w *waInstance) Account() string {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.account
}

func (w *waInstance) readyLocked() bool {
	return w.client != nil && (onLinked == nil || w.linkedClient == w.client)
}

// QR, phone pairing and startup all pass this barrier. Never let an
// authenticated socket publish events before the local owner switch commits.
func (w *waInstance) bindClient(client *whatsmeow.Client) error {
	w.mu.Lock()
	bound := w.client == client && w.linkedClient == client
	w.mu.Unlock()
	if bound {
		return nil
	}
	w.accountMu.Lock()
	defer w.accountMu.Unlock()
	w.mu.Lock()
	defer w.mu.Unlock()
	if client == nil || client != w.client || client.Store == nil || client.Store.ID == nil {
		return ErrWAOffline
	}
	if w.linkedClient == client {
		return nil
	}
	jid := *client.Store.ID
	if onLinked != nil {
		if err := onLinked(w.agentID, jid.String(), jid.User); err != nil {
			w.status = "pair_error"
			w.pairErr = "Riwayat nomor belum siap. Periksa basis data lalu sambungkan ulang."
			log.Printf("Gagal mengaktifkan akun WA agent %d: %v", w.agentID, err)
			return err
		}
	}
	if w.account != "" && w.account != NormalizePhone(jid.User) {
		w.historySeq++
		w.historyStatus = HistorySyncStatus{}
		w.lastHistoryResponse = nil
		w.historyFullRequestID, w.historyPeerRequestID = "", ""
		w.inboxStateSync = InboxStateSyncStatus{}
		w.contactsSynced = false
		w.groupNamesMu.Lock()
		w.groupNames = make(map[string]string)
		w.groupNamesMu.Unlock()
		automaticReplies.Lock()
		for i, k := range automaticReplies.order {
			if k.agentID == w.agentID {
				delete(automaticReplies.ids, k)
				automaticReplies.order[i] = automaticReplyKey{}
			}
		}
		automaticReplies.Unlock()
	}
	w.account = NormalizePhone(jid.User)
	w.linkedClient = client
	return nil
}

// Check the captured source again inside the goroutine, not just when
// scheduling it. A delayed event from a retired socket must never reach a new inbox.
func (w *waInstance) goForClient(source *whatsmeow.Client, name string, fn func()) {
	Go(name, func() {
		defer w.HoldAccount()()
		w.mu.Lock()
		current := source == nil || (source == w.client && w.readyLocked())
		w.mu.Unlock()
		if current {
			fn()
		}
	})
}

// GoForAccount lets work derived from a stored chat finish while offline,
// provided its account has not been replaced.
func (w *waInstance) GoForAccount(name string, fn func()) {
	account := w.Account()
	Go(name, func() {
		defer w.HoldAccount()()
		if w.Account() == account {
			fn()
		}
	})
}
