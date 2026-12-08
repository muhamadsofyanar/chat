package services

import (
	"context"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/cloudwego/eino/components/model"
	"github.com/cloudwego/eino/schema"
)

func TestAdaptiveTypingDelayUsesCharactersAndBounds(t *testing.T) {
	for _, tc := range []struct {
		text string
		want time.Duration
	}{{"Sama-sama, Kak", time.Second}, {strings.Repeat("a", 100), 2500 * time.Millisecond}, {strings.Repeat("a", 300), 4500 * time.Millisecond}, {strings.Repeat("😊", 40), time.Second}} {
		if got := AdaptiveAIReplyDelay(tc.text); got != tc.want {
			t.Fatalf("delay=%s want=%s", got, tc.want)
		}
	}
}

func TestCustomerNumericReferencesPreserveMeaningAndAttribution(t *testing.T) {
	for _, value := range []string{"seratus ribu", "100rb", "Rp100.000", "Rp 100.000,00", "100 ribu rupiah"} {
		if got := normalizeCustomerNumericSpans("Budget saya " + value); got != "budget saya ⟦n:100000⟧" {
			t.Fatalf("normalization %s: %s", value, got)
		}
	}
	for _, tc := range []struct {
		message, quote string
		valid          bool
	}{
		{"budget saya seratus ribu", "budget saya Rp100.000", true},
		{"budget saya 100rb", "budget saya seratus ribu", true},
		{"budget saya bukan seratus ribu", "budget saya Rp100.000", false},
		{"budget saya seratus ribu", "budget saya Rp110.000", false},
		{"budget saya seratus ribu per bulan", "budget saya Rp100.000 per hari", false},
		{"harga toko seratus ribu", "budget saya Rp100.000", false},
	} {
		s := &agentTurnState{userMessage: tc.message}
		_, ok := s.customerReferenceView("Anggaran Kakak Rp100.000", "", []answerCustomerReference{{Quote: tc.quote, Excerpt: "Anggaran Kakak Rp100.000"}})
		if ok != tc.valid {
			t.Fatalf("%q quote %q valid=%t", tc.message, tc.quote, ok)
		}
	}
}

type unifiedReviewFixture struct {
	runtimeCountingModel
	output string
}

func (m *unifiedReviewFixture) Generate(context.Context, []*schema.Message, ...model.Option) (*schema.Message, error) {
	m.calls.Add(1)
	return schema.AssistantMessage(m.output, nil), nil
}

func TestUnifiedReviewOneCallAndGroundedConditions(t *testing.T) {
	for _, tc := range []struct {
		name, extra              string
		wantSupported, wantError bool
	}{
		{"complete", `"conditions":[],"statements":[]`, true, false},
		{"omitted tax", `"conditions":[{"role":"qualification","claim_quote":"Harga Rp100.000.","evidence_quote":"Belum termasuk pajak.","answer_quote":"","prior_quote":"","applies_now":true,"same_scope":false,"requested_now":false,"must_restate":false}],"statements":[]`, false, false},
		{"fabricated quote", `"conditions":[{"role":"qualification","claim_quote":"Harga Rp100.000.","evidence_quote":"Garansi selamanya.","applies_now":true,"same_scope":false,"requested_now":false,"must_restate":false}],"statements":[]`, false, true},
		{"incomplete verdict", `"conditions":[]`, false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var calls atomic.Int32
			m := &unifiedReviewFixture{runtimeCountingModel: runtimeCountingModel{calls: &calls}, output: `{"supported":true,"requires_handoff":false,"unsupported_claims":[],"conflict":false,"complete":true,"missing_aspects":[],` + tc.extra + `}`}
			result, err := modelAnswerReviewer(m)(context.Background(), "Harganya?", "Harga Rp100.000.", "Harga Rp100.000. Belum termasuk pajak.")
			wantCalls := int32(1)
			if tc.name == "incomplete verdict" || tc.name == "fabricated quote" {
				wantCalls = 2
			}
			if (err != nil) != tc.wantError || (err == nil && result.Supported != tc.wantSupported) || calls.Load() != wantCalls {
				t.Fatalf("result=%+v err=%v calls=%d", result, err, calls.Load())
			}
		})
	}
}

func TestPaymentCollectionIntentDoesNotInterceptFAQsOrNegation(t *testing.T) {
	for _, text := range []string{"Saya sudah transfer", "Udah bayar kak", "ini bukti transfer", "I have paid"} {
		if !PaymentVerificationRequested(text) {
			t.Fatal("missed claim", text)
		}
	}
	for _, text := range []string{"belum transfer", "Saya belum pernah bilang sudah transfer", "Kalau sudah transfer bagaimana?", "Apa contoh bukti pembayaran?", "Saya sudah transfer?", "nanti saya transfer", "don't assume I have paid"} {
		if PaymentVerificationRequested(text) {
			t.Fatal("false claim", text)
		}
	}
}
