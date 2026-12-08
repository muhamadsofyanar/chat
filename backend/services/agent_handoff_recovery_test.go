package services

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/cloudwego/eino/components/tool"
	"wa-assistant/backend/models"
)

func recoveryAnswerTool(t *testing.T, state *agentTurnState) func(answerCheckInput) answerCheckResult {
	t.Helper()
	tools, err := makeAnswerTools(1, state)
	if err != nil {
		t.Fatal(err)
	}
	var check tool.InvokableTool
	for _, candidate := range tools {
		info, err := candidate.Info(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		if info.Name == "check_answer" {
			check = candidate.(tool.InvokableTool)
		}
	}
	if check == nil {
		t.Fatal("answer check tool unavailable")
	}
	return func(input answerCheckInput) answerCheckResult {
		t.Helper()
		raw, err := json.Marshal(input)
		if err != nil {
			t.Fatal(err)
		}
		out, err := check.InvokableRun(context.Background(), string(raw))
		if err != nil {
			t.Fatal(err)
		}
		var result answerCheckResult
		if err := json.Unmarshal([]byte(out), &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
}

func TestAnswerRecoveryPointsToMissingVersionEvidence(t *testing.T) {
	db := agenticTestDB(t)
	sources := []models.Knowledge{
		{ID: 28, AgentID: 1, Question: "Apa yang didapat dari kelas ini?", Answer: "Akses materi, source code dan sertifikat.", SourceURL: "https://example.com/masterclass-laravel-12", Active: true, ReviewStatus: "published", Scope: "general"},
		{ID: 30, AgentID: 1, Question: "Siapa yang cocok mengikuti kursus Laravel 12?", Answer: "Programmer PHP dan web developer pemula.", Active: true, ReviewStatus: "published", Scope: "general"},
		{ID: 41, AgentID: 2, Question: "Harga Laravel 99", Answer: "Produk lain Rp99.", Active: true, ReviewStatus: "published", Scope: "general"},
	}
	if err := db.Create(&sources).Error; err != nil {
		t.Fatal(err)
	}
	s := &agentTurnState{reviewAnswer: approveTestAnswer, userMessage: "jual apa", knowledge: sources, policy: responsePolicyForLength(selectAIResponsePolicy("jual apa", "", "", 1), "short", "jual apa")}
	input := answerCheckInput{Answer: "Ada kursus Laravel 12 dengan akses materi, source code dan sertifikat.", Kind: "answer", SourceIDs: []uint{28}}
	out := s.checkAnswer(context.Background(), 1, input)
	if out.Issue != "unsupported_numbers" || s.approved != nil {
		t.Fatal("URL must not prove a product version by itself")
	}
	if !strings.Contains(out.Guidance, "12") || !strings.Contains(out.Guidance, "30") {
		t.Fatalf("agent cannot tell which fact or source needs repair: %s", out.Guidance)
	}
	input.SourceIDs = []uint{28, 30}
	if out := s.checkAnswer(context.Background(), 1, input); !out.Approved {
		t.Fatalf("selected version evidence not accepted: %s", out.Issue)
	}
	input.Answer = "Ada kursus Laravel 99."
	input.SourceIDs = []uint{28}
	out = s.checkAnswer(context.Background(), 1, input)
	if out.Approved || !strings.Contains(out.Guidance, "99") || strings.Contains(out.Guidance, "41") {
		t.Fatal("repair must not borrow another assistant's source")
	}
}

func TestAnswerRecoveryRecognizesCasualGreetingWithoutMaskingBusinessIntent(t *testing.T) {
	agenticTestDB(t)
	for _, message := range []string{"haii", "haaiii kak 👋", "halooo", "hellooo admin", "hii"} {
		policy := responsePolicyForLength(selectAIResponsePolicy(message, "", "", 1), "short", message)
		s := &agentTurnState{reviewAnswer: approveTestAnswer, userMessage: message, policy: policy}
		out := s.checkAnswer(context.Background(), 1, answerCheckInput{Answer: "Hai kak, ada yang bisa saya bantu? 😊", Kind: "social"})
		if !out.Approved || policy.PreferenceSource != "greeting" {
			t.Errorf("greeting %q incorrectly needs business evidence: %s", message, out.Issue)
		}
	}
	for _, message := range []string{"haii jual apa", "halooo berapa harganya", "hii stok ada?"} {
		if selectAIResponsePolicy(message, "", "", 1).Name == "social" {
			t.Errorf("business question bypasses retrieval: %s", message)
		}
	}
}

func TestAnswerRecoveryKeepsLinkIdentifiersSeparateFromBusinessNumbers(t *testing.T) {
	db := agenticTestDB(t)
	k := models.Knowledge{AgentID: 1, Question: "Di mana halaman kelas web?", Answer: "Informasi kelas web ada di halaman resmi.", SourceURL: "https://example.com/kelas/99000", Active: true, ReviewStatus: "published", Scope: "general"}
	if err := db.Create(&k).Error; err != nil {
		t.Fatal(err)
	}
	s := &agentTurnState{reviewAnswer: approveTestAnswer, userMessage: "link kelasnya mana", knowledge: []models.Knowledge{k}, policy: responsePolicyForLength(selectAIResponsePolicy("link kelasnya mana", "", "", 1), "short", "link kelasnya mana")}
	input := answerCheckInput{Answer: "Ini halaman resmi kelas web: " + k.SourceURL, Kind: "answer", SourceIDs: []uint{k.ID}}
	if out := s.checkAnswer(context.Background(), 1, input); !out.Approved {
		t.Fatalf("a verified URL is rejected as a price: %s", out.Issue)
	}
	input.Answer = "Harga kelas web Rp99.000."
	if out := s.checkAnswer(context.Background(), 1, input); out.Issue != "unsupported_numbers" || s.approved != nil {
		t.Fatal("numeric URL path must never become a price")
	}
	input.Answer = "Ini halaman resmi kelas web: https://example.com/kelas/88000"
	if out := s.checkAnswer(context.Background(), 1, input); out.Issue != "unsupported_links" {
		t.Fatal("an invented link identifier was accepted")
	}
}

func TestAnswerRecoveryRemainsBoundedForBadFactsAndEndlessFormatting(t *testing.T) {
	db := agenticTestDB(t)
	k := models.Knowledge{AgentID: 1, Question: "Apa itu Masterclass Laravel 12?", Answer: "Masterclass Laravel 12 adalah kursus web.", Active: true, ReviewStatus: "published", Scope: "general"}
	if err := db.Create(&k).Error; err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		answer   string
		attempts int
	}{
		{"Masterclass Laravel 99 adalah kursus web.", 6},
		{"Halo kak! Kami menjual Masterclass Laravel 12. Kursus web. Mau dibantu?", 6},
	} {
		s := &agentTurnState{reviewAnswer: approveTestAnswer, userMessage: "jual apa", knowledge: []models.Knowledge{k}, policy: responsePolicyForLength(selectAIResponsePolicy("jual apa", "", "", 1), "short", "jual apa")}
		check := recoveryAnswerTool(t, s)
		for i := 0; i <= tc.attempts; i++ {
			out := check(answerCheckInput{Answer: tc.answer, Kind: "answer", SourceIDs: []uint{k.ID}})
			if out.Approved || (i == tc.attempts && out.Issue != "check_budget_exhausted") || (i < tc.attempts && out.Issue == "check_budget_exhausted") {
				t.Fatalf("unexpected budget outcome at %d/%d: %+v", i, tc.attempts, out)
			}
		}
	}
}

// The fresh-conversation failure needed a numeric source repair before two
// semantic repairs. Only calls that actually review meaning spend that budget.
func TestAnswerRecoveryPreflightLeavesRoomForSemanticRepairs(t *testing.T) {
	db := agenticTestDB(t)
	sources := []models.Knowledge{
		{ID: 28, AgentID: 1, Question: "Apa yang didapat dari kelas ini?", Answer: "Akses materi dan source code.", Active: true, ReviewStatus: "published", Scope: "general"},
		{ID: 30, AgentID: 1, Question: "Siapa yang cocok mengikuti kursus Laravel 12?", Answer: "Programmer PHP dan web developer pemula.", Active: true, ReviewStatus: "published", Scope: "general"},
		{ID: 12, AgentID: 1, Question: "Berapa harga source code WA Blast?", Answer: "Harga Rp199.000.", Active: true, ReviewStatus: "published", Scope: "general"},
		{ID: 14, AgentID: 1, Question: "Apa fitur WA Blast?", Answer: "Pengiriman pesan massal dan balas chat otomatis.", Active: true, ReviewStatus: "published", Scope: "general"},
	}
	if err := db.Create(&sources).Error; err != nil {
		t.Fatal(err)
	}
	s := &agentTurnState{reviewAnswer: approveTestAnswer, userMessage: "jual apa", knowledge: sources, policy: responsePolicyForLength(selectAIResponsePolicy("jual apa", "", "", 1), "short", "jual apa")}
	reviews := 0
	s.reviewAnswer = func(_ context.Context, _, answer, evidence string) (answerEvidenceReview, error) {
		reviews++
		if strings.Contains(answer, "POS") {
			return answerEvidenceReview{UnsupportedClaims: []string{"sistem POS"}}, nil
		}
		if !strings.Contains(evidence, "balas chat otomatis") {
			return answerEvidenceReview{UnsupportedClaims: []string{"balas chat otomatis"}}, nil
		}
		return answerEvidenceReview{Supported: true}, nil
	}
	check := recoveryAnswerTool(t, s)
	for _, tc := range []struct {
		answer string
		ids    []uint
		issue  string
	}{
		{"Kami menjual kelas Laravel 12, WA Blast dan sistem POS.", []uint{28, 12}, "unsupported_numbers"},
		{"Kami menjual kelas Laravel 12, WA Blast dan sistem POS.", []uint{28, 30, 12}, "unsupported_claims"},
		{"Kami menjual kelas Laravel 12 dan WA Blast untuk balas chat otomatis.", []uint{28, 30, 12}, "unsupported_claims"},
		{"Kami menjual kelas Laravel 12 dan WA Blast untuk balas chat otomatis.", []uint{28, 30, 12, 14}, ""},
	} {
		if out := check(answerCheckInput{Answer: tc.answer, SourceIDs: tc.ids, Kind: "answer"}); out.Issue != tc.issue || out.Approved != (tc.issue == "") {
			t.Fatalf("source repair prevented verification: got=%s want=%s", out.Issue, tc.issue)
		}
	}
	if reviews != 3 || s.approved == nil {
		t.Fatalf("expected three semantic reviews and final approval, got %d", reviews)
	}
}

func TestAnswerRecoveryLimitsActualSemanticReviews(t *testing.T) {
	db := agenticTestDB(t)
	k := models.Knowledge{AgentID: 1, Question: "Apa syarat retur?", Answer: "Barang belum dipakai.", Active: true, ReviewStatus: "published", Scope: "general"}
	if err := db.Create(&k).Error; err != nil {
		t.Fatal(err)
	}
	s := &agentTurnState{reviewAnswer: approveTestAnswer, userMessage: k.Question, knowledge: []models.Knowledge{k}, policy: responsePolicyForLength(selectAIResponsePolicy(k.Question, "", "", 1), "short", k.Question)}
	reviews := 0
	s.reviewAnswer = func(context.Context, string, string, string) (answerEvidenceReview, error) {
		reviews++
		return answerEvidenceReview{UnsupportedClaims: []string{"Barang boleh sudah dipakai"}}, nil
	}
	check := recoveryAnswerTool(t, s)
	for i := 0; i < 4; i++ {
		out := check(answerCheckInput{Answer: "Barang boleh sudah dipakai.", SourceIDs: []uint{k.ID}, Kind: "answer"})
		if out.Approved || (i == 3 && out.Issue != "check_budget_exhausted") {
			t.Fatalf("semantic review limit bypassed: %+v", out)
		}
	}
	if reviews != 3 {
		t.Fatalf("expensive reviews not bounded: %d", reviews)
	}
}

func TestAnswerRecoveryRequestsMissingEvidenceBeforeFormatting(t *testing.T) {
	agenticTestDB(t)
	s := &agentTurnState{reviewAnswer: approveTestAnswer, userMessage: "anda jual apa", policy: responsePolicyForLength(selectAIResponsePolicy("anda jual apa", "", "", 1), "short", "anda jual apa")}
	out := recoveryAnswerTool(t, s)(answerCheckInput{Answer: "Halo kak! Kami menjual aplikasi POS. Bisa beli online. Mau dibantu?", Kind: "answer"})
	if out.Issue != "missing_evidence" {
		t.Fatalf("agent wastes formatting retries before retrieval: %s", out.Issue)
	}
}

// Replays the failure pattern in f22cfd7f: style, missing version evidence,
// style, then a corrected draft. Formatting must not consume all fact checks.
func TestAnswerRecoveryStyleDoesNotExhaustEvidenceChecks(t *testing.T) {
	db := agenticTestDB(t)
	k := models.Knowledge{AgentID: 1, Question: "Apa itu Masterclass Laravel 12?", Answer: "Masterclass Laravel 12 adalah kursus pemrograman web.", Active: true, ReviewStatus: "published", Scope: "general"}
	if err := db.Create(&k).Error; err != nil {
		t.Fatal(err)
	}
	s := &agentTurnState{reviewAnswer: approveTestAnswer, userMessage: "jual apa", knowledge: []models.Knowledge{k}, policy: responsePolicyForLength(selectAIResponsePolicy("jual apa", "", "", 1), "short", "jual apa")}
	check := recoveryAnswerTool(t, s)
	for _, tc := range []struct{ answer, issue string }{
		{"Halo kak! Kami menjual Masterclass Laravel 12. Kursus pemrograman web. Mau dibantu?", "response_too_long"},
		{"Kami menjual Masterclass Laravel 13, kursus pemrograman web.", "unsupported_numbers"},
		{"Halo kak! Kami menjual Masterclass Laravel 12. Kursus pemrograman web. Mau dibantu?", "response_too_long"},
		{"Kami menjual Masterclass Laravel 12, kursus pemrograman web.", ""},
	} {
		out := check(answerCheckInput{Answer: tc.answer, Kind: "answer", SourceIDs: []uint{k.ID}})
		if out.Issue != tc.issue || out.Approved != (tc.issue == "") {
			t.Fatalf("corrected answer still blocked: issue=%s want=%s", out.Issue, tc.issue)
		}
	}
	if s.approved == nil || s.answerChecks != 4 {
		t.Fatal("repaired answer was not approved")
	}
}
