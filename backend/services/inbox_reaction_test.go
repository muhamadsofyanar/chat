package services

import (
	"testing"

	"go.mau.fi/whatsmeow/types"
	"wa-assistant/backend/models"
)

func TestValidateReactionEmoji(t *testing.T) {
	for _, emoji := range []string{"", "👍", "❤️", "😂", "🙏", "👍🏽", "❤️‍🔥", "🇮🇩"} {
		if !ValidateReactionEmoji(emoji) {
			t.Fatalf("emoji valid ditolak: %q", emoji)
		}
	}
	for _, emoji := range []string{"halo", "👍 bagus", "123", "👍👍👍👍👍👍👍👍👍👍👍👍👍👍👍👍👍"} {
		if ValidateReactionEmoji(emoji) {
			t.Fatalf("emoji tidak valid diterima: %q", emoji)
		}
	}
}

func TestReactionAuthorJID(t *testing.T) {
	own := types.NewJID("628999999999", types.DefaultUserServer)
	chat := types.NewJID("628111111111", types.DefaultUserServer)
	for _, tc := range []struct {
		row    models.ChatHistory
		chat   types.JID
		author string
	}{
		{models.ChatHistory{WAMsgID: "incoming", Message: "Harga?"}, chat, chat.String()},
		{models.ChatHistory{WAMsgID: "outgoing", Reply: "Rp75.000"}, chat, own.String()},
		{models.ChatHistory{WAMsgID: "legacy", Message: "Harga?", Reply: "Rp75.000", FromHuman: true}, chat, chat.String()},
		{models.ChatHistory{WAMsgID: "lid", Message: "Halo", ParticipantJID: "123456@lid"}, chat, "123456@lid"},
	} {
		author, err := reactionAuthorJID(tc.row, tc.chat, own)
		if err != nil {
			t.Fatal(err)
		}
		if author.String() != tc.author {
			t.Fatalf("author salah: got %q want %q", author.String(), tc.author)
		}
	}
	group := types.NewJID("123", types.GroupServer)
	row := models.ChatHistory{WAMsgID: "group", Message: "Halo grup"}
	if _, err := reactionAuthorJID(row, group, own); err == nil {
		t.Fatal("reaksi grup menebak partisipan")
	}
	row.ParticipantJID = chat.String()
	author, err := reactionAuthorJID(row, group, own)
	if err != nil || author.String() != chat.String() {
		t.Fatalf("reaksi grup: %v", err)
	}
	row.Revoked = true
	if _, err := reactionAuthorJID(row, group, own); err == nil {
		t.Fatal("reaksi untuk pesan terhapus diterima")
	}
}
