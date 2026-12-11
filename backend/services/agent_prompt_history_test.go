package services

import (
	"strings"
	"testing"
	"wa-assistant/backend/models"
)

func TestCodingPortalPromptHistory(t *testing.T) {
	rows := []models.ChatHistory{{Message: strings.Repeat("a", 3000)}, {Message: strings.Repeat("b", 1000)}, {Message: "terbaru"}}
	got := codingPortalPromptHistory(rows)
	if len(got) != 2 || got[1].Message != "terbaru" {
		t.Fatal("recent complete turns must be preserved")
	}
	if len(codingPortalPromptHistory(nil)) != 0 {
		t.Fatal("empty history")
	}
	huge := []models.ChatHistory{{Message: strings.Repeat("x", 5000)}}
	if codingPortalPromptHistory(huge)[0].Message != huge[0].Message {
		t.Fatal("latest turn must remain intact")
	}
}
