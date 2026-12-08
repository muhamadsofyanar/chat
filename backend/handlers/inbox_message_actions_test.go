package handlers

import (
	"errors"
	"testing"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/models"
)

func TestInboxRevokeChecksChatDirectionAndWhatsAppResult(t *testing.T) {
	db := workflowTestDB(t)
	rows := []models.ChatHistory{
		{AgentID: 1, Sender: "628111111111", WAMsgID: "incoming", Message: "Halo"},
		{AgentID: 1, Sender: "628111111111", WAMsgID: "legacy", Message: "Harga?", Reply: "Rp75.000", FromHuman: true},
		{AgentID: 1, Sender: "628111111111", WAMsgID: "outgoing", Reply: "Rp75.000"},
		{AgentID: 1, Sender: "628111111111", WAMsgID: "pending", Reply: "Menunggu", DeliveryStatus: "pending_retry"},
		{AgentID: 2, Sender: "628111111111", WAMsgID: "foreign", Reply: "Private"},
	}
	if err := db.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	old := revokeInboxMessage
	t.Cleanup(func() { revokeInboxMessage = old })
	calls := 0
	var sendErr error
	revokeInboxMessage = func(agentID uint, to, messageID string) error { calls++; return sendErr }
	for _, tc := range []struct {
		id, to string
		status int
	}{
		{"incoming", "628111111111", 409}, {"legacy", "628111111111", 409},
		{"outgoing", "628222222222", 404}, {"pending", "628111111111", 409},
		{"foreign", "628111111111", 404}, {"local:3", "628111111111", 404},
	} {
		w := workflowRequest(t, RevokeMessage, map[string]string{"to": tc.to}, gin.Params{{Key: "id", Value: "1"}, {Key: "msgId", Value: tc.id}})
		if w.Code != tc.status {
			t.Fatalf("%s: got %d want %d: %s", tc.id, w.Code, tc.status, w.Body.String())
		}
	}
	if calls != 0 {
		t.Fatal("invalid request reached WhatsApp")
	}
	params := gin.Params{{Key: "id", Value: "1"}, {Key: "msgId", Value: "outgoing"}}
	sendErr = errors.New("WA refused")
	w := workflowRequest(t, RevokeMessage, map[string]string{"to": "628111111111"}, params)
	if w.Code != 502 {
		t.Fatalf("failed send returned %d", w.Code)
	}
	var row models.ChatHistory
	db.First(&row, rows[2].ID)
	if row.Revoked {
		t.Fatal("failed revoke removed message")
	}
	sendErr = nil
	w = workflowRequest(t, RevokeMessage, map[string]string{"to": "628111111111"}, params)
	if w.Code != 200 {
		t.Fatalf("revoke failed: %s", w.Body.String())
	}
	db.First(&row, rows[2].ID)
	if !row.Revoked {
		t.Fatal("successful revoke was not recorded")
	}
	workflowRequest(t, RevokeMessage, map[string]string{"to": "628111111111"}, params)
	if calls != 2 {
		t.Fatal("already revoked message was sent twice")
	}
}

func TestInboxQuoteNeverGuessesNearbyOrSuffixMessage(t *testing.T) {
	rows := []models.ChatHistory{
		{ID: 1, WAMsgID: "prefix-original", Message: "Bukti transfer", MediaType: "image"},
		{ID: 2, WAMsgID: "reply", Reply: "Baik", ReplyTo: "original"},
		{ID: 3, WAMsgID: "valid", Reply: "Siap", ReplyTo: "prefix-original"},
	}
	enrichConversationReplyPreviews(rows)
	if rows[1].ReplyTo != "original" || rows[1].ReplyText != "" {
		t.Fatal("missing quote was replaced with nearby image")
	}
	if rows[2].ReplyText != "Bukti transfer" {
		t.Fatal("exact quote was not enriched")
	}
	rows[0].Revoked = true
	enrichConversationReplyPreviews(rows)
	if rows[2].ReplyText != "Pesan ini dihapus" {
		t.Fatal("revoked quote still exposed old content")
	}
}

func TestInboxSendRejectsForeignQuoteBeforePausingAI(t *testing.T) {
	db := workflowTestDB(t)
	row := models.ChatHistory{AgentID: 1, Sender: "628111111111", WAMsgID: "private", Message: "Private"}
	db.Create(&row)
	w := workflowRequest(t, InboxSend, map[string]string{"to": "628222222222", "message": "Balasan", "reply_to": "private"}, gin.Params{{Key: "id", Value: "1"}})
	if w.Code != 404 {
		t.Fatalf("quote accepted: %d %s", w.Code, w.Body.String())
	}
	var n int64
	db.Model(&models.Contact{}).Count(&n)
	if n != 0 {
		t.Fatal("invalid quote changed contact/AI pause")
	}
}
