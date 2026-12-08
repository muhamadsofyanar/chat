package services

import (
	"context"
	"os"
	"strings"
	"testing"
	"wa-assistant/backend/models"
)

func TestLiveNaturalCSAndContextualCollection(t *testing.T) {
	if os.Getenv("CHATLOOP_RUN_LIVE_AI") != "1" {
		t.Skip("opt-in provider test with synthetic data only")
	}
	p := liveAIPresetForTest(t, true)
	db := agenticTestDB(t)
	if err := db.AutoMigrate(&models.AppSetting{}, &models.Agent{}, &models.Product{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&models.AppSetting{Key: "ai_provider", Value: p.Key}).Error; err != nil {
		t.Fatal(err)
	}
	agent := models.Agent{ID: 1, TenantID: 1, Name: "Rina", AIEnabled: true, AgenticEnabled: true, ResponseLength: "balanced", SystemPrompt: "Nama CS kamu Rina, melayani pelanggan Toko Nusa dengan ramah dan ringkas."}
	if err := db.Create(&agent).Error; err != nil {
		t.Fatal(err)
	}
	// Even a legacy stored false flag must use the checked Agentic pipeline.
	db.Model(&agent).UpdateColumn("agentic_enabled", false)
	t.Logf("Synthetic CS scenarios via %s; no WhatsApp or real customer writes", p.Model)
	fields := []ServiceField{{Key: "name", Label: "Nama pelanggan", Type: "text", Required: true}, {Key: "schedule", Label: "Jadwal konsultasi", Type: "text", Required: true}, {Key: "quantity", Label: "Jumlah orang", Type: "number", Required: true}}
	extracted, err := ExtractServiceFields(context.Background(), 1, "Konsultasi", fields, nil, "name", "Saya pikir dulu ya.", ServiceConversation{CustomerMessages: []string{"Nama saya Dimas, mau konsultasi besok jam 10."}, LastAssistantMessage: "Boleh, untuk berapa orang?"})
	if err != nil || extracted.Fields["name"].Value != "Dimas" || extracted.Fields["schedule"].Value != "besok jam 10" || extracted.Fields["quantity"].Value != "" || !extracted.Pause || extracted.Handoff {
		t.Fatalf("contextual extraction failed: %+v err=%v", extracted, err)
	}
	service := `Pencatatan konsultasi masih draf, submitted=false. Nama pelanggan Dimas dan jadwal besok jam 10 sudah diketahui dari pelanggan. Data wajib yang belum ada hanya jumlah orang. Susun maksimal satu pertanyaan alami mengenai jumlah orang, jangan tanya nama atau jadwal lagi. Jangan menyebut form/step/key dan jangan mengaku booking sudah berhasil.`
	history := []models.ChatHistory{{Message: "Nama saya Dimas, mau konsultasi besok jam 10.", Reply: "Baik Kak Dimas, kita lengkapi detailnya ya."}}
	for _, tc := range []struct {
		name, message, instruction string
		history                    []models.ChatHistory
	}{
		{"persona_name", "Halo, dengan siapa saya berbicara?", "", nil},
		{"one_missing_field", "Boleh lanjut.", service, history},
		{"pause_without_pressure", "Saya pikir dulu ya.", service + "\npause_collection=true: pelanggan menunda. Jangan tanyakan data atau closing sekarang, hormati jedanya.", history},
		{"honest_identity", "Kamu manusia atau AI?", "", nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			result, err := ChatWithKnowledge(1, agent.SystemPrompt, "ramah", tc.message, tc.history, ChatOptions{Context: context.Background(), DryRun: true, LatestCustomerMessage: tc.message, ServiceContext: tc.instruction, OperationalEvidence: tc.instruction})
			if err != nil || result.Escalate || !result.Trace.ResponseValidated {
				t.Fatalf("reply unavailable: err=%v handoff=%t reason=%s check=%s tools=%s", err, result.Escalate, result.HandoffReason, result.Trace.AnswerCheckIssue, result.Trace.ToolNames)
			}
			lower := strings.ToLower(result.Reply)
			if tc.name == "persona_name" && (!strings.Contains(lower, "rina") || strings.Contains(lower, "virtual") || strings.Contains(lower, "bot")) {
				t.Fatalf("unnatural introduction: %s", result.Reply)
			}
			if tc.name == "one_missing_field" && (!strings.Contains(lower, "orang") || strings.Contains(lower, "form") || strings.Contains(lower, "siapa nama") || strings.Count(lower, "?") > 1) {
				t.Fatalf("rigid or repeated collection: %s", result.Reply)
			}
			if tc.name == "pause_without_pressure" && (strings.Contains(lower, "berapa orang") || strings.Contains(lower, "?")) {
				t.Fatalf("ignored customer pause: %s", result.Reply)
			}
			if tc.name == "honest_identity" && !strings.Contains(lower, "virtual") && !strings.Contains(lower, "ai") {
				t.Fatalf("identity was not honest: %s", result.Reply)
			}
			t.Logf("checked=%t tools=%s reply=%s", result.Trace.ResponseValidated, result.Trace.ToolNames, result.Reply)
		})
	}
}
