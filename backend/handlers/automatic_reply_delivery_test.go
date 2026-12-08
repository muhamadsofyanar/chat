package handlers

import (
	"errors"
	"go.mau.fi/whatsmeow/types"
	"testing"
	"time"
)

func TestAutomaticReplyPartsStripDeviceAddressAndRecheckGuard(t *testing.T) {
	old := sendAutomaticReplyPart
	t.Cleanup(func() { sendAutomaticReplyPart = old })
	sender := types.JID{User: "628111111111", Server: types.DefaultUserServer, Device: 17, RawAgent: 1}
	calls := 0
	allowed := true
	sendAutomaticReplyPart = func(agentID uint, to types.JID, text string, delay time.Duration, check func() error) (string, error) {
		if to.Device != 0 || to.RawAgent != 0 || to.User != sender.User || to.Server != sender.Server {
			t.Fatal("invalid recipient", to)
		}
		if err := check(); err != nil {
			return "", err
		}
		calls++
		if calls == 1 && delay != 1500*time.Millisecond {
			t.Fatal("configured delay lost")
		}
		if calls > 1 && delay != 0 {
			t.Fatal("redundant delay")
		}
		return "fixture", nil
	}
	if err := sendChunked(1, sender, "Bagian satu\n\nBagian dua\n\nBagian tiga", 1500*time.Millisecond, func() bool { return allowed }); err != nil || calls != 3 {
		t.Fatal("parts not sent", calls, err)
	}
	calls = 0
	sendAutomaticReplyPart = func(_ uint, to types.JID, text string, delay time.Duration, check func() error) (string, error) {
		calls++
		allowed = false // Operator takes over during typing delay.
		return "", check()
	}
	if err := sendChunked(1, sender, "Bagian satu\n\nBagian dua", 1500*time.Millisecond, func() bool { return allowed }); !errors.Is(err, errAutomaticReplyPaused) || calls != 1 {
		t.Fatal("takeover ignored", calls, err)
	}
}
