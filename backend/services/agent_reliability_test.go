package services

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/cloudwego/eino/schema"
	"wa-assistant/backend/models"
)

const reliabilityApprovedVerdict = `{"supported":true,"unsupported_claims":[],"conflict":false,"complete":true,"missing_aspects":[],"conditions":[],"statements":[],"requires_handoff":false}`

func TestQuestionCoverageCannotHideKnownAspect(t *testing.T) {
	const question = "Siapa mentornya? Apakah sertifikat termasuk?"
	const answer = "Nama mentor belum tercantum."
	var base map[string]any
	if err := json.Unmarshal([]byte(reliabilityApprovedVerdict), &base); err != nil {
		t.Fatal(err)
	}
	base["coverage"] = []answerAspectCoverage{{RequestQuote: "Siapa mentornya", AnswerQuote: answer, Status: "unavailable"}}
	bad, _ := json.Marshal(base)
	base["complete"] = false
	base["missing_aspects"] = []string{"Apakah sertifikat termasuk"}
	repaired, _ := json.Marshal(base)
	m := &reviewSequenceModel{outputs: []string{string(bad), string(repaired)}}
	v, err := modelAnswerReviewer(m)(context.Background(), question, answer, "Sertifikat termasuk.")
	if err != nil || !v.Incomplete || m.calls != 2 {
		t.Fatalf("omitted question accepted: %+v err=%v", v, err)
	}
	coverage := []answerAspectCoverage{{RequestQuote: "Siapa mentornya", AnswerQuote: answer, Status: "unavailable"}, {RequestQuote: "Apakah sertifikat termasuk", Status: "missing"}}
	missing, err := validateAnswerCoverage(question, answer, coverage)
	if err != nil || len(missing) != 1 {
		t.Fatal("missing aspect was not enforced independently of complete", missing, err)
	}
	coverage[1].Status, coverage[1].AnswerQuote = "answered", "Sertifikat termasuk."
	if _, err := validateAnswerCoverage(question, answer, coverage); err == nil {
		t.Fatal("invented answer quote accepted")
	}
	if _, err := validateAnswerCoverage(question, answer, nil); err == nil {
		t.Fatal("multi-question verdict omitted coverage")
	}
}

func TestCoverageSeparatesURLQueriesAndPendingTeamAction(t *testing.T) {
	q := "Berapa harga https://catalog.example/paket?ref=demo?"
	if _, err := validateAnswerCoverage(q, "Harga paket belum tercantum.", nil); err != nil {
		t.Fatal("URL query became an extra question", err)
	}
	q = "Materi termasuk? Saya juga ingin dibantu CS."
	aspects := []answerAspectCoverage{{RequestQuote: "Materi termasuk", AnswerQuote: "Materi termasuk.", Status: "answered"}, {RequestQuote: "Saya juga ingin dibantu CS.", Status: "handoff"}}
	if _, err := validateAnswerCoverage(q, "Materi termasuk.", aspects); err == nil {
		t.Fatal("unplanned team action approved by coverage")
	}
	if missing, err := validateAnswerCoverage(q, "Materi termasuk.", aspects, true); err != nil || len(missing) != 0 {
		t.Fatal("planned handoff did not cover the team request", err)
	}
}

func TestHandoffClaimMustQuoteTheAnswerRatherThanCustomerRequest(t *testing.T) {
	const answer = "Tiket sudah termasuk. Maskapai belum tercantum."
	if err := validateAnswerHandoffClaims(answer, true, []string{"Saya ingin dibantu rekan CS."}); err == nil {
		t.Fatal("customer request became an assistant action promise")
	}
	if err := validateAnswerHandoffClaims(answer, true, nil); err == nil {
		t.Fatal("unsupported handoff claim accepted")
	}
	if err := validateAnswerHandoffClaims(answer, false, nil); err != nil {
		t.Fatal(err)
	}
	const notice = "Saya bantu mintakan pengecekan tim."
	if err := validateAnswerHandoffClaims(answer+" "+notice, true, []string{notice}); err != nil {
		t.Fatal("real action promise was not detected", err)
	}
}

