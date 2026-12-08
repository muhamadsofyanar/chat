package services

import (
	"context"
	"strings"
	"testing"

	"wa-assistant/backend/models"
)

func TestReplyPresentationKeepsPricesAndLiteralReferences(t *testing.T) {
	for _, tc := range []struct{ name, input, want string }{
		{"prose_dash", "Bisa kak — pembayaran sekali saja.", "Bisa kak - pembayaran sekali saja."},
		{"price_list", "Pilihan harga:\r\n• Paket Basic: Rp190.000\r\n• Paket Pro: Rp200.000", "Pilihan harga:\n\n- Paket Basic: Rp190.000\n- Paket Pro: Rp200.000"},
		{"paragraph_after_list", "Pilih paket:\n- Basic: Rp190.000\n- Pro: Rp200.000\nMau pilih yang mana?", "Pilih paket:\n\n- Basic: Rp190.000\n- Pro: Rp200.000\n\nMau pilih yang mana?"},
		{"numeric_range", "Harganya Rp190.000—Rp200.000 sesuai ukuran.", "Harganya Rp190.000-Rp200.000 sesuai ukuran."},
		{"literal_references", "Cek https://example.com/produk—khusus dan kode `SKU—190` — pakai persis.", "Cek https://example.com/produk—khusus dan kode `SKU—190` - pakai persis."},
		{"literal_internal_terms", "Buka https://example.com/knowledge—resmi atau kode `data saya — data resmi`.", "Buka https://example.com/knowledge—resmi atau kode `data saya — data resmi`."},
		{"workflow", "[[START_FORM:12]]", "[[START_FORM:12]]"},
		{"simple_fact", "Harga Paket Basic Rp190.000.", "Harga Paket Basic Rp190.000."},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := sanitizeCustomerFacingReply(tc.input)
			if got != tc.want {
				t.Fatalf("got %q want %q", got, tc.want)
			}
			if next := sanitizeCustomerFacingReply(got); next != got {
				t.Fatalf("layout changed after approval: %q", next)
			}
		})
	}
}

func TestReplyPresentationChoosesListWithoutSplittingPromoOrCalculation(t *testing.T) {
	policy := responsePolicyForLength(selectAIResponsePolicy("Harga dua paket?", "", "", 1), "short", "")
	for _, tc := range []struct{ reply, issue string }{
		{"Paket Basic Rp190.000 dan Paket Pro Rp200.000.", "price_list_required"},
		{"Pilihan harga:\n\n- Paket Basic: Rp190.000\n- Paket Pro: Rp200.000", ""},
		{"Harga normal Rp200.000, sekarang promo Rp190.000.", ""},
		{"Harga Paket Basic Rp190.000; pembayaran Rp190.000 dilakukan sekali saja.", ""},
		{"Harga produk Rp190.000-Rp200.000 sesuai ukuran.", ""},
		{"Subtotal 2 × Rp190.000 = Rp380.000, belum termasuk ongkir.", ""},
		{"Langkah: 1. Pilih paket 2. Konfirmasi pesanan", "list_layout_required"},
		{"Langkah pemesanan:\n\n1. Pilih paket\n2. Konfirmasi pesanan", ""},
		{"- Umroh Reguler 9 Hari - Double: Rp31.500.000\n- Umroh Nyaman 12 Hari - Quad: Rp36.000.000", ""},
		{"- Total: Rp63.000.000 - DP: Rp10.000.000", "price_list_required"},
		{"Pilihan: - Paket A; - Paket B", "list_layout_required"},
	} {
		if got := responseFormatIssue(tc.reply, policy); got != tc.issue {
			t.Errorf("%q: issue=%s want=%s", tc.reply, got, tc.issue)
		}
	}
}

func TestReplyPresentationUsesStepsOnlyForSequentialInstructions(t *testing.T) {
	for _, tc := range []struct{ question, answer, issue string }{
		{"Bagaimana cara memesan?", "Pilih paket, lalu kirim nama dan email. Setelah itu CS mengonfirmasi pesanan.", "steps_layout_required"},
		{"Bagaimana cara memesan?", "Cara memesan:\n\n1. Pilih paket\n2. Kirim nama dan email\n3. CS mengonfirmasi pesanan", ""},
		{"Bagaimana cara memesan?", "Cukup kirim email untuk memesan.", ""},
		{"Bagaimana cara memesan?", "Mau pesan paket yang mana?", ""},
		{"Apa yang saya katakan sebelumnya?", "Kakak memilih paket, lalu meminta konfirmasi lewat email.", ""},
	} {
		policy := responsePolicyForLength(selectAIResponsePolicy(tc.question, "", "", 1), "balanced", tc.question)
		if got := responseFormatIssue(tc.answer, policy); got != tc.issue {
			t.Errorf("question=%q issue=%s want=%s", tc.question, got, tc.issue)
		}
	}
}

func TestAnswerCheckApprovesFormattedTextWithoutChangingEvidence(t *testing.T) {
	db := agenticTestDB(t)
	k := models.Knowledge{AgentID: 1, Question: "Berapa harga Paket Basic dan Pro?", Answer: "Paket Basic Rp190.000 dan Paket Pro Rp200.000.", Active: true, ReviewStatus: "published", Scope: "general"}
	if err := db.Create(&k).Error; err != nil {
		t.Fatal(err)
	}
	s := &agentTurnState{knowledge: []models.Knowledge{k}, userMessage: k.Question, policy: responsePolicyForLength(selectAIResponsePolicy(k.Question, "", "", 1), "short", k.Question)}
	checkedText := ""
	s.reviewAnswer = func(_ context.Context, _, answer, evidence string) (answerEvidenceReview, error) {
		checkedText = answer
		if !strings.Contains(evidence, "Rp190.000") || !strings.Contains(evidence, "Rp200.000") {
			t.Fatal("price evidence lost")
		}
		return answerEvidenceReview{Supported: true}, nil
	}
	input := answerCheckInput{Answer: "Pilihan paket — silakan pilih:\n• Basic: Rp190.000\n• Pro: Rp200.000", SourceIDs: []uint{k.ID}, Kind: "answer"}
	out := s.checkAnswer(context.Background(), 1, input)
	if !out.Approved || s.approved == nil {
		t.Fatalf("formatted answer rejected: %+v", out)
	}
	if strings.Contains(checkedText, "—") || !strings.Contains(checkedText, "\n\n- Basic: Rp190.000\n- Pro: Rp200.000") || checkedText != s.approved.input.Answer {
		t.Fatalf("checked and delivered formatting differ: %q", checkedText)
	}
	if out.ActualChars != len([]rune(checkedText)) {
		t.Fatal("character count uses unformatted draft")
	}
	wrong := answerCheckInput{Answer: "- Basic: Rp191.000\n- Pro: Rp200.000", SourceIDs: []uint{k.ID}, Kind: "answer"}
	if out := s.checkAnswer(context.Background(), 1, wrong); out.Issue != "unsupported_numbers" || s.approved != nil {
		t.Fatal("formatting bypassed price verification")
	}
}
