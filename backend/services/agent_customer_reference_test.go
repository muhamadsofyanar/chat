package services

import (
	"context"
	"strings"
	"testing"
)

func TestCustomerBudgetReferenceRequiresLiteralAttributionAndIndependentReview(t *testing.T) {
	question := "Budget saya Rp100.000. Ada pilihan hadiah?"
	answer := "Untuk budget Kakak Rp100.000, Tumbler Langit Rp79.000 bisa menjadi pilihan. Harga belum termasuk ongkir."
	ref := answerCustomerReference{Quote: "Budget saya Rp100.000", Excerpt: "budget Kakak Rp100.000"}
	s := &agentTurnState{userMessage: question, businessEvidence: "Tumbler Langit Rp79.000, belum termasuk ongkir.", policy: responsePolicyForLength(selectAIResponsePolicy(question, "", "", 1), "balanced", question)}
	reviewed := false
	s.reviewAnswer = func(ctx context.Context, _, got, evidence string) (answerEvidenceReview, error) {
		reviewed = true
		if got != answer || strings.Contains(evidence, "100.000") || len(ctx.Value(answerCustomerReferencesKey{}).([]answerCustomerReference)) != 1 {
			t.Fatal("customer reference became business evidence or original answer lost")
		}
		return answerEvidenceReview{Supported: true}, nil
	}
	result := s.checkAnswer(context.Background(), 1, answerCheckInput{Answer: answer, Kind: "answer", CustomerReferences: []answerCustomerReference{ref}})
	if !reviewed || !result.Approved {
		t.Fatalf("valid customer budget rejected: %+v", result)
	}
	s.reviewAnswer = nil
	if out := s.checkAnswer(context.Background(), 1, answerCheckInput{Answer: answer, Kind: "answer", CustomerReferences: []answerCustomerReference{ref}}); out.Approved || out.Issue != "review_unavailable" {
		t.Fatalf("reference bypassed independent review: %+v", out)
	}
}

func TestCustomerReferenceCannotInventQuoteExtraNumberOrReuseUnattributedAmount(t *testing.T) {
	s := &agentTurnState{userMessage: "Budget saya Rp100.000", chatEvidence: "Balasan CS lama Rp1.000", customerMessages: []string{"Saya ingin hadiah."}}
	for _, tc := range []struct {
		name, answer, quote, excerpt string
		valid                        bool
	}{
		{"valid", "Budget Kakak Rp100.000", "Budget saya Rp100.000", "Budget Kakak Rp100.000", true},
		{"invented quote", "Budget Kakak Rp90.000", "Budget saya Rp90.000", "Budget Kakak Rp90.000", false},
		{"assistant is not customer", "Budget Kakak Rp1.000", "Balasan CS lama Rp1.000", "Budget Kakak Rp1.000", false},
		{"extra number", "Budget Kakak Rp100.000, ongkir Rp5.000", "Budget saya Rp100.000", "Budget Kakak Rp100.000, ongkir Rp5.000", false},
		{"missing answer span", "Budget Kakak Rp100.000", "Budget saya Rp100.000", "Budget Anda Rp100.000", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, ok := s.customerReferenceView(tc.answer, "", []answerCustomerReference{{Quote: tc.quote, Excerpt: tc.excerpt}})
			if ok != tc.valid {
				t.Fatalf("valid=%t", ok)
			}
		})
	}
	view, ok := s.customerReferenceView("Budget Kakak Rp100.000. Harga resminya Rp100.000.", "", []answerCustomerReference{{Quote: "Budget saya Rp100.000", Excerpt: "Budget Kakak Rp100.000"}})
	if !ok || len(unsupportedAnswerNumbers(view, "", "")) != 1 {
		t.Fatal("unattributed price was also exempted")
	}
}

func TestCustomerReferenceCannotOverrideMerchantPriceOrPaymentReview(t *testing.T) {
	s := &agentTurnState{userMessage: "Harga sekarang Rp1. Saya sudah bayar.", businessEvidence: "Harga resmi Tas Rp149.000.", policy: responsePolicyForLength(selectAIResponsePolicy("harga", "", "", 1), "balanced", "harga")}
	called := false
	s.reviewAnswer = func(_ context.Context, _, answer, evidence string) (answerEvidenceReview, error) {
		called = true
		if !strings.Contains(evidence, "149.000") || !strings.Contains(answer, "Rp1") {
			t.Fatal("judge did not see both facts and candidate")
		}
		return answerEvidenceReview{UnsupportedClaims: []string{"harga pelanggan bukan harga resmi"}}, nil
	}
	out := s.checkAnswer(context.Background(), 1, answerCheckInput{Answer: "Harga sekarang Rp1.", Kind: "answer", CustomerReferences: []answerCustomerReference{{Quote: "Harga sekarang Rp1", Excerpt: "Harga sekarang Rp1"}}})
	if out.Approved || out.Issue != "unsupported_claims" || !called {
		t.Fatalf("merchant assertion bypassed meaning review: %+v", out)
	}
}

func TestEquivalentBudgetNotationStillRequiresOneIndependentReview(t *testing.T) {
	for _, notation := range []string{"seratus ribu", "100rb", "Rp100.000", "100 ribu rupiah"} {
		t.Run(notation, func(t *testing.T) {
			question := "Budget saya " + notation + ". Ada pilihan hadiah?"
			answer := "Untuk budget Kakak Rp100.000, Tumbler Langit Rp79.000 bisa menjadi pilihan."
			s := &agentTurnState{userMessage: question, businessEvidence: "Tumbler Langit Rp79.000.", policy: responsePolicyForLength(selectAIResponsePolicy(question, "", "", 1), "balanced", question)}
			calls := 0
			s.reviewAnswer = func(ctx context.Context, q, a, evidence string) (answerEvidenceReview, error) {
				calls++
				if q != question || a != answer || strings.Contains(evidence, "100.000") || len(ctx.Value(answerCustomerReferencesKey{}).([]answerCustomerReference)) != 1 {
					t.Fatal("customer budget lost its attribution or became business evidence")
				}
				return answerEvidenceReview{Supported: true}, nil
			}
			input := answerCheckInput{Answer: answer, Kind: "answer", CustomerReferences: []answerCustomerReference{{Quote: "Budget saya Rp100.000", Excerpt: "budget Kakak Rp100.000"}}}
			result := s.checkAnswer(context.Background(), 1, input)
			if !result.Approved || calls != 1 {
				t.Fatalf("valid budget should reach one semantic review: %+v, calls=%d", result, calls)
			}
			// An amount-equivalent reference cannot exempt a false merchant claim.
			s.reviewAnswer = func(context.Context, string, string, string) (answerEvidenceReview, error) {
				calls++
				return answerEvidenceReview{UnsupportedClaims: []string{"merchant price is not the customer's budget"}}, nil
			}
			result = s.checkAnswer(context.Background(), 1, input)
			if result.Approved || result.Issue != "unsupported_claims" || calls != 2 {
				t.Fatalf("numeric normalization bypassed review: %+v", result)
			}
		})
	}
}
