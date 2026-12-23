package handlers

import (
	"testing"
	"wa-assistant/backend/services"
)

func TestVerifiedGroups(t *testing.T) {
	joined := []services.WAGroup{{JID: "123@g.us", Name: "Kelas"}}
	valid := broadcastGuardRecipient{Number: "123@g.us", Name: "Untrusted"}
	rows, err := verifiedGroupRecipients([]broadcastGuardRecipient{valid, valid}, joined)
	if err != nil || len(rows) != 1 || rows[0].Number != valid.Number || rows[0].Name != "Kelas" {
		t.Fatal("group identity or duplicate check failed")
	}
	for _, invalid := range []string{"456@g.us", "123", "123@s.whatsapp.net"} {
		rows, err = verifiedGroupRecipients([]broadcastGuardRecipient{valid, {Number: invalid}}, joined)
		if err == nil || len(rows) != 0 {
			t.Fatal("partial, private or unjoined target accepted")
		}
	}
}
