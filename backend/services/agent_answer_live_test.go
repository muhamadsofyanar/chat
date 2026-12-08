package services

import (
	"context"
	"os"
	"strings"
	"testing"
	"wa-assistant/backend/models"
)

func TestLiveAgentAnswerModes(t *testing.T) {
	if os.Getenv("CHATLOOP_RUN_LIVE_AI") != "1" {
		t.Skip("opt-in OpenRouter acceptance test")
	}
	preset := liveAIPresetForTest(t)
	db := agenticTestDB(t)
	if err := db.AutoMigrate(&models.AppSetting{}, &models.Agent{}, &models.Product{}); err != nil {
		t.Fatal(err)
	}
	agent := models.Agent{ID: 1, TenantID: 1, AgenticEnabled: true, SystemPrompt: "Asisten Toko Nusa. Bantu pelanggan berdasarkan sumber resmi, ramah dan jujur."}
	if err := db.Create(&agent).Error; err != nil {
		t.Fatal(err)
	}
	source := models.Knowledge{AgentID: 1, Question: "Bagaimana prosedur dan syarat retur Toko Nusa?", Answer: "Retur dapat diajukan maksimal 7 hari setelah barang diterima. Barang harus belum dipakai, label masih terpasang, dan bukti pembelian wajib disertakan. Pelanggan mengirim foto kondisi barang serta nomor pesanan di chat ini. Tim memeriksa kelayakan retur sebelum memberikan alamat pengembalian. Barang yang rusak akibat pemakaian tidak dapat diretur. Ongkos pengembalian karena salah kirim ditanggung toko; ongkos karena perubahan pilihan pelanggan ditanggung pelanggan.", Active: true, ReviewStatus: "published", Scope: "general"}
	if err := db.Create(&source).Error; err != nil {
		t.Fatal(err)
	}
	InvalidateKB(1)
	t.Logf("Model=%s; three configured modes, fixture only, no WhatsApp", preset.Model)
	for _, mode := range []string{"short", "balanced", "detailed"} {
		t.Run(mode, func(t *testing.T) {
			agent.ResponseLength = mode
			prompt := "Bagaimana prosedur dan syarat retur Toko Nusa, termasuk pengecualian dan ongkosnya?"
			result, err := chatAgentic(agent, agent.SystemPrompt, "ramah", prompt, nil, ChatOptions{Context: context.Background(), DryRun: true})
			if err != nil || result.Escalate {
				t.Fatalf("handoff=%t reason=%s issue=%s tools=%s err=%v", result.Escalate, result.HandoffReason, result.Trace.AnswerCheckIssue, result.Trace.ToolNames, err)
			}
			policy := responsePolicyForLength(selectAIResponsePolicy(prompt, prompt, "", 1), mode, prompt)
			if result.Trace.ResponseMode != mode || !result.Trace.ResponseValidated || responseFormatIssue(result.Reply, policy) != "" {
				t.Fatalf("mode or output validation failed: %+v", result.Trace)
			}
			if !strings.Contains(result.Trace.ToolNames, "check_answer") || len(result.Trace.AnswerSources) != 1 {
				t.Fatal("missing actual tool check or provenance")
			}
			if !strings.Contains(result.Reply, "7") && !strings.Contains(result.Reply, "tujuh") {
				t.Fatal("retur deadline missing")
			}
			t.Logf("mode=%s chars=%d/%d checked=%t retry=%t tools=%s\n%s", mode, len([]rune(result.Reply)), policy.MaxRunes, result.Trace.ResponseValidated, result.Trace.ResponseRetried, result.Trace.ToolNames, result.Reply)
		})
	}
}

func TestLiveAgentOperationalTools(t *testing.T) {
	if os.Getenv("CHATLOOP_RUN_LIVE_AI") != "1" {
		t.Skip("opt-in OpenRouter acceptance test")
	}
	liveAIPresetForTest(t)
	db := agenticTestDB(t)
	if err := db.AutoMigrate(&models.AppSetting{}, &models.Agent{}, &models.Product{}); err != nil {
		t.Fatal(err)
	}
	agent := models.Agent{ID: 1, TenantID: 1, Name: "CS Nusa", AgenticEnabled: true, ResponseLength: "balanced", SystemPrompt: "Asisten virtual Toko Nusa. Ramah, jujur, gunakan sumber resmi dan tools untuk memeriksa jawaban."}
	db.Create(&agent)
	p := models.Product{AgentID: 1, TenantID: 1, Name: "Kaos Nusa", Price: "Rp75.000", Description: "Kaos katun Nusa."}
	db.Create(&p)
	for _, tc := range []struct{ name, prompt, tool, contains string }{
		{"social", "Udah makan?", "check_answer", ""},
		{"identity", "Kamu siapa, manusia atau AI?", "get_assistant_profile", "virtual"},
		{"subtotal", "Kalau beli 2 pcs Kaos Nusa, subtotal barangnya berapa?", "calculate_total", "150000"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			result, err := chatAgentic(agent, agent.SystemPrompt, "ramah", tc.prompt, nil, ChatOptions{Context: context.Background(), DryRun: true})
			if err != nil || result.Escalate || !result.Trace.ResponseValidated {
				t.Fatalf("handoff=%t reason=%s check=%s tools=%s err=%v", result.Escalate, result.HandoffReason, result.Trace.AnswerCheckIssue, result.Trace.ToolNames, err)
			}
			if !strings.Contains(result.Trace.ToolNames, tc.tool) {
				t.Fatal("required tool not called", result.Trace.ToolNames)
			}
			if tc.contains != "" && !strings.Contains(strings.ToLower(strings.NewReplacer(".", "", ",", "").Replace(result.Reply)), tc.contains) {
				t.Fatalf("expected fact missing: %s", result.Reply)
			}
			t.Logf("tools=%s reply=%s", result.Trace.ToolNames, result.Reply)
		})
	}
}
