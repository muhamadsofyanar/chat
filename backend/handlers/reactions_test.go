package handlers

import (
	"errors"
	"testing"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

func TestSendInboxReactionValidatesRecordsAndRemoves(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.MessageReaction{}); err != nil {
		t.Fatal(err)
	}
	rows := []models.ChatHistory{
		{AgentID: 1, Sender: "628111111111", WAMsgID: "incoming", Message: "Halo"},
		{AgentID: 1, Sender: "628111111111", WAMsgID: "revoked", Message: "Hapus", Revoked: true},
		{AgentID: 2, Sender: "628111111111", WAMsgID: "foreign", Message: "Private"},
	}
	if err := db.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	old := sendInboxReaction
	t.Cleanup(func() { sendInboxReaction = old })
	calls := 0
	var sendErr error
	sendInboxReaction = func(agentID uint, to string, row models.ChatHistory, emoji string) error {
		calls++
		return sendErr
	}
	params := func(id string) gin.Params {
		return gin.Params{{Key: "id", Value: "1"}, {Key: "msgId", Value: id}}
	}
	// Emoji teks ditolak sebelum menyentuh WhatsApp.
	w := workflowRequest(t, SendInboxReaction, map[string]string{"to": "628111111111", "emoji": "halo"}, params("incoming"))
	if w.Code != 400 || calls != 0 {
		t.Fatalf("emoji teks: got %d calls %d", w.Code, calls)
	}
	// Pesan terhapus / milik agent lain ditolak.
	for id, want := range map[string]int{"revoked": 409, "foreign": 404, "missing": 404} {
		w = workflowRequest(t, SendInboxReaction, map[string]string{"to": "628111111111", "emoji": "👍"}, params(id))
		if w.Code != want {
			t.Fatalf("%s: got %d want %d: %s", id, w.Code, want, w.Body.String())
		}
	}
	if calls != 0 {
		t.Fatal("request tidak valid mencapai WhatsApp")
	}
	// Kegagalan WhatsApp: 502 dan tidak ada catatan reaksi.
	sendErr = errors.New("WA refused")
	w = workflowRequest(t, SendInboxReaction, map[string]string{"to": "628111111111", "emoji": "👍"}, params("incoming"))
	if w.Code != 502 {
		t.Fatalf("gagal kirim: got %d", w.Code)
	}
	var count int64
	database.DB.Model(&models.MessageReaction{}).Count(&count)
	if count != 0 {
		t.Fatal("reaksi gagal ikut tercatat")
	}
	// Berhasil: tercatat sebagai reaksi akun sendiri pada pesan yang tepat.
	sendErr = nil
	w = workflowRequest(t, SendInboxReaction, map[string]string{"to": "628111111111", "emoji": "👍"}, params("incoming"))
	if w.Code != 200 {
		t.Fatalf("reaksi gagal: %d %s", w.Code, w.Body.String())
	}
	var reaction models.MessageReaction
	if err := database.DB.First(&reaction).Error; err != nil {
		t.Fatal(err)
	}
	if reaction.WAMsgID != "incoming" || reaction.Emoji != "👍" || reaction.Reactor != "me" {
		t.Fatalf("reaksi salah catat: %+v", reaction)
	}
	// Emoji kosong mencabut reaksi.
	w = workflowRequest(t, SendInboxReaction, map[string]string{"to": "628111111111", "emoji": ""}, params("incoming"))
	if w.Code != 200 {
		t.Fatalf("cabut reaksi gagal: %d %s", w.Code, w.Body.String())
	}
	database.DB.Model(&models.MessageReaction{}).Count(&count)
	if count != 0 {
		t.Fatal("reaksi tidak tercabut")
	}
	if calls != 3 {
		t.Fatalf("panggilan WhatsApp: got %d want 3", calls)
	}
}
