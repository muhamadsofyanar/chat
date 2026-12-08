package handlers

import (
	"bytes"
	"encoding/json"
	"log"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"go.mau.fi/whatsmeow/types"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func TestInboxShowsInternalNotificationRecipientWithoutChangingSettings(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.FollowUpNotificationSetting{}); err != nil {
		t.Fatal(err)
	}
	const operator = "628111111111"
	if err := db.Model(&models.Agent{}).Where("id = 1").Updates(map[string]any{
		"ai_enabled": true, "handoff_notify_enabled": true, "handoff_notify_number": operator,
	}).Error; err != nil {
		t.Fatal(err)
	}
	r := gin.New()
	r.Use(func(c *gin.Context) { c.Set("tenant_id", uint(1)); c.Set("role", "admin") })
	r.GET("/agents/:id/conversation", InboxConversation)
	check := func(sender string, want bool) {
		t.Helper()
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("GET", "/agents/1/conversation?sender="+sender, nil))
		if w.Code != 200 {
			t.Fatalf("conversation: status %d", w.Code)
		}
		var result struct {
			Internal *bool `json:"internal_notification_recipient"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		if result.Internal == nil || *result.Internal != want {
			t.Fatalf("internal notification status must be present and equal %t; got %v", want, result.Internal)
		}
	}
	check(operator, true)
	check("628222222222", false)
	var agent models.Agent
	db.First(&agent, 1)
	if !agent.AIEnabled || !agent.HandoffNotifyEnabled || agent.HandoffNotifyNumber != operator {
		t.Fatal("read-only status changed the saved configuration")
	}
	// Disabling notifications restores this number's ordinary chat status.
	db.Model(&models.Agent{}).Where("id = 1").Update("handoff_notify_enabled", false)
	check(operator, false)
	// Follow-up destinations use the same exception; another agent's settings do not.
	setting := models.FollowUpNotificationSetting{AgentID: 2, Enabled: true, Number: operator}
	if err := db.Create(&setting).Error; err != nil {
		t.Fatal(err)
	}
	check(operator, false)
	db.Model(&setting).Update("agent_id", 1)
	check(operator, true)
	db.Model(&setting).Update("enabled", false)
	check(operator, false)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/agents/999/conversation?sender="+operator, nil))
	if w.Code != 404 {
		t.Fatal("unknown agent exposed conversation status")
	}
}

func TestInternalNotificationIngressExplainsSkipWithoutCallingAI(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.FollowUpNotificationSetting{}, &models.AITurn{}); err != nil {
		t.Fatal(err)
	}
	const operator = "628111111111"
	if err := db.Model(&models.Agent{}).Where("id = 1").Updates(map[string]any{
		"ai_enabled": true, "handoff_notify_enabled": true, "handoff_notify_number": operator,
	}).Error; err != nil {
		t.Fatal(err)
	}
	var output bytes.Buffer
	previous := log.Writer()
	log.SetOutput(&output)
	t.Cleanup(func() { log.SetOutput(previous) })
	// This fixture deliberately has no provider credentials or WhatsApp connection.
	// The internal-number rule must exit before any model or sending path.
	processMessageLocked(1, types.NewJID(operator, types.DefaultUserServer), services.IncomingMessage{
		Text: "Pesan pribadi tidak boleh masuk log", WAMsgID: "internal-fixture", MessagePrelogged: true,
	})
	if !strings.Contains(output.String(), "outcome=skipped reason=internal_notification_recipient") {
		t.Fatal("skipped inbound message has no diagnostic reason")
	}
	if strings.Contains(output.String(), operator) || strings.Contains(output.String(), "Pesan pribadi") {
		t.Fatal("skip log exposes phone number or message text")
	}
	var turns, replies int64
	db.Model(&models.AITurn{}).Count(&turns)
	db.Model(&models.ChatHistory{}).Where("reply <> ''").Count(&replies)
	if turns != 0 || replies != 0 {
		t.Fatal("internal notification triggered a reply or AI turn")
	}
}
