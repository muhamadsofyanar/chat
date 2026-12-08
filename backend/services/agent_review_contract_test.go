package services

import (
	"context"
	"errors"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/cloudwego/eino/components/model"
	"github.com/cloudwego/eino/schema"
)

type reviewSequenceModel struct {
	model.ToolCallingChatModel
	outputs []string
	calls   int
	err     error
}

func (m *reviewSequenceModel) Generate(_ context.Context, messages []*schema.Message, _ ...model.Option) (*schema.Message, error) {
	m.calls++
	if m.err != nil {
		return nil, m.err
	}
	if m.calls > 1 && !strings.Contains(messages[len(messages)-1].Content, "Nilai ulang seluruh DATA asli") {
		return nil, errors.New("missing independent review instruction")
	}
	return schema.AssistantMessage(m.outputs[min(m.calls-1, len(m.outputs)-1)], nil), nil
}

func TestAnswerReviewContractRepairIsBoundedAndGrounded(t *testing.T) {
	const complete = `{"supported":true,"requires_handoff":false,"unsupported_claims":[],"conflict":false,"complete":true,"missing_aspects":[],"conditions":[],"statements":[]}`
	const rejected = `{"supported":false,"requires_handoff":false,"unsupported_claims":["Tidak didukung"],"conflict":false,"complete":true,"missing_aspects":[],"conditions":[],"statements":[]}`
	const condition = `{"supported":true,"requires_handoff":false,"unsupported_claims":[],"conflict":false,"complete":true,"missing_aspects":[],"conditions":[{"role":"qualification","claim_quote":"Retur tersedia.","evidence_quote":"Retur maksimal 7 hari.","answer_quote":"","prior_quote":"","applies_now":true,"same_scope":true,"requested_now":true,"must_restate":false}],"statements":[]}`
	badQuote := strings.Replace(condition, `"evidence_quote":"Retur maksimal 7 hari."`, `"evidence_quote":"Kutipan yang tidak ada."`, 1)
	for _, tc := range []struct {
		name                 string
		outputs              []string
		calls                int
		supported, wantError bool
	}{
		{"quote_repaired", []string{badQuote, complete}, 2, true, false},
		{"quote_stays_invalid", []string{badQuote, badQuote}, 2, false, true},
		{"repair_rejects_fact", []string{badQuote, rejected}, 2, false, false},
		{"missing_condition_is_not_retried", []string{condition, complete}, 1, false, false},
		{"rejection_is_not_retried", []string{rejected, complete}, 1, false, false},
		{"missing_fields_do_not_inherit", []string{badQuote, `{"conditions":[],"statements":[]}`}, 2, false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := &reviewSequenceModel{outputs: tc.outputs}
			v, err := modelAnswerReviewer(m)(context.Background(), "Bagaimana aturan retur?", "Retur tersedia.", "Retur maksimal 7 hari.")
			if m.calls != tc.calls || v.Supported != tc.supported || (err != nil) != tc.wantError {
				t.Fatalf("calls=%d verdict=%+v error=%v", m.calls, v, err)
			}
		})
	}
	t.Run("shared_call_budget", func(t *testing.T) {
		m := &reviewSequenceModel{outputs: []string{badQuote, complete}}
		budget := &agentModelBudget{}
		for i := 0; i < maxAgentModelCalls-1; i++ {
			_, _ = (&observedChatModel{inner: &runtimeCountingModel{calls: &atomic.Int32{}}, budget: budget}).Generate(context.Background(), nil)
		}
		_, err := modelAnswerReviewer(&observedChatModel{inner: m, budget: budget})(context.Background(), "Aturan retur?", "Retur tersedia.", "Retur maksimal 7 hari.")
		if !errors.Is(err, errAgentModelBudget) || m.calls != 1 {
			t.Fatalf("repair bypassed budget: calls=%d err=%v", m.calls, err)
		}
	})
}

func TestAnswerReviewRejectsInventedAnnouncementWithoutModelCall(t *testing.T) {
	for _, status := range []string{"belum diumumkan", "belum ditetapkan", "belum ditentukan", "belum diputuskan"} {
		m := &reviewSequenceModel{}
		v, err := modelAnswerReviewer(m)(context.Background(), "Kelas Nusa mulai jam berapa?", "Jam mulai kelas "+status+".", "Kelas Nusa memberikan sertifikat.")
		if err != nil || v.Supported || len(v.UnsupportedClaims) == 0 || m.calls != 0 {
			t.Fatalf("invented status reached model: %+v err=%v", v, err)
		}
	}
	if claim := unsupportedBusinessStatusClaim("Jadwal belum diumumkan.", "Jadwal belum diumumkan."); claim != "" {
		t.Fatal("sourced status blocked")
	}
	if claim := unsupportedBusinessStatusClaim("Jam mulai belum tercantum dalam sumber yang diperiksa.", ""); claim != "" {
		t.Fatal("honest source limit blocked")
	}
}