func TestReviewUsesOriginalRequestInsteadOfEnrichment(t *testing.T) {
	agenticTestDB(t)
	const original = "Apakah materi termasuk?"
	s := &agentTurnState{handoffUserMessage: original, userMessage: original + "\n[KONTEKS LINK: Pertanyaan di situs? Artikel lain?]", businessEvidence: "Materi termasuk.", policy: responsePolicyForLength(selectAIResponsePolicy(original, "", "", 1), "balanced", original)}
	called := false
	s.reviewAnswer = func(_ context.Context, q, _, _ string) (answerEvidenceReview, error) {
		called = true
		if q != original {
			t.Fatal("external preview promoted into customer requests", q)
		}
		return answerEvidenceReview{Supported: true}, nil
	}
	if out := s.checkAnswer(context.Background(), 1, answerCheckInput{Answer: "Materi termasuk.", Kind: "answer"}); !out.Approved || !called {
		t.Fatal(out)
	}
}

func TestConflictMustBeGroundedInCurrentOfficialSources(t *testing.T) {
	const current = "Harga Paket Nusa Rp31500000 per orang."
	const prior = "Harga Paket Nusa Rp32000000 per orang."
	ctx := context.WithValue(context.Background(), answerConversationKey{}, prior)
	ctx = context.WithValue(ctx, answerRecentServiceKey{}, []string{prior})
	ctx = context.WithValue(ctx, answerCustomerMediaKey{}, []json.RawMessage{json.RawMessage(`{"text":"Harga Paket Nusa Rp32000000 per orang."}`)})
	ctx = context.WithValue(ctx, answerComparisonKey{}, []map[string]any{{"source_id": uint(9), "answer": "Harga Paket Nusa Rp33000000 per orang."}})
	conflict := func(source, quote string) string {
		v := map[string]any{"supported": false, "unsupported_claims": []string{}, "conflict": true, "complete": true, "missing_aspects": []string{}, "conditions": []any{}, "statements": []any{}, "requires_handoff": false,
			"conflicts": []answerSourceConflict{{Left: answerConflictQuote{Source: "evidence", Quote: current}, Right: answerConflictQuote{Source: source, Quote: quote}}}}
		raw, _ := json.Marshal(v)
		return string(raw)
	}
	for _, tc := range []struct {
		name, verdict string
		wantConflict  bool
	}{
		{"old_price_forged_as_evidence", conflict("evidence", prior), false},
		{"history_is_not_a_source", conflict("conversation_for_reference_only", prior), false},
		{"duplicate_is_not_opposition", conflict("evidence", current), false},
		{"current_official_conflict", conflict("comparison:9", "Harga Paket Nusa Rp33000000 per orang."), true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := &reviewSequenceModel{outputs: []string{tc.verdict, reliabilityApprovedVerdict}}
			v, err := modelAnswerReviewer(m)(ctx, "Berapa harga Paket Nusa?", current, current)
			if err != nil || v.ConflictingSources != tc.wantConflict || v.Supported == tc.wantConflict {
				t.Fatalf("verdict=%+v err=%v", v, err)
			}
			if tc.wantConflict && m.calls != 1 || !tc.wantConflict && m.calls != 2 {
				t.Fatal("authority repair was not bounded or retried a valid rejection", m.calls)
			}
		})
	}
	m := &reviewSequenceModel{outputs: []string{conflict("evidence", prior)}}
	if _, err := modelAnswerReviewer(m)(ctx, "Harga?", current, current); err == nil || m.calls != 2 {
		t.Fatal("repeated invalid authority was accepted or escaped the repair budget")
	}
}

