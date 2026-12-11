package services

import "time"

// Bound peer resend requests across groups; the library's normal retry remains enabled.
func (w *waInstance) reserveGroupRecovery(chat, id string, now time.Time) bool {
	if chat == "" || id == "" {
		return false
	}
	w.groupRecoveryMu.Lock()
	defer w.groupRecoveryMu.Unlock()
	if w.groupRecoveryAt == nil {
		w.groupRecoveryAt = make(map[string]time.Time)
	}
	for key, at := range w.groupRecoveryAt {
		if now.Sub(at) >= 5*time.Minute {
			delete(w.groupRecoveryAt, key)
		}
	}
	key := chat + "/" + id
	if _, exists := w.groupRecoveryAt[key]; exists || len(w.groupRecoveryAt) >= 5 {
		return false
	}
	w.groupRecoveryAt[key] = now
	return true
}
