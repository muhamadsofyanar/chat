// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import "strings"

// References are attributed customer data, never evidence for merchant facts.
// Answer spans stay exact; customer quotes may use equivalent numeric notation.
// An independent semantic review still has to verify the attribution and meaning.
type answerCustomerReference struct {
	Quote   string `json:"quote" jsonschema:"description=Kutipan pesan pelanggan yang menyebut kebutuhan atau anggaran; pertahankan konteks dan negasi, notasi angka setara boleh; bukan harga atau aturan toko"`
	Excerpt string `json:"answer_excerpt" jsonschema:"description=Potongan persis jawaban yang mengatribusikan kebutuhan atau anggaran itu kepada pelanggan"`
}

func (s *agentTurnState) customerReferenceView(answer, evidence string, refs []answerCustomerReference) (string, bool) {
	if len(refs) > 6 {
		return answer, false
	}
	view := answer
	current := s.handoffUserMessage
	if current == "" {
		current = s.userMessage
	}
	messages := append([]string{current}, s.customerMessages...)
	for _, ref := range refs {
		quote, excerpt := strings.TrimSpace(ref.Quote), strings.TrimSpace(ref.Excerpt)
		if len([]rune(quote)) < 3 || len([]rune(quote)) > 500 || len([]rune(excerpt)) < 3 || len([]rune(excerpt)) > 500 || !strings.Contains(view, excerpt) {
			return answer, false
		}
		found := false
		for _, message := range messages {
			if strings.Contains(message, quote) || strings.Contains(normalizeCustomerNumericSpans(message), normalizeCustomerNumericSpans(quote)) {
				found = true
				break
			}
		}
		if !found {
			return answer, false
		}
		// Any extra numeral in the span must still be a business-source number.
		if len(unsupportedAnswerNumbers(normalizeCustomerNumericSpans(excerpt), normalizeCustomerNumericSpans(quote+"\n"+evidence), "")) > 0 {
			return answer, false
		}
		// Only this occurrence is exempted; repeating the number elsewhere is
		// still checked, and references never modify the actual answer/evidence.
		view = strings.Replace(view, excerpt, "kebutuhan pelanggan", 1)
	}
	return view, true
}
