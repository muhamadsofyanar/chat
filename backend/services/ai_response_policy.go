// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"context"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode"

	openai "github.com/sashabaranov/go-openai"
)

type aiResponsePolicy struct {
	Name             string
	Mode             string
	PreferenceSource string
	MaxTokens        int
	MaxRunes         int
	MaxSentences     int
	StepsRequested   bool
	Conversation     *conversationStyle
}

var sentenceBoundaryPattern = regexp.MustCompile(`[.!?]+(?:\s|$)`)
var stretchedGreetingPattern = regexp.MustCompile(`^(?:h+a+i+|h+i+|h+a+l+o+|h+e+l+o+|h+e+y+)$`)
var listPrefixPattern = regexp.MustCompile(`(?m)^\s*(?:[0-9]+[.)]|[-•])\s+`)
var shortResponseRequest = regexp.MustCompile(`(?i)\b(?:(?:jawab|jawaban|balas|balasan|jelaskan|penjelasan)(?:nya)?\s+(?:secara\s+)?(?:singkat|ringkas)|(?:singkat|ringkas)\s+saja|inti\s+saja|jangan\s+(?:terlalu\s+)?(?:panjang|detail|rinci))\b`)
var detailedResponseRequest = regexp.MustCompile(`(?i)\b(?:(?:jawab|jawaban|balas|balasan|jelaskan|penjelasan)(?:nya)?\s+(?:lebih\s+)?(?:secara\s+)?(?:detail|rinci|terperinci|lengkap|panjang)|secara\s+(?:detail|rinci|terperinci)|jangan\s+(?:terlalu\s+)?(?:singkat|ringkas))\b`)

func responsePolicyForLength(base aiResponsePolicy, length, userMsg string) aiResponsePolicy {
	// Match response instructions, not facts such as "alamat lengkap".
	origin, last := "settings", -1
	for _, request := range []struct {
		pattern *regexp.Regexp
		mode    string
	}{{shortResponseRequest, "short"}, {detailedResponseRequest, "detailed"}} {
		for _, loc := range request.pattern.FindAllStringIndex(userMsg, -1) {
			if loc[0] > last {
				length, origin, last = request.mode, "customer", loc[0]
			}
		}
	}
	if base.Name == "social" {
		base.Mode, base.PreferenceSource = "short", "greeting"
		return base
	}
	p := aiResponsePolicy{Name: base.Name + "_" + length, Mode: length, PreferenceSource: origin, StepsRequested: replyStepsRequestPattern.MatchString(userMsg)}
	switch length {
	case "short":
		p.MaxTokens, p.MaxRunes, p.MaxSentences = 350, 500, 3
	case "detailed":
		p.MaxTokens, p.MaxRunes, p.MaxSentences = 1600, 2600, 14
	default:
		p.Name, p.Mode = base.Name+"_balanced", "balanced"
		p.MaxTokens, p.MaxRunes, p.MaxSentences = 800, 1200, 7
	}
	return p
}

func responsePolicyInstruction(p aiResponsePolicy) string {
	style := "Jawab inti di awal, lalu konteks yang relevan dalam paragraf pendek; jangan melebar."
	if p.Mode == "short" {
		style = fmt.Sprintf("Jawab langsung maksimal %d kalimat, hanya inti dan syarat penting. Jangan hilangkan pengecualian yang mengubah arti.", p.MaxSentences)
	}
	if p.Mode == "detailed" {
		style = "Jawab menyeluruh sesuai fakta: inti, rincian/syarat, lalu langkah berikut bila relevan. Untuk beberapa rincian gunakan poin atau daftar bernomor dan judul pendek gaya WhatsApp *Judul*."
	}
	if p.Name == "social" {
		style = "Balas obrolan ringan hanya SATU kalimat pendek. Tidak perlu pembuka dan penutup terpisah atau bertanya balik. Jujur sebagai asisten virtual: jangan mengaku makan atau melakukan aktivitas manusia."
	}
	if p.StepsRequested {
		style += " Pelanggan menanyakan cara/proses: jika ada beberapa tindakan berurutan, tulis daftar bernomor dengan satu langkah per baris. Satu tindakan atau klarifikasi cukup singkat. Jangan menambahkan katalog atau perbandingan harga jika tidak ditanyakan."
	}
	return fmt.Sprintf("\nATURAN JAWABAN TERAPLIKASI (%s):\n- %s\n- Batas keras %d karakter dan %d kalimat; bukan target yang harus dipenuhi. Sapaan, klarifikasi, dan satu fakta sederhana tetap pendek. Jangan menambah fakta/pengulangan untuk memanjangkan jawaban.\n- Akurasi dan syarat penting tidak boleh dikorbankan demi gaya. Jangan memakai tabel Markdown.\n", p.Mode, style, p.MaxRunes, p.MaxSentences) + replyPresentationInstruction + conversationStyleInstruction(p.Conversation)
}

func responseFormatIssue(reply string, p aiResponsePolicy) string {
	return responseFormatIssueWithPresentation(reply, reply, p)
}

func responseFormatIssueWithPresentation(reply, presentation string, p aiResponsePolicy) string {
	if issue := directServiceIssue(reply); issue != "" {
		return issue
	}
	if issue := conversationStyleIssue(reply, p.Conversation); issue != "" {
		return issue
	}
	if responseNeedsCondensing(reply, p) {
		return "response_too_long"
	}
	if issue := replyPresentationIssue(presentation, p.StepsRequested); issue != "" {
		return issue
	}
	if p.Mode == "detailed" && len([]rune(reply)) > 280 && !strings.Contains(reply, "\n") {
		return "structure_required"
	}
	return ""
}

