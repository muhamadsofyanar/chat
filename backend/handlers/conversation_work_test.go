package handlers

import (
	"encoding/json"
	"fmt"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"go.mau.fi/whatsmeow/types"
	"gorm.io/gorm"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func conversationWorkTestSetup(t *testing.T) (*gorm.DB, models.User, models.User, *gin.Engine) {
	db, user := csWorkspaceDB(t)
	tid := uint(1)
	other := models.User{ID: 8, TenantID: &tid, Username: "cs-second", Role: "cs", Active: true, Name: "Sari"}
	db.Create(&other)
	db.Create(&models.UserAgentAssignment{TenantID: 1, AgentID: 1, UserID: 8})
	db.Create(&models.ChatHistory{AgentID: 1, Sender: "6281234567890", Message: "Tolong dibantu", CreatedAt: time.Now()})
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.GET("/api/agents/:id/conversation-work", ListConversationWork)
	r.POST("/api/agents/:id/conversation-work/:sender", ChangeConversationWork)
	r.PUT("/api/agents/:id/conversation-work-settings", RequireTenantAdmin(), UpdateConversationSLA)
	return db, user, other, r
}

func TestConversationOwnershipClaimTransferResolveAndScope(t *testing.T) {
	db, user, other, r := conversationWorkTestSetup(t)
	path := "/api/agents/1/conversation-work/6281234567890"
	if w := csRequest(r, user, "GET", "/api/agents/2/conversation-work", nil); w.Code != 404 {
		t.Fatal("foreign queue visible")
	}
	if w := csRequest(r, user, "PUT", "/api/agents/1/conversation-work-settings", map[string]any{"minutes": 30}); w.Code != 403 {
		t.Fatal("CS changed global SLA")
	}
	if w := csRequest(r, user, "POST", path, map[string]any{"action": "claim", "version": 0}); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if !conversationHandledByCS(1, "6281234567890") {
		t.Fatal("claimed chat does not pause AI")
	}
	if w := csRequest(r, other, "POST", path, map[string]any{"action": "claim", "version": 1}); w.Code != 409 {
		t.Fatal("another CS stole chat")
	}
	if w := csRequest(r, user, "POST", path, map[string]any{"action": "transfer", "assigned_user_id": 99, "version": 1}); w.Code != 409 {
		t.Fatal("invalid CS assigned")
	}
	if w := csRequest(r, user, "POST", path, map[string]any{"action": "transfer", "assigned_user_id": user.ID, "version": 1}); w.Code != 409 {
		t.Fatal("transfer to the current owner appeared to succeed")
	}
	if w := csRequest(r, user, "POST", path, map[string]any{"action": "transfer", "assigned_user_id": other.ID, "version": 1}); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	for _, viewer := range []models.User{user, other} {
		w := csRequest(r, viewer, "GET", "/api/agents/1/conversation-work", nil)
		var listed struct {
			Current uint `json:"current_user_id"`
			Data    []struct {
				Owner uint `json:"assigned_user_id"`
			} `json:"data"`
		}
		if json.Unmarshal(w.Body.Bytes(), &listed) != nil || w.Code != 200 || listed.Current != viewer.ID || len(listed.Data) != 1 || listed.Data[0].Owner != other.ID {
			t.Fatal("transfer not visible to both accounts", w.Code)
		}
	}
	if w := csRequest(r, user, "POST", path, map[string]any{"action": "resolve", "version": 2}); w.Code != 409 {
		t.Fatal("previous CS closed transferred chat")
	}
	if w := csRequest(r, other, "POST", path, map[string]any{"action": "resolve", "version": 2}); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if conversationHandledByCS(1, "6281234567890") {
		t.Fatal("resolved chat still pauses AI")
	}
	var work models.ConversationWork
	db.First(&work)
	if work.Status != "resolved" || work.AssignedUserID != 0 || work.WaitingSince != nil {
		t.Fatal("resolve did not release work")
	}
}

func TestConversationConcurrentClaimHasOneWinner(t *testing.T) {
	db, user, other, r := conversationWorkTestSetup(t)
	var wg sync.WaitGroup
	codes := make(chan int, 2)
	for _, u := range []models.User{user, other} {
		wg.Add(1)
		go func(u models.User) {
			defer wg.Done()
			codes <- csRequest(r, u, "POST", "/api/agents/1/conversation-work/6281234567890", map[string]any{"action": "claim", "version": 0}).Code
		}(u)
	}
	wg.Wait()
	close(codes)
	success := 0
	for code := range codes {
		if code == 200 {
			success++
		} else if code != 409 {
			t.Fatal(code)
		}
	}
	var count int64
	db.Model(&models.ConversationWork{}).Count(&count)
	if success != 1 || count != 1 {
		t.Fatal("double ownership", success, count)
	}
}

func TestLegacyHandoffRetainsOwnerWithoutRetroactiveSLA(t *testing.T) {
	db, user, other, r := conversationWorkTestSetup(t)
	sender := "6281234567890"
	db.Create(&models.Handoff{AgentID: 1, Sender: sender, AssignedUserID: user.ID, Status: "handling", CreatedAt: time.Now().Add(-24 * time.Hour)})
	w := csRequest(r, user, "GET", "/api/agents/1/conversation-work", nil)
	var listed struct {
		Data []struct {
			Owner        uint       `json:"assigned_user_id"`
			WaitingSince *time.Time `json:"waiting_since"`
			DueAt        *time.Time `json:"due_at"`
			Version      uint       `json:"version"`
			Overdue      bool       `json:"overdue"`
		} `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &listed); err != nil {
		t.Fatal(err)
	}
	if w.Code != 200 || len(listed.Data) != 1 {
		t.Fatal(w.Code, w.Body.String())
	}
	row := listed.Data[0]
	if row.Owner != user.ID || row.Version != 0 || row.WaitingSince == nil || row.DueAt != nil || row.Overdue {
		t.Fatal("legacy handoff changed", row)
	}
	path := "/api/agents/1/conversation-work/" + sender
	if w := csRequest(r, other, "POST", path, map[string]any{"action": "claim", "version": 0}); w.Code != 409 {
		t.Fatal("legacy owner overwritten")
	}
	if w := csRequest(r, user, "POST", path, map[string]any{"action": "transfer", "assigned_user_id": other.ID, "version": 0}); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	var work models.ConversationWork
	db.First(&work)
	if work.AssignedUserID != other.ID || work.WaitingSince == nil || work.DueAt != nil {
		t.Fatal("legacy transfer lost state", work)
	}
}

func TestConversationSLAStartsAtReceiptSurvivesTransferAndIgnoresHandoffAck(t *testing.T) {
	db, user, other, r := conversationWorkTestSetup(t)
	started := time.Now().Add(-20 * time.Minute).Truncate(time.Second)
	if err := recordConversationIncoming(1, "6281234567890", started.Add(-time.Hour), started); err != nil {
		t.Fatal(err)
	}
	var work models.ConversationWork
	db.First(&work)
	if work.DueAt == nil || !work.DueAt.Equal(started.Add(15*time.Minute)) {
		t.Fatal("timer uses old WA timestamp or wrong target", work)
	}
	due := *work.DueAt
	if err := recordConversationIncoming(1, work.Sender, started.Add(-30*time.Minute), started.Add(5*time.Minute)); err != nil {
		t.Fatal(err)
	}
	db.First(&work, work.ID)
	if !work.DueAt.Equal(due) {
		t.Fatal("another customer message reset SLA")
	}
	w := csRequest(r, user, "GET", "/api/agents/1/conversation-work", nil)
	var listed struct {
		Data []struct {
			Overdue bool `json:"overdue"`
		} `json:"data"`
	}
	json.Unmarshal(w.Body.Bytes(), &listed)
	if w.Code != 200 || len(listed.Data) != 1 || !listed.Data[0].Overdue {
		t.Fatal("overdue missing", w.Body.String())
	}
	path := "/api/agents/1/conversation-work/" + work.Sender
	if w := csRequest(r, user, "POST", path, map[string]any{"action": "claim", "version": work.Version}); w.Code != 200 {
		t.Fatal(w.Code)
	}
	db.First(&work, work.ID)
	if w := csRequest(r, user, "POST", path, map[string]any{"action": "transfer", "assigned_user_id": other.ID, "version": work.Version}); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	db.First(&work, work.ID)
	if !work.DueAt.Equal(due) {
		t.Fatal("transfer reset SLA")
	}
	db.Create(&models.Handoff{AgentID: 1, Sender: work.Sender, Status: "waiting"})
	recordConversationResponse(1, work.Sender, time.Now(), false)
	ack := models.ChatHistory{AgentID: 1, Sender: work.Sender, Reply: "Sebentar ya kak", FromHuman: false, WAMsgID: "hold-ack-echo", CreatedAt: time.Now()}
	db.Create(&ack)
	OnWAOwnMessage(1, types.NewJID(work.Sender, types.DefaultUserServer), services.IncomingMessage{WAMsgID: ack.WAMsgID, Text: ack.Reply, Timestamp: ack.CreatedAt})
	var echoed models.ChatHistory
	db.First(&echoed, ack.ID)
	if echoed.FromHuman {
		t.Fatal("AI echo was relabeled as a CS reply")
	}
	db.First(&work, work.ID)
	if work.WaitingSince == nil {
		t.Fatal("AI hold acknowledgement counted as human response")
	}
	recordConversationResponse(1, work.Sender, time.Now(), true)
	var answered models.ConversationWork
	if err := db.First(&answered, work.ID).Error; err != nil {
		t.Fatal(err)
	}
	if answered.WaitingSince != nil || answered.DueAt != nil {
		t.Fatal("actual CS response did not stop SLA")
	}
}

func TestConversationRevokedAssigneeCanBeReclaimedAndForeignUserHidden(t *testing.T) {
	db, user, other, r := conversationWorkTestSetup(t)
	foreignTenant := uint(2)
	db.Create(&models.User{ID: 9, TenantID: &foreignTenant, Username: "private-person", Name: "SECRET", Role: "admin", Active: true})
	path := "/api/agents/1/conversation-work/6281234567890"
	csRequest(r, user, "POST", path, map[string]any{"action": "claim", "version": 0})
	db.Model(&user).Update("active", false)
	w := csRequest(r, other, "GET", "/api/agents/1/conversation-work", nil)
	var data struct {
		Data []struct {
			Assigned uint `json:"assigned_user_id"`
		} `json:"data"`
		Operators []conversationOperator `json:"operators"`
	}
	json.Unmarshal(w.Body.Bytes(), &data)
	if len(data.Data) != 1 || data.Data[0].Assigned != 0 {
		t.Fatal("inactive CS holds assignment")
	}
	for _, op := range data.Operators {
		if op.ID == 9 || op.ID == user.ID {
			t.Fatal("ineligible operator returned", fmt.Sprint(op.ID))
		}
	}
	if w := csRequest(r, other, "POST", path, map[string]any{"action": "claim", "version": 1}); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
}

func TestConversationTargetChangesOnlyNextWaitingCycleAndResolvedChatReopens(t *testing.T) {
	db, user, _, r := conversationWorkTestSetup(t)
	db.Model(&user).Update("role", "admin")
	sender := "6281234567890"
	now := time.Now().Truncate(time.Second)
	started := now.Add(-5 * time.Minute)
	if err := recordConversationIncoming(1, sender, started, started); err != nil {
		t.Fatal(err)
	}
	settings := "/api/agents/1/conversation-work-settings"
	if w := csRequest(r, user, "PUT", settings, map[string]any{"minutes": 1441}); w.Code != 400 {
		t.Fatal("invalid target accepted")
	}
	if w := csRequest(r, user, "PUT", settings, map[string]any{"minutes": 30}); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	var initial models.ConversationWork
	db.First(&initial)
	if initial.DueAt == nil || !initial.DueAt.Equal(started.Add(15*time.Minute)) {
		t.Fatal("existing deadline changed")
	}
	recordConversationResponse(1, sender, now, true)
	if err := recordConversationIncoming(1, sender, now.Add(time.Second), now.Add(time.Second)); err != nil {
		t.Fatal(err)
	}
	var next models.ConversationWork
	db.First(&next)
	if next.DueAt == nil || !next.DueAt.Equal(now.Add(time.Second+30*time.Minute)) {
		t.Fatal("next cycle missed new target", next)
	}
	if w := csRequest(r, user, "POST", "/api/agents/1/conversation-work/"+sender, map[string]any{"action": "resolve", "version": next.Version}); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if w := csRequest(r, user, "PUT", settings, map[string]any{"minutes": 0}); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if err := recordConversationIncoming(1, sender, now.Add(2*time.Second), now.Add(2*time.Second)); err != nil {
		t.Fatal(err)
	}
	var reopened models.ConversationWork
	db.First(&reopened)
	if reopened.Status != "open" || reopened.AssignedUserID != 0 || reopened.WaitingSince == nil || reopened.DueAt != nil || reopened.ResolvedAt != nil {
		t.Fatal("resolved chat did not reopen with target disabled", reopened)
	}
}