func TestPartialAnswerReachesCompletenessReview(t *testing.T) {
	db := agenticTestDB(t)
	k := models.Knowledge{AgentID: 1, Question: "Fasilitas pelatihan", Answer: "Pelatihan Nusa termasuk materi dan sertifikat.", Active: true, ReviewStatus: "published"}
	if err := db.Create(&k).Error; err != nil {
		t.Fatal(err)
	}
	question := "Apakah materi termasuk dan siapa mentornya?"
	for _, tc := range []struct {
		answer     string
		incomplete bool
	}{
		{"Materi termasuk dalam Pelatihan Nusa. Nama mentor belum bisa saya pastikan dari informasi yang tersedia.", false},
		{"Nama mentor belum bisa saya pastikan dari informasi yang tersedia.", true},
	} {
		called := false
		s := &agentTurnState{knowledge: []models.Knowledge{k}, userMessage: question, policy: responsePolicyForLength(selectAIResponsePolicy(question, "", "", 1), "balanced", question)}
		s.reviewAnswer = func(_ context.Context, q, a, evidence string) (answerEvidenceReview, error) {
			called = true
			if q != question || a != tc.answer || !strings.Contains(evidence, k.Answer) {
				t.Fatal("review lost an aspect or its source")
			}
			return answerEvidenceReview{Supported: true, Incomplete: tc.incomplete}, nil
		}
		out := s.checkAnswer(context.Background(), 1, answerCheckInput{Answer: tc.answer, Kind: "answer", SourceIDs: []uint{k.ID}})
		if !called || out.Approved == tc.incomplete || tc.incomplete && out.Issue != "incomplete_answer" {
			t.Fatalf("partial answer review bypassed: %+v", out)
		}
	}
}

func TestUnrecordedTeamCommitmentCannotBeApproved(t *testing.T) {
	agenticTestDB(t)
	s := &agentTurnState{userMessage: "Tolong cek jadwalnya", businessEvidence: "Pelatihan Nusa termasuk materi.", policy: responsePolicyForLength(selectAIResponsePolicy("jadwal?", "", "", 1), "balanced", "jadwal?")}
	s.reviewAnswer = func(context.Context, string, string, string) (answerEvidenceReview, error) {
		return answerEvidenceReview{Supported: true, RequiresHandoff: true}, nil
	}
	out := s.checkAnswer(context.Background(), 1, answerCheckInput{Answer: "Materi termasuk. Untuk jadwalnya, saya bantu mintakan pengecekan tim dulu.", Kind: "answer"})
	if out.Approved || out.Issue != "handoff_required" || s.approved != nil || s.styleFallback != nil || s.handoffReason != "" {
		t.Fatalf("promise escaped action boundary: %+v", out)
	}
}

