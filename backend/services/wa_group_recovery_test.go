package services

import (
	"testing"
	"time"
)

func TestGroupRecoveryBounded(t *testing.T) {
	w := &waInstance{}
	now := time.Now()
	if !w.reserveGroupRecovery("group", "1", now) || w.reserveGroupRecovery("group", "1", now) {
		t.Fatal("duplicate recovery")
	}
	for _, id := range []string{"2", "3", "4", "5"} {
		if !w.reserveGroupRecovery("group", id, now) {
			t.Fatal("unexpected limit")
		}
	}
	if w.reserveGroupRecovery("group", "6", now) {
		t.Fatal("limit exceeded")
	}
	if !w.reserveGroupRecovery("group", "1", now.Add(5*time.Minute)) {
		t.Fatal("cooldown did not expire")
	}
}
