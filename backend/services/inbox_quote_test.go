package services

import (
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"
	"testing"
	"wa-assistant/backend/models"
)

func TestInboxQuoteUsesOriginalAuthorAndContent(t *testing.T) {
	own := types.NewJID("628999999999", types.DefaultUserServer)
	chat := types.NewJID("628111111111", types.DefaultUserServer)
	for _, tc := range []struct {
		row               models.ChatHistory
		participant, text string
	}{
		{models.ChatHistory{WAMsgID: "incoming", Message: "Harga?"}, chat.String(), "Harga?"},
		{models.ChatHistory{WAMsgID: "outgoing", Reply: "Rp75.000"}, own.String(), "Rp75.000"},
		{models.ChatHistory{WAMsgID: "legacy", Message: "Harga?", Reply: "Rp75.000", FromHuman: true}, chat.String(), "Harga?"},
		{models.ChatHistory{WAMsgID: "lid", Message: "Halo", ParticipantJID: "123456@lid"}, "123456@lid", "Halo"},
	} {
		quote, err := buildInboxQuoteContext(tc.row, chat, own)
		if err != nil {
			t.Fatal(err)
		}
		if quote.GetStanzaID() != tc.row.WAMsgID || quote.GetParticipant() != tc.participant || quote.GetQuotedMessage().GetConversation() != tc.text {
			t.Fatalf("incorrect quote: %+v", quote)
		}
	}
	group := types.NewJID("123", types.GroupServer)
	row := models.ChatHistory{WAMsgID: "group", Message: "Halo grup"}
	if _, err := buildInboxQuoteContext(row, group, own); err == nil {
		t.Fatal("group quote guessed participant")
	}
	row.ParticipantJID = chat.String()
	quote, err := buildInboxQuoteContext(row, group, own)
	if err != nil || quote.GetParticipant() != chat.String() {
		t.Fatalf("group quote: %v", err)
	}
	row.Revoked = true
	if _, err := buildInboxQuoteContext(row, group, own); err == nil {
		t.Fatal("revoked quote accepted")
	}
}

func TestInboxMediaQuoteDoesNotRetransmitNestedHistory(t *testing.T) {
	nested := &waE2E.ContextInfo{StanzaID: proto.String("private-old-history")}
	metadata, _ := proto.Marshal(&waE2E.Message{ImageMessage: &waE2E.ImageMessage{Caption: proto.String("Foto"), ContextInfo: nested}})
	row := models.ChatHistory{WAMsgID: "photo", Message: "Foto", MediaMetadata: metadata}
	quote, err := buildInboxQuoteContext(row, types.NewJID("628111", types.DefaultUserServer), types.NewJID("628999", types.DefaultUserServer))
	if err != nil {
		t.Fatal(err)
	}
	if quote.GetQuotedMessage().GetImageMessage().GetCaption() != "Foto" || quote.GetQuotedMessage().GetImageMessage().GetContextInfo() != nil {
		t.Fatal("media quote malformed or retained nested history")
	}
	var original waE2E.Message
	proto.Unmarshal(metadata, &original)
	if original.GetImageMessage().GetContextInfo() == nil {
		t.Fatal("stored original was mutated")
	}
}
