package handlers

import (
	"encoding/json"
	"github.com/gin-gonic/gin"
	"testing"
	"time"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func TestInboxPersistentGroupsAndServiceChatsKeepWhatsAppOrder(t *testing.T) {
	db, user := csWorkspaceDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}, &models.GroupGuardConfig{}, &models.Label{}, &models.ChatLabel{}); err != nil {
		t.Fatal(err)
	}
	at := time.Now().Truncate(time.Second)
	group := "120363000000001@g.us"
	for _, state := range []services.HistoryChatState{
		{Sender: group, Name: "Grup Member", Timestamp: at.Add(-time.Hour), MetadataOnly: true},
		{Sender: "0", Name: "WhatsApp Business", Timestamp: at.Add(-2 * time.Hour)},
		{Sender: "628111111111", Timestamp: at}, // A ghost read state must stay hidden.
	} {
		OnWAHistoryChatState(1, []services.HistoryChatState{state})
	}
	old := at.Add(-10 * time.Hour)
	newerPin := at.Add(-time.Minute)
	olderPin := at.Add(-2 * time.Minute)
	for _, row := range []any{
		&models.InboxReadState{AgentID: 1, Sender: "628222222222", LastMsgAt: &old, Pinned: true, PinChangedAt: &newerPin},
		&models.InboxReadState{AgentID: 1, Sender: "628333333333", LastMsgAt: &at, Pinned: true, PinChangedAt: &olderPin},
		&models.InboxReadState{AgentID: 2, Sender: "120363000000002@g.us", ChatName: "Other account", LastMsgAt: &at},
	} {
		if err := db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.GET("/api/agents/:id/contacts", InboxContacts)
	w := csRequest(r, user, "GET", "/api/agents/1/contacts", nil)
	var body struct {
		Data []struct {
			Sender, Name string
			ReadOnly     bool `json:"read_only"`
		}
	}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	want := []string{"628333333333", "628222222222", group, "0"}
	if w.Code != 200 || len(body.Data) != len(want) {
		t.Fatalf("missing/unexpected threads: %d %s", w.Code, w.Body.String())
	}
	for i, s := range want {
		if body.Data[i].Sender != s {
			t.Fatalf("order[%d]=%s expected %s", i, body.Data[i].Sender, s)
		}
	}
	if body.Data[2].Name != "Grup Member" || body.Data[3].Name != "WhatsApp Business" || !body.Data[3].ReadOnly {
		t.Fatal("persisted metadata lost", body)
	}
}

func TestInboxGroupDiscoveryPreservesUnreadAndNewerActivity(t *testing.T) {
	db, _ := csWorkspaceDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}); err != nil {
		t.Fatal(err)
	}
	at := time.Now().Truncate(time.Second)
	state := models.InboxReadState{AgentID: 1, Sender: "120363000000001@g.us", LastMsgAt: &at, LastReadAt: &at, WhatsAppSynced: true, WhatsAppStateAt: &at, WhatsAppUnreadCount: 4}
	if err := db.Create(&state).Error; err != nil {
		t.Fatal(err)
	}
	OnWAHistoryChatState(1, []services.HistoryChatState{{Sender: state.Sender, Name: "Grup Member", Timestamp: at.Add(-30 * 24 * time.Hour), MetadataOnly: true}})
	db.First(&state, state.ID)
	if state.ChatName != "Grup Member" || state.WhatsAppUnreadCount != 4 || !state.LastMsgAt.Equal(at) || !state.LastReadAt.Equal(at) {
		t.Fatal("discovery changed unread/timeline", state)
	}
}

func TestGroupDiscoveryAndPartialHistoryPreserveArchive(t *testing.T) {
	db, _ := csWorkspaceDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}); err != nil {
		t.Fatal(err)
	}
	sender := "120363000000001@g.us"
	if err := OnWAChatArchive(1, services.ChatArchiveUpdate{Sender: sender, Archived: true, FromHistory: true}); err != nil {
		t.Fatal(err)
	}
	for _, input := range []services.HistoryChatState{
		{Sender: sender, Name: "Group", MetadataOnly: true},
		{Sender: sender},
		{Sender: sender, ArchiveKnown: true},
	} {
		OnWAHistoryChatState(1, []services.HistoryChatState{input})
		var state models.InboxReadState
		if err := db.Where("agent_id = ? AND sender = ?", 1, sender).First(&state).Error; err != nil {
			t.Fatal(err)
		}
		if state.Archived == input.ArchiveKnown {
			t.Fatalf("unexpected archive state: %+v", input)
		}
	}
}