func TestVerifiedPartialHandoffKeepsFactsAndDeliveryGuards(t *testing.T) {
	const answer = "Pelatihan Nusa termasuk materi dan sertifikat. Nama mentor belum tercantum pada sumber yang diperiksa."
	const notice = "Untuk nama mentor pelatihan ini, saya bantu cek ke tim dulu, ya."
	for _, mode := range []string{"approved", "wording_fallback", "source_changed_during_review", "source_changed_before_send", "required_handoff_without_model_field"} {
		t.Run(mode, func(t *testing.T) {
			db := agenticTestDB(t)
			if err := db.AutoMigrate(&models.AppSetting{}, &models.Agent{}, &models.Product{}); err != nil {
				t.Fatal(err)
			}
			if err := db.Create(&models.AppSetting{Key: "ai_provider", Value: "deepseek"}).Error; err != nil {
				t.Fatal(err)
			}
			k := models.Knowledge{AgentID: 1, Question: "Fasilitas Pelatihan Nusa", Answer: "Pelatihan Nusa termasuk materi dan sertifikat.", Active: true, ReviewStatus: "published"}
			if err := db.Create(&k).Error; err != nil {
				t.Fatal(err)
			}
			t.Setenv("DEEPSEEK_API_KEY", "fixture-reliability-key")
			t.Setenv("DEEPSEEK_MODEL", "deepseek-flash")
			original := http.DefaultTransport
			t.Cleanup(func() { http.DefaultTransport = original })
			calls := 0
			http.DefaultTransport = handoffTestTransport(func(req *http.Request) (*http.Response, error) {
				if req.URL.Host != "api.deepseek.com" {
					return nil, fmt.Errorf("unexpected external request")
				}
				calls++
				message := map[string]any{"role": "assistant", "content": ""}
				finish := "tool_calls"
				switch calls {
				case 1:
					message["tool_calls"] = []schema.ToolCall{{ID: "search", Type: "function", Function: schema.FunctionCall{Name: "search_knowledge", Arguments: `{"query":"Pelatihan Nusa fasilitas mentor"}`}}}
				case 2:
					planned := &handoffToolInput{Reason: "insufficient_evidence", CustomerMessage: notice}
					if mode == "required_handoff_without_model_field" {
						planned = nil
					}
					args, _ := json.Marshal(answerCheckInput{Answer: answer, Kind: "answer", SourceIDs: []uint{k.ID}, Handoff: planned})
					message["tool_calls"] = []schema.ToolCall{{ID: "check", Type: "function", Function: schema.FunctionCall{Name: "check_answer", Arguments: string(args)}}}
				case 3:
					message["content"], finish = reliabilityApprovedVerdict, "stop"
				case 4:
					message["content"], finish = `{"contextual":true,"safe":true,"transfer_clear":true}`, "stop"
					if mode == "wording_fallback" {
						message["content"] = `{"contextual":true,"safe":false,"transfer_clear":true}`
					}
					if mode == "source_changed_during_review" {
						if err := db.Model(&k).UpdateColumn("active", false).Error; err != nil {
							t.Fatal(err)
						}
					}
				default:
					return nil, fmt.Errorf("unexpected extra generation")
				}
				raw, _ := json.Marshal(map[string]any{"id": fmt.Sprint(calls), "choices": []any{map[string]any{"index": 0, "finish_reason": finish, "message": message}}})
				return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": []string{"application/json"}}, Body: io.NopCloser(strings.NewReader(string(raw)))}, nil
			})
			r, err := chatAgentic(models.Agent{ID: 1, AgenticEnabled: true, ResponseLength: "balanced"}, "Bantu pelanggan sesuai sumber.", "ramah", "Apakah materi dan sertifikat termasuk, dan siapa mentor Pelatihan Nusa?", nil, ChatOptions{DryRun: true, RequiredHandoff: mode == "required_handoff_without_model_field"})
			wantCalls := 4
			if mode == "required_handoff_without_model_field" {
				wantCalls = 3
			}
			if err != nil || !r.Escalate || calls != wantCalls || r.Reply != "" {
				t.Fatalf("handoff pipeline failed: reason=%s calls=%d err=%v", r.HandoffReason, calls, err)
			}
			if mode == "source_changed_during_review" {
				if r.HasVerifiedHandoffAnswer() || strings.Contains(r.HandoffMessage(), "termasuk") {
					t.Fatal("stale partial facts escaped final guard")
				}
				return
			}
			wantNotice, wantReason := notice, "insufficient_evidence"
			if mode == "required_handoff_without_model_field" {
				wantReason = "customer_request"
				wantNotice = HandoffFallbackReply(wantReason)
			}
			if mode == "wording_fallback" {
				wantNotice = DefaultHandoffReply
			}
			if !r.HasVerifiedHandoffAnswer() || r.HandoffMessage() != answer+"\n\n"+wantNotice || r.HandoffReason != wantReason {
				t.Fatalf("lost checked facts/notice: %q", r.HandoffMessage())
			}
			part := r.HandoffMessage()
			envelope := r.DeliveryEvidenceJSON(1, "tester", part)
			if err := ValidateAnswerDelivery(context.Background(), 1, "tester", part, envelope); err != nil {
				t.Fatal(err)
			}
			if mode == "source_changed_before_send" {
				if err := db.Model(&k).UpdateColumn("answer", "Materi tidak termasuk.").Error; err != nil {
					t.Fatal(err)
				}
				if r.KnowledgeIssue(context.Background(), 1) == "" || ValidateAnswerDelivery(context.Background(), 1, "tester", part, envelope) == nil {
					t.Fatal("handoff bypassed source/retry freshness")
				}
				r.EnforceCurrentKnowledge(context.Background(), 1)
				if r.HasVerifiedHandoffAnswer() || strings.Contains(r.HandoffMessage(), "termasuk") {
					t.Fatal("stale facts retained in fallback notice")
				}
			}
		})
	}
}
