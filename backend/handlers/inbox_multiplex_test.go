package handlers

import (
	"bufio"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/models"
)

func TestMultiplexHubOrdersConcurrentAccountsAndReplaysOnlySubscriptions(t *testing.T) {
	hub := inboxEventHub{}
	live, cancel := hub.subscribeManyFrom([]uint{1, 2}, 0, false)
	var wg sync.WaitGroup
	for id := uint(1); id <= 3; id++ {
		wg.Add(1)
		go func(id uint) {
			defer wg.Done()
			for range 60 {
				hub.publish(id, "62811", "incoming", "fixture")
			}
		}(id)
	}
	wg.Wait()
	var last uint64
	for range 120 {
		event := <-live
		if event.Revision <= last || event.AgentID == 3 {
			t.Fatal("out-of-order or cross-account event", event)
		}
		last = event.Revision
	}
	cancel()
	cancel()
	if len(hub.subscribers) != 0 {
		t.Fatal("subscription leaked")
	}
	replay, done := hub.subscribeManyFrom([]uint{1, 2}, 0, true)
	defer done()
	last = 0
	for range 120 {
		event := <-replay
		if event.Revision <= last || event.AgentID == 3 {
			t.Fatal("invalid replay", event)
		}
		last = event.Revision
	}
}

func TestMultiplexHubSlowConsumerGetsResetAndRemainsBounded(t *testing.T) {
	hub := inboxEventHub{}
	live, cancel := hub.subscribeManyFrom([]uint{1, 2}, 0, false)
	defer cancel()
	for range 1000 {
		hub.publish(1, "62811", "incoming", "fixture")
	}
	if len(live) > inboxEventHistoryLimit+32 {
		t.Fatal("unbounded stream")
	}
	if event := <-live; event.Kind != "reset" {
		t.Fatal("missed messages not signalled", event)
	}
	replay, done := hub.subscribeManyFrom([]uint{1, 2}, 0, true)
	defer done()
	if len(replay) > inboxEventHistoryLimit+32 {
		t.Fatal("unbounded replay")
	}
}

func TestMultiplexStreamEnforcesAssignmentAndRevocation(t *testing.T) {
	db, user := csWorkspaceDB(t)
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.GET("/api/inbox/events", InboxEventsMultiplex)
	for _, query := range []string{"1,2", "3", "1,9999"} {
		w := csRequest(r, user, "GET", "/api/inbox/events?agents="+query, nil)
		if w.Code != 403 {
			t.Fatalf("unassigned stream status %d", w.Code)
		}
	}
	db.Create(&models.UserAgentAssignment{TenantID: 1, UserID: user.ID, AgentID: 2})
	server := httptest.NewServer(r)
	defer server.Close()
	request, _ := http.NewRequest("GET", server.URL+"/api/inbox/events?agents=1,2", nil)
	request.Header.Set("Authorization", "Bearer "+issueToken(user))
	client := server.Client()
	client.Timeout = 3 * time.Second
	response, err := client.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	reader := bufio.NewReader(response.Body)
	for {
		line, err := reader.ReadString('\n')
		if err != nil {
			t.Fatal(err)
		}
		if line == "\n" {
			break
		}
	}
	db.Where("user_id = ? AND agent_id = ?", user.ID, 2).Delete(&models.UserAgentAssignment{})
	publishInboxEvent(2, "628111", "incoming")
	if _, err := reader.ReadString('\n'); err == nil || err.Error() != "EOF" {
		t.Fatalf("revoked account still streaming: %v", err)
	}
}

func TestInboxPreviewUsesLatestTimestampThenIDAndIgnoresCRMProfileNames(t *testing.T) {
	db, user := csWorkspaceDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}, &models.GroupGuardConfig{}, &models.Label{}, &models.ChatLabel{}); err != nil {
		t.Fatal(err)
	}
	now := time.Now().Truncate(time.Second)
	for _, row := range []any{
		&models.InboxReadState{AgentID: 1, Sender: "628111", LastMsgAt: &now},
		&models.InboxReadState{AgentID: 1, Sender: "628222", LastMsgAt: &now},
		&models.Contact{AgentID: 1, Number: "628111", Name: "Old push name"},
		&models.ChatHistory{AgentID: 1, Sender: "628111", Message: "Tie older ID", CreatedAt: now},
		&models.ChatHistory{AgentID: 1, Sender: "628111", Message: "Latest by ID", CreatedAt: now},
		&models.ChatHistory{AgentID: 1, Sender: "628111", Message: "Backfilled older", CreatedAt: now.Add(-time.Hour)},
		&models.ChatHistory{AgentID: 1, Sender: "628222", Message: "Other thread", CreatedAt: now},
		&models.ChatHistory{AgentID: 2, Sender: "628111", Message: "Other account", CreatedAt: now.Add(time.Hour)},
	} {
		if err := db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.GET("/api/agents/:id/contacts", InboxContacts)
	w := csRequest(r, user, "GET", "/api/agents/1/contacts", nil)
	var payload struct {
		Data []struct {
			Sender  string
			Name    string
			LastMsg string `json:"last_msg"`
		}
	}
	if err := json.Unmarshal(w.Body.Bytes(), &payload); err != nil || w.Code != 200 || len(payload.Data) != 2 {
		t.Fatalf("invalid response: %d %s", w.Code, w.Body.String())
	}
	for _, row := range payload.Data {
		if row.Name != "" {
			t.Fatal("CRM/profile name leaked into WhatsApp name")
		}
		if row.Sender == "628111" && row.LastMsg != "Latest by ID" {
			t.Fatal("wrong preview", row.LastMsg)
		}
		if row.Sender == "628222" && row.LastMsg != "Other thread" {
			t.Fatal("missing other thread")
		}
	}
}
