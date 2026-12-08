package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func completedCorrectionTurn(t *testing.T) gin.Params {
	t.Helper()
	turnID := services.NewSimulationID()
	r, err := simulationLogs.Start(1, turnID, services.NewSimulationID(), nil)
	if err != nil || !r.Finish("completed", nil) {
		t.Fatalf("prepare log: %v", err)
	}
	return gin.Params{{Key: "id", Value: "1"}, {Key: "turnID", Value: turnID}}
}

func TestSimulationCorrectionPublishesOnlyAfterExplicitConflictReview(t *testing.T) {
	db := workflowTestDB(t)
	simulationTestStore(t)
	old := models.Knowledge{AgentID: 1, Question: "Harga paket Pro", Answer: "Harga paket Pro Rp75.000.", Active: true, ReviewStatus: "published", Scope: "general"}
	if err := db.Create(&old).Error; err != nil {
		t.Fatal(err)
	}
	// Warm retrieval first; publication must invalidate this cached old fact.
	services.KnowledgeFor(1)
	params := completedCorrectionTurn(t)
	input := map[string]any{"question": old.Question, "answer": "Harga paket Pro Rp99.000, termasuk pemasangan.", "source_id": old.ID}
	w := workflowRequest(t, SaveSimulationCorrection, input, params)
	var body struct {
		Data models.Knowledge `json:"data"`
	}
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &body) != nil {
		t.Fatalf("draft: %d %s", w.Code, w.Body.String())
	}
	draft := body.Data
	if draft.ID == old.ID || draft.Active || draft.ReviewStatus != "draft" || draft.Source != "correction" || draft.SupersedesID != old.ID {
		t.Fatalf("invalid draft: %+v", draft)
	}
	for i := 0; i < 2; i++ {
		w = workflowRequest(t, SaveSimulationCorrection, input, params)
		if w.Code != 200 {
			t.Fatalf("retry: %s", w.Body.String())
		}
	}
	var count int64
	db.Model(&models.Knowledge{}).Count(&count)
	if count != 2 {
		t.Fatalf("retry duplicated correction: %d", count)
	}
	if got := services.KnowledgeFor(1); len(got) != 1 || got[0].K.ID != old.ID {
		t.Fatal("unreviewed correction reached the model")
	}
	reviewParams := gin.Params{{Key: "id", Value: "1"}, {Key: "kid", Value: fmt.Sprint(draft.ID)}}
	w = workflowRequest(t, ReviewKnowledge, map[string]any{"action": "publish", "expected_updated_at": draft.UpdatedAt}, reviewParams)
	if w.Code != 409 {
		t.Fatalf("old knowledge replaced without review: %d %s", w.Code, w.Body.String())
	}
	w = workflowRequest(t, ReviewKnowledge, map[string]any{"action": "publish", "expected_updated_at": draft.UpdatedAt, "replace_ids": []uint{old.ID}}, reviewParams)
	if w.Code != 200 {
		t.Fatalf("publish: %d %s", w.Code, w.Body.String())
	}
	db.First(&old, old.ID)
	if old.Active || old.ReviewStatus != "archived" || old.Answer != "Harga paket Pro Rp75.000." {
		t.Fatal("old version not safely archived")
	}
	got := services.KnowledgeFor(1)
	if len(got) != 1 || got[0].K.ID != draft.ID || got[0].K.Answer != input["answer"] {
		t.Fatalf("published correction not used by retrieval: %+v", got)
	}
	// Rating, real contacts/orders and customer history are not fabricated.
	db.Model(&models.ChatHistory{}).Count(&count)
	if count != 0 {
		t.Fatal("learning wrote real customer chat")
	}
}

func TestSimulationCorrectionRejectsForeignSourcesAndIncompleteTests(t *testing.T) {
	db := workflowTestDB(t)
	simulationTestStore(t)
	db.Create(&models.Agent{ID: 2, TenantID: 2, Name: "foreign"})
	foreign := models.Knowledge{AgentID: 2, Question: "Private", Answer: "Private fact", Active: true, ReviewStatus: "published"}
	db.Create(&foreign)
	params := completedCorrectionTurn(t)
	w := workflowRequest(t, SaveSimulationCorrection, map[string]any{"question": "Harga", "answer": "Fakta", "source_id": foreign.ID}, params)
	if w.Code != 404 {
		t.Fatalf("foreign source accepted: %d", w.Code)
	}
	params[0].Value = "2"
	w = workflowRequest(t, SaveSimulationCorrection, map[string]any{"question": "Harga", "answer": "Fakta"}, params)
	if w.Code != 404 {
		t.Fatalf("foreign assistant accepted: %d", w.Code)
	}
	turnID := services.NewSimulationID()
	_, err := simulationLogs.Start(1, turnID, services.NewSimulationID(), nil)
	if err != nil {
		t.Fatal(err)
	}
	params = gin.Params{{Key: "id", Value: "1"}, {Key: "turnID", Value: turnID}}
	w = workflowRequest(t, SaveSimulationCorrection, map[string]any{"question": "Harga", "answer": "Fakta"}, params)
	if w.Code != 409 {
		t.Fatalf("unfinished test learned: %d", w.Code)
	}
}

