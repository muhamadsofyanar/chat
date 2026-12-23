package services

import (
	"errors"
	"fmt"
	"strings"
	"testing"

	"go.mau.fi/whatsmeow"
)

func TestStoryOutcomes(t *testing.T) {
	if classifyStoryResult(nil) != nil {
		t.Fatal("accepted result changed")
	}
	for _, test := range []struct {
		err error
		unknown bool
		hint string
	}{
		{whatsmeow.ErrMessageTimedOut, true, "waktu"},
		{fmt.Errorf("%w 403", whatsmeow.ErrServerReturnedError), false, "403"},
		{errors.New("failed to get broadcast list members: failed to get status privacy: private"), false, "Privasi"},
		{errors.New("private"), true, "HP"},
	} {
		err := classifyStoryResult(test.err)
		var unknown *StatusSendUncertainError
		if err == nil || errors.As(err, &unknown) != test.unknown || strings.Contains(err.Error(), "private") || !strings.Contains(err.Error(), test.hint) {
			t.Fatalf("incorrect story outcome: %v", err)
		}
	}
}
