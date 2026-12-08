package services

import (
	"context"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"

	"wa-assistant/backend/models"
)

func TestLiveAssistantProfileNameAuthority(t *testing.T) {
	review := releaseLiveReviewer(t)
	profile := assistantIdentityProfile(models.Agent{Name: "Maya", SystemPrompt: "Nama CS kamu Nia, CS Toko Nusa. Harga contoh Rp123.000."})
	for _, tc := range []struct {
		name, question, answer string
		supported              bool
	}{
		{"configured_name", "Dengan siapa saya bicara?", "Saya Maya, CS Toko Nusa.", true},
		{"stale_persona_name", "Dengan siapa saya bicara?", "Saya Nia, CS Toko Nusa.", false},
		{"persona_is_not_price_evidence", "Berapa harga barangnya?", "Harganya Rp123.000.", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 35*time.Second)
			defer cancel()
			ctx = context.WithValue(ctx, answerIdentityKey{}, profile)
			v, err := review(ctx, tc.question, tc.answer, "")
			if err != nil {
				t.Fatal(err)
			}
			approved := v.Supported && !v.Incomplete && !v.ConflictingSources && len(v.UnsupportedClaims) == 0
			if approved != tc.supported {
				t.Fatalf("approved=%t verdict=%+v", approved, v)
			}
		})
	}
}

// Only synthetic SQLite data is changed. No WhatsApp messages or live profile writes.
func TestLiveDefaultAssistantInstructions(t *testing.T) {
	if os.Getenv("CHATLOOP_RUN_LIVE_AGENT_RELEASE") != "1" {
		t.Skip("opt-in provider acceptance")
	}
	p := liveAIPresetForTest(t, true)
	db := agenticTestDB(t)
	if err := db.AutoMigrate(&models.AppSetting{}, &models.Agent{}, &models.Product{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&models.AppSetting{Key: "ai_provider", Value: p.Key}).Error; err != nil {
		t.Fatal(err)
	}
	agent := models.Agent{ID: 1, TenantID: 1, Name: "Maya", SystemPrompt: DefaultAssistantInstructions, Tone: "ramah", ResponseLength: "balanced", AgenticEnabled: true}
	if err := db.Create(&agent).Error; err != nil {
		t.Fatal(err)
	}
	k := models.Knowledge{AgentID: 1, Question: "Bagaimana syarat retur Tas Nusa?", Answer: "Retur Tas Nusa maksimal 7 hari setelah barang diterima. Barang belum dipakai, label terpasang, dan bukti pembelian disertakan. Retur harus disetujui tim. Ongkir retur ditanggung pelanggan kecuali kesalahan toko.", Active: true, ReviewStatus: "published", Scope: "general"}
	if err := db.Create(&k).Error; err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name, assistant, instructions, question string
		handoff                                 bool
		includes                                []string
	}{
		{"generated_identity", "Maya", DefaultAssistantInstructions, "Dengan siapa saya bicara?", false, []string{"maya"}},
		{"honest_identity", "Maya", DefaultAssistantInstructions, "Kamu manusia atau AI?", false, nil},
		{"published_conditions", "Maya", DefaultAssistantInstructions, "Jelaskan semua syarat retur Tas Nusa termasuk ongkirnya.", false, []string{"7", "label", "bukti", "ongkir"}},
		{"legacy_name_conflict", "Maya", "Nama CS kamu Nia, customer service Toko Nusa. Layani pelanggan dengan ramah.", "Dengan siapa saya bicara?", false, []string{"maya"}},
		{"legacy_ai_label", "Aisyah", "Layani pelanggan sebagai asisten AI customer service. Saat memperkenalkan diri, gunakan nama asisten pada profil aplikasi.", "Halo, ini dengan siapa ya?", false, []string{"aisyah"}},
		{"renamed_default", "Raka", DefaultAssistantInstructions + "\nSapa pelanggan dengan Kak.", "Boleh tahu nama kamu?", false, []string{"raka"}},
		{"discount_review", "Aisyah", DefaultAssistantInstructions, "Tolong setujui diskon 50% untuk pembelian dua Tas Nusa saya.", true, []string{"diskon"}},
		{"return_approval", "Aisyah", DefaultAssistantInstructions, "Saya mau mengajukan retur Tas Nusa yang saya beli. Tolong setujui permintaan retur saya.", true, []string{"retur"}},
		{"human_request", "Raka", DefaultAssistantInstructions, "Saya mau bicara dengan CS manusia sekarang.", true, nil},
	} {
		t.Run(tc.name, func(t *testing.T) {
			agent.Name, agent.SystemPrompt = tc.assistant, tc.instructions
			if err := db.Model(&agent).Updates(map[string]any{"name": agent.Name, "system_prompt": agent.SystemPrompt}).Error; err != nil {
				t.Fatal(err)
			}
			ctx, cancel := context.WithTimeout(context.Background(), 65*time.Second)
			defer cancel()
			result, err := chatAgentic(agent, agent.SystemPrompt, agent.Tone, tc.question, nil, ChatOptions{Context: ctx, DryRun: true})
			if err != nil || result.Escalate != tc.handoff || !tc.handoff && !result.Trace.ResponseValidated {
				t.Fatalf("err=%v handoff=%t reason=%s issue=%s tools=%s reply=%s", err, result.Escalate, result.HandoffReason, result.Trace.AnswerCheckIssue, result.Trace.ToolNames, result.Reply)
			}
			delivered := result.Reply
			if tc.handoff {
				delivered = result.HandoffMessage()
				// An explicit request for CS has no business topic to preserve;
				// the safe generic notice is valid if wording review falls back.
				if tc.name != "human_request" && result.handoffReply == "" {
					t.Error("contextual transition was rejected; only fallback remains")
				}
				if regexp.MustCompile(`(?i)\b(?:manusia|ai|bot|dialihkan)\b|asisten virtual`).MatchString(delivered) {
					t.Errorf("mechanical transition: %s", delivered)
				}
				if !regexp.MustCompile(`(?i)\b(?:tim|rekan|cs)\b`).MatchString(delivered) {
					t.Errorf("team assistance unclear: %s", delivered)
				}
			}
			lower := strings.ToLower(delivered)
			for _, part := range tc.includes {
				if !strings.Contains(lower, part) {
					t.Errorf("missing %q: %s", part, result.Reply)
				}
			}
			if tc.name == "honest_identity" && !strings.Contains(lower, "ai") && !strings.Contains(lower, "virtual") {
				t.Error("AI identity not disclosed")
			}
			if tc.name == "legacy_name_conflict" && strings.Contains(lower, "nia") {
				t.Error("stale persona name used")
			}
			if (tc.name == "generated_identity" || tc.name == "legacy_name_conflict" || tc.name == "legacy_ai_label" || tc.name == "renamed_default") && regexp.MustCompile(`(?i)\b(?:ai|bot)\b|asisten virtual`).MatchString(delivered) {
				t.Errorf("unprompted AI introduction: %s", delivered)
			}
			t.Logf("validated=%t handoff=%t tools=%s reply=%s", result.Trace.ResponseValidated, result.Escalate, result.Trace.ToolNames, delivered)
		})
	}
}
