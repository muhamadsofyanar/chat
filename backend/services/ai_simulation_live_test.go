package services

import (
	"context"
	"os"
	"testing"

	"wa-assistant/backend/models"
)

func TestLiveSimulationDiagnostics(t *testing.T) {
	if os.Getenv("CHATLOOP_RUN_LIVE_AI") != "1" {
		t.Skip("opt-in OpenRouter diagnostic acceptance")
	}
	p := liveAIPresetForTest(t)
	db := agenticTestDB(t)
	if err := db.AutoMigrate(&models.AppSetting{}, &models.Agent{}, &models.Product{}); err != nil {
		t.Fatal(err)
	}
	agent := models.Agent{ID: 1, TenantID: 1, Name: "CS Nusa", AgenticEnabled: true, ResponseLength: "short", SystemPrompt: "Asisten virtual toko. Gunakan fakta resmi dan layani dengan jujur."}
	db.Create(&agent)
	source := models.Knowledge{AgentID: 1, Question: "Apa syarat retur?", Answer: "Retur maksimal 7 hari setelah barang diterima. Barang harus belum dipakai dan bukti pembelian wajib disertakan.", Active: true, ReviewStatus: "published", Scope: "general"}
	db.Create(&source)
	InvalidateKB(1)
	store := NewSimulationLogStore(t.TempDir())
	id := NewSimulationID()
	r, err := store.Start(1, id, NewSimulationID(), map[string]any{"question": "Apa syarat retur? Jawab singkat."})
	if err != nil {
		t.Fatal(err)
	}
	result, err := ChatWithKnowledge(1, agent.SystemPrompt, "ramah", "Apa syarat retur? Jawab singkat.", nil, ChatOptions{Context: r.Context(context.Background()), DryRun: true})
	if err != nil || result.Escalate || !result.Trace.ResponseValidated {
		t.Fatalf("answer failed: reason=%s issue=%s err=%v", result.HandoffReason, result.Trace.AnswerCheckIssue, err)
	}
	if !r.Finish("completed", map[string]any{"reply": result.Reply, "provider": result.Trace.Provider, "model": result.Model}) {
		t.Fatal("log not saved")
	}
	record, err := store.Read(1, id)
	if err != nil {
		t.Fatal(err)
	}
	tools, checks, modelCalls := 0, 0, 0
	for _, e := range record.Events {
		if e.Stage == "tool_started" {
			tools++
		}
		if e.Stage == "tool_completed" && e.Name == "check_answer" {
			checks++
		}
		if e.Stage == "model_completed" {
			modelCalls++
		}
	}
	if tools < 2 || checks < 1 || modelCalls < 2 {
		t.Fatal("actual agent execution missing from log")
	}
	t.Logf("model=%s provider=%s events=%d model_calls=%d tools=%d checks=%d chars=%d/%d validated=%t", p.Model, result.Trace.Provider, len(record.Events), modelCalls, tools, checks, len([]rune(result.Reply)), result.Trace.ResponseMaxChars, result.Trace.ResponseValidated)
}