type simulationFlushWriter struct {
	*httptest.ResponseRecorder
	flushed func()
}

func (w *simulationFlushWriter) Flush() {
	w.ResponseRecorder.Flush()
	if w.flushed != nil {
		w.flushed()
	}
}

func TestSimulationSSEFlushesRealToolProgressBeforeFinalResult(t *testing.T) {
	workflowTestDB(t)
	simulationTestStore(t)
	t.Setenv("AI_SIMULATION_LOG_CONTENT", "true")
	turnID := services.NewSimulationID()
	r, err := simulationLogs.Start(1, turnID, services.NewSimulationID(), map[string]any{"question": "private question"})
	if err != nil {
		t.Fatal(err)
	}
	w := &simulationFlushWriter{ResponseRecorder: httptest.NewRecorder()}
	frames := 0
	w.flushed = func() {
		frames++
		if frames == 1 {
			r.Record("tool_started", "search_knowledge", "running", map[string]any{"query": "private query", "system_prompt": "private prompt"})
		}
		if frames == 2 {
			if strings.Contains(w.Body.String(), `"stage":"finished"`) || !strings.Contains(w.Body.String(), "search_knowledge") {
				t.Fatal("progress not flushed before completion")
			}
			r.Finish("completed", map[string]any{"reply": "private answer"})
		}
	}
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("GET", "/events", nil)
	c.Params = gin.Params{{Key: "id", Value: "1"}, {Key: "turnID", Value: turnID}}
	c.Set("tenant_id", uint(1))
	c.Set("user_id", uint(7))
	c.Set("role", "admin")
	StreamSimulationLog(c)
	if frames != 3 || w.Header().Get("X-Accel-Buffering") != "no" || !strings.Contains(w.Body.String(), `"stage":"finished"`) {
		t.Fatalf("stream incomplete: %s", w.Body.String())
	}
	for _, secret := range []string{"private question", "private query", "private prompt", "private answer"} {
		if strings.Contains(w.Body.String(), secret) {
			t.Fatal("stream leaked diagnostic content")
		}
	}
}

func TestSimulationSSEStopsOnDisconnect(t *testing.T) {
	workflowTestDB(t)
	simulationTestStore(t)
	turnID := services.NewSimulationID()
	if _, err := simulationLogs.Start(1, turnID, services.NewSimulationID(), nil); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	w := &simulationFlushWriter{ResponseRecorder: httptest.NewRecorder(), flushed: cancel}
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("GET", "/events", nil).WithContext(ctx)
	c.Params = gin.Params{{Key: "id", Value: "1"}, {Key: "turnID", Value: turnID}}
	c.Set("tenant_id", uint(1))
	c.Set("role", "admin")
	StreamSimulationLog(c)
	if w.Code != 200 {
		t.Fatal("initial stream not sent")
	}
}

func TestSimulationLearningAndStreamRequireAssignedAIManager(t *testing.T) {
	db, user := csWorkspaceDB(t)
	simulationTestStore(t)
	params := completedCorrectionTurn(t)
	turnID := params[1].Value
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.GET("/api/agents/:id/test-chat/logs/:turnID/events", StreamSimulationLog)
	r.POST("/api/agents/:id/test-chat/logs/:turnID/correction", SaveSimulationCorrection)
	for _, id := range []int{1, 2, 3} {
		want := 200
		if id != 1 {
			want = 404
		}
		base := fmt.Sprintf("/api/agents/%d/test-chat/logs/%s", id, turnID)
		if w := csRequest(r, user, "GET", base+"/events", nil); w.Code != want {
			t.Fatalf("stream scope: %d want %d", w.Code, want)
		}
		if w := csRequest(r, user, "POST", base+"/correction", map[string]any{"question": "Syarat retur", "answer": "Barang belum dipakai."}); w.Code != want {
			t.Fatalf("learning scope: %d want %d", w.Code, want)
		}
	}
	db.Model(&user).Update("can_manage_ai", false)
	base := "/api/agents/1/test-chat/logs/" + turnID
	if w := csRequest(r, user, "GET", base+"/events", nil); w.Code != 403 {
		t.Fatal("revoked manager can stream")
	}
	if w := csRequest(r, user, "POST", base+"/correction", map[string]any{"question": "Syarat retur", "answer": "Bebas retur."}); w.Code != 403 {
		t.Fatal("revoked manager can teach AI")
	}
}
