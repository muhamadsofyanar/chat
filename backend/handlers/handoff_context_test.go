package handlers

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func TestContextualHandoffRetryKeepsOriginalTransferIdentity(t *testing.T) {
	db := workflowTestDB(t)
	handoff, created, err := saveHandoffDetails(1, "6281", "Bisa beli di sini?", "insufficient_evidence")
	if err != nil || !created || handoff.ID == 0 {
		t.Fatalf("handoff not saved: %v", err)
	}
	again, created, err := saveHandoffDetails(1, "6281", "Tambahan informasi", "insufficient_evidence")
	if err != nil || created || again.ID != handoff.ID {
		t.Fatal("repeat ingress created a second transfer")
	}
	row := models.ChatHistory{AgentID: 1, Sender: "6281", Reply: "Untuk pembelian lewat chat, saya teruskan ke tim agar bisa dipastikan ya, Kak.", ReplyKind: models.ChatReplyKindHandoff, HandoffID: handoff.ID, DeliveryStatus: "pending_retry", CreatedAt: time.Now()}
	if err := db.Create(&row).Error; err != nil {
		t.Fatal(err)
	}
	var saved models.ChatHistory
	if err := db.First(&saved, row.ID).Error; err != nil {
		t.Fatal(err)
	}
	if !retryReplyStillAllowed(saved) {
		t.Fatal("persisted contextual notice cannot be retried while waiting")
	}
	for _, bad := range []models.ChatHistory{
		{AgentID: 1, Sender: "6281", Reply: row.Reply, ReplyKind: models.ChatReplyKindHandoff},
		{AgentID: 2, Sender: "6281", Reply: row.Reply, ReplyKind: models.ChatReplyKindHandoff, HandoffID: handoff.ID},
		{AgentID: 1, Sender: "6282", Reply: row.Reply, ReplyKind: models.ChatReplyKindHandoff, HandoffID: handoff.ID},
		{AgentID: 1, Sender: "6281", Reply: row.Reply},
	} {
		if retryReplyStillAllowed(bad) {
			t.Fatal("text or mismatched transfer identity bypassed the handoff pause")
		}
	}
	if err := db.Model(&handoff).Update("status", "handling").Error; err != nil {
		t.Fatal(err)
	}
	if retryReplyStillAllowed(saved) {
		t.Fatal("late notice would interrupt CS")
	}
	saved.FromHuman = true
	if !retryReplyStillAllowed(saved) {
		t.Fatal("CS reply was blocked")
	}
	saved.FromHuman = false
	if err := db.Delete(&handoff).Error; err != nil {
		t.Fatal(err)
	}
	if retryReplyStillAllowed(saved) {
		t.Fatal("notice survived resume to AI")
	}
	newHandoff, created, err := saveHandoffDetails(1, "6281", "Pertanyaan baru", "customer_request")
	if err != nil || !created || newHandoff.ID == handoff.ID {
		t.Fatalf("new transfer failed: %v", err)
	}
	if retryReplyStillAllowed(saved) {
		t.Fatal("notice from a previous handoff entered a new transfer")
	}
}

type handoffSimulatorTransport func(*http.Request) (*http.Response, error)

func (f handoffSimulatorTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestSimulatorPreservesContextualHandoffWithoutRealQueue(t *testing.T) {
	db := workflowTestDB(t)
	simulationTestStore(t)
	if err := db.AutoMigrate(&models.AppSetting{}, &models.Product{}, &models.ProductOrder{}, &models.ProductCheckoutSession{}, &models.AIForm{}, &models.AIFormSession{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&models.AppSetting{Key: "ai_provider", Value: "deepseek"}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&models.Agent{}).Where("id = ?", 1).Update("agentic_enabled", true).Error; err != nil {
		t.Fatal(err)
	}
	t.Setenv("DEEPSEEK_API_KEY", "fixture-handoff-key")
	t.Setenv("DEEPSEEK_MODEL", "deepseek-flash")
	original := http.DefaultTransport
	t.Cleanup(func() { http.DefaultTransport = original })
	const notice = "Untuk pembelian lewat chat ini, saya teruskan ke tim untuk dikonfirmasi ya, Kak."
	calls := 0
	http.DefaultTransport = handoffSimulatorTransport(func(req *http.Request) (*http.Response, error) {
		if req.URL.Host != "api.deepseek.com" {
			return nil, fmt.Errorf("unexpected fixture request")
		}
		calls++
		var body struct {
			Tools []json.RawMessage `json:"tools"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			return nil, err
		}
		message := map[string]any{"role": "assistant", "content": ""}
		finish := "tool_calls"
		if calls == 1 {
			message["tool_calls"] = []any{map[string]any{"id": "search", "type": "function", "function": map[string]string{"name": "search_knowledge", "arguments": `{"query":"cara membeli"}`}}}
		} else if len(body.Tools) > 0 {
			args, _ := json.Marshal(map[string]string{"reason": "insufficient_evidence", "customer_message": notice})
			message["tool_calls"] = []any{map[string]any{"id": "transfer", "type": "function", "function": map[string]string{"name": "request_handoff", "arguments": string(args)}}}
		} else {
			message["content"], finish = `{"contextual":true,"safe":true,"transfer_clear":true}`, "stop"
		}
		raw, _ := json.Marshal(map[string]any{"id": fmt.Sprint(calls), "choices": []any{map[string]any{"index": 0, "finish_reason": finish, "message": message}}})
		return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": []string{"application/json"}}, Body: io.NopCloser(strings.NewReader(string(raw)))}, nil
	})
	w := workflowRequest(t, TestChat, map[string]any{"message": "Bisa beli di sini?"}, gin.Params{{Key: "id", Value: "1"}})
	var body struct {
		Reply        string
		Escalate     bool
		ResponseKind string `json:"response_kind"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil || w.Code != 200 || body.Reply != notice || !body.Escalate || body.ResponseKind != "handoff" {
		t.Fatalf("simulator replaced the checked handoff message: status=%d body=%s", w.Code, w.Body.String())
	}
	if calls != 3 {
		t.Fatalf("unexpected provider calls: %d", calls)
	}
	var count int64
	if err := db.Model(&models.Handoff{}).Count(&count).Error; err != nil || count != 0 {
		t.Fatal("simulator created a real customer queue")
	}
}

func TestSimulatorProviderFailureUsesSafeHandoffNotice(t *testing.T) {
	db := workflowTestDB(t)
	simulationTestStore(t)
	if err := db.AutoMigrate(&models.AppSetting{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&models.AppSetting{Key: "ai_provider", Value: "deepseek"}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&models.Agent{}).Where("id = ?", 1).Update("agentic_enabled", true).Error; err != nil {
		t.Fatal(err)
	}
	t.Setenv("DEEPSEEK_API_KEY", "")
	w := workflowRequest(t, TestChat, map[string]any{"message": "Bisa beli di sini?"}, gin.Params{{Key: "id", Value: "1"}})
	var body struct {
		Reply    string
		Escalate bool
		Reason   string `json:"handoff_reason"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil || w.Code != 200 || !body.Escalate || body.Reply != services.DefaultHandoffReply || body.Reason != "provider_unavailable" {
		t.Fatalf("provider failure did not mirror customer handoff: status=%d body=%s", w.Code, w.Body.String())
	}
}
