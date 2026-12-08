package handlers

import (
	"encoding/json"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func TestGroupParticipantPhoneSurvivesLiveAndHistoryWithoutSavedContact(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}, &models.GroupGuardConfig{}); err != nil {
		t.Fatal(err)
	}
	const group = "120363000000001@g.us"
	const participant = "628111111111@s.whatsapp.net"
	at := time.Now().Truncate(time.Second)
	handleGroupMessage(1, services.GroupMessageMeta{GroupJID: group, SenderJID: participant, SenderName: "Budi", Text: "Halo grup", MessageID: "live", Timestamp: at})
	_, _, err := OnWAHistorySync(1, []services.HistoricalMessage{{Sender: group, ParticipantJID: participant, PushName: "Budi", Text: "📄 video.mp4", MediaType: "document", FileName: "video.mp4", WAMsgID: "history", Timestamp: at.Add(-time.Hour)}})
	if err != nil {
		t.Fatal(err)
	}
	r := gin.New()
	r.Use(func(c *gin.Context) { c.Set("tenant_id", uint(1)); c.Set("role", "admin") })
	r.GET("/agents/:id/conversation", InboxConversation)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/agents/1/conversation?sender="+group, nil))
	var result struct {
		Data []struct {
			Name string `json:"participant_name"`
			JID  string `json:"participant_jid"`
		} `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if w.Code != 200 || len(result.Data) != 2 {
		t.Fatalf("conversation status=%d rows=%d", w.Code, len(result.Data))
	}
	for _, row := range result.Data {
		if row.Name != "+628111111111" || row.JID != participant {
			t.Fatalf("sender identity missing: %+v", row)
		}
	}
}

func TestGroupSystemActivitiesDoNotCountAsCustomerOrCSReplies(t *testing.T) {
	db := workflowTestDB(t)
	for _, row := range []models.ChatHistory{
		{AgentID: 1, Sender: "120363000000001@g.us", Message: "Halo"},
		{AgentID: 1, Sender: "120363000000001@g.us", Message: "Budi menyematkan pesan", MediaType: "system"},
		{AgentID: 1, Sender: "120363000000001@g.us", Message: "Anda menyematkan pesan", MediaType: "system", FromHuman: true},
	} {
		if err := db.Create(&row).Error; err != nil {
			t.Fatal(err)
		}
	}
	w := workflowRequest(t, AgentAnalytics, nil, gin.Params{{Key: "id", Value: "1"}})
	var result struct {
		Incoming int `json:"total_incoming"`
		Human    int `json:"human_replies"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if w.Code != 200 || result.Incoming != 1 || result.Human != 0 {
		t.Fatalf("system events inflated chat counters: %+v", result)
	}
}