// selectAIResponsePolicy memberi budget sesuai intent. Ini membuat aturan
// "jawab ringkas" menjadi kontrol runtime, bukan hanya imbauan di prompt.
func selectAIResponsePolicy(userMsg, retrievalQuery, productContext string, knowledgeCount int) aiResponsePolicy {
	lower := strings.ToLower(strings.TrimSpace(userMsg))
	words := strings.FieldsFunc(lower, func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsNumber(r)
	})
	for _, phrase := range []string{"apa kabar", "sudah makan", "udah makan", "terima kasih banyak", "selamat pagi", "selamat siang", "selamat sore", "selamat malam", "assalamualaikum", "sampai jumpa"} {
		if strings.TrimSpace(strings.TrimSuffix(strings.Join(words, " "), " kak")) == phrase {
			return aiResponsePolicy{Name: "social", MaxTokens: 150, MaxRunes: 240, MaxSentences: 2}
		}
	}
	if len(words) <= 4 {
		social := map[string]bool{
			"hallo": true, "hello": true, "admin": true, "selamat": true, "salam": true,
			"thanks": true, "thank": true, "you": true, "thx": true,
			"halo": true, "hai": true, "hi": true, "pagi": true, "siang": true,
			"sore": true, "malam": true, "makasih": true, "terimakasih": true,
			"terima": true, "kasih": true, "oke": true, "ok": true, "siap": true,
		}
		allSocial := len(words) > 0
		for _, word := range words {
			if !social[word] && word != "kak" && word != "min" && !stretchedGreetingPattern.MatchString(word) {
				allSocial = false
				break
			}
		}
		if allSocial {
			return aiResponsePolicy{Name: "social", MaxTokens: 100, MaxRunes: 240, MaxSentences: 2}
		}
	}

	combined := strings.ToLower(userMsg + " " + retrievalQuery)
	for _, marker := range []string{"apa saja", "semua ", "daftar ", "pilihan ", "katalog", "banding", "perbedaan", "beda ", " vs ", " versus "} {
		if strings.Contains(combined, marker) {
			return aiResponsePolicy{Name: "catalog", MaxTokens: 520, MaxRunes: 1400, MaxSentences: 8}
		}
	}
	if looksLikeOrderProgressMessage(userMsg) {
		return aiResponsePolicy{Name: "transaction", MaxTokens: 220, MaxRunes: 500, MaxSentences: 3}
	}
	if knowledgeCount > 0 || productContext != "" {
		return aiResponsePolicy{Name: "factual", MaxTokens: 320, MaxRunes: 700, MaxSentences: 4}
	}
	return aiResponsePolicy{Name: "conversation", MaxTokens: 240, MaxRunes: 520, MaxSentences: 3}
}

func responseNeedsCondensing(reply string, policy aiResponsePolicy) bool {
	reply = strings.TrimSpace(reply)
	if reply == "" || strings.Contains(reply, "[[") {
		return false
	}
	if len([]rune(reply)) > policy.MaxRunes {
		return true
	}
	sentences := len(sentenceBoundaryPattern.FindAllString(listPrefixPattern.ReplaceAllString(reply, ""), -1))
	if sentences > policy.MaxSentences {
		return true
	}
	nonEmptyLines := 0
	for _, line := range strings.Split(reply, "\n") {
		if strings.TrimSpace(line) != "" {
			nonEmptyLines++
		}
	}
	return nonEmptyLines > policy.MaxSentences+2
}

func retryConciseReply(p aiPreset, messages []openai.ChatCompletionMessage, policy aiResponsePolicy) (string, bool) {
	if len(messages) == 0 {
		return "", false
	}
	concise := make([]openai.ChatCompletionMessage, len(messages))
	copy(concise, messages)
	concise[0].Content += responsePolicyInstruction(policy) + `

KEBIJAKAN PANJANG JAWABAN (WAJIB):
- Tulis ulang jawaban secara langsung dan natural.
- Maksimal ` + itoa(policy.MaxSentences) + ` kalimat.
- Jangan mengulang pertanyaan atau fakta yang sama.
- Jangan menambahkan pembuka, penutup, atau tawaran bantuan generik.
- Pertahankan seluruh angka dan fakta penting yang benar-benar menjawab pertanyaan.`
	req := openai.ChatCompletionRequest{
		Model: p.Model, Messages: concise, MaxTokens: policy.MaxTokens, Temperature: 0.2,
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	resp, err := clientForPreset(p).CreateChatCompletion(ctx, req)
	if err != nil || len(resp.Choices) == 0 {
		return "", false
	}
	out := sanitizeCustomerFacingReply(strings.TrimSpace(resp.Choices[0].Message.Content))
	if out == "" || string(resp.Choices[0].FinishReason) == "length" || responseFormatIssue(out, policy) != "" {
		return "", false
	}
	return out, true
}

func itoa(value int) string {
	if value < 0 {
		return "0"
	}
	if value == 0 {
		return "0"
	}
	var digits [20]byte
	pos := len(digits)
	for value > 0 {
		pos--
		digits[pos] = byte('0' + value%10)
		value /= 10
	}
	return string(digits[pos:])
}
