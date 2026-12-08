// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"net/url"
	"regexp"
	"strings"

	"wa-assistant/backend/models"
)

const actionableAnswerInstruction = `
LANGKAH BERIKUT YANG LANGSUNG BISA DIGUNAKAN:
- Saat pelanggan bertanya cara membeli, checkout, memesan, atau tempat membeli, berikan langkah relevan dan tautan halaman produk/pembelian yang sudah terverifikasi dalam jawaban yang sama. Jangan menunggu pelanggan bertanya "linknya mana" atau menawarkan "mau saya kirim linknya?".
- Jika mengarahkan ke website/halaman, sertakan URL lengkap yang persis tersedia di hasil tool. Utamakan halaman produk yang sedang dibahas dibanding beranda umum. Jika produk/paket belum jelas, ajukan satu klarifikasi dahulu.
- source_url adalah alamat asal bahan. Alamat itu boleh diberikan sebagai halaman sumber/produk sesuai konteks buktinya, tetapi bukan otomatis URL checkout atau pembayaran langsung. Jangan membuat path /checkout, parameter pembayaran, atau tautan baru dari tebakan.
- Jika tautan belum ditemukan, cari pengetahuan tentang cara membeli dan halaman produk tersebut. Jangan mengklaim tautan tidak tersedia jika sumber yang baru dibaca sudah memuatnya. Jika masih tidak ada, jelaskan langkah yang benar-benar tersedia; jangan mengarang URL.
- Mode singkat tetap menyertakan tautan yang dibutuhkan; ringkas basa-basi dan penutupnya. Tautan dan langkah hanya diberikan jika relevan. Pembelian melalui chat tetap mengikuti alur checkout yang disediakan aplikasi.
- Memberikan tautan tidak menjalankan transaksi. Jangan mengaku sudah membuka website, membuat pesanan, atau memproses pembayaran hanya karena memberikan alamatnya.
`

type answerLinkHint struct {
	SourceID uint   `json:"source_id,omitempty"`
	Question string `json:"question"`
	URL      string `json:"url"`
}

var purchaseLinkContextPattern = regexp.MustCompile(`(?i)\b(?:check[ -]?out|beli(?:nya)?|membeli|pembelian|pemesanan|memesan|order(?:nya)?|pendaftaran|mendaftar|unduh|mengunduh|download)\b`)
var webLinkTargetPattern = regexp.MustCompile(`(?i)\b(?:website|situs|web|halaman(?:nya)?|tautan(?:nya)?|link(?:nya)?|toko online)\b`)
var webLinkDirectionPattern = regexp.MustCompile(`(?i)\b(?:buka(?:lah)?|kunjungi|mengunjungi|akses|mengakses|klik|menuju)\b`)
var explicitLinkRequestPattern = regexp.MustCompile(`(?i)\b(?:link|tautan)(?:nya)?\b`)
var declinedLinkPattern = regexp.MustCompile(`(?i)\b(?:jangan|tidak perlu|gak perlu|nggak perlu|tanpa)\s+(?:(?:kirim(?:kan)?|sertakan|berikan)\s+)?(?:link|tautan)\b`)
var recallLinkPattern = regexp.MustCompile(`(?i)\b(?:saya|aku)\s+(?:kirim|bagikan|sebut|tulis)\b`)

func referenceAnswerLinks(text string) []string {
	var links []string
	seen := map[string]bool{}
	for _, raw := range answerReferenceURLPattern.FindAllString(text, -1) {
		value := strings.TrimRight(raw, ".,;:!?）】」』\"')]*")
		if value != "" && !seen[value] {
			seen[value] = true
			links = append(links, value)
		}
	}
	return links
}

func validAnswerLink(value string) bool {
	u, err := url.Parse(value)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Hostname() != "" && u.User == nil
}

func needsActionLink(question, answer string) bool {
	if declinedLinkPattern.MatchString(question) {
		return false
	}
	prose, _ := maskReplyLiterals(answer)
	return explicitLinkRequestPattern.MatchString(question) && !recallLinkPattern.MatchString(question) ||
		webLinkTargetPattern.MatchString(prose) && (webLinkDirectionPattern.MatchString(prose) ||
			purchaseLinkContextPattern.MatchString(question) && purchaseLinkContextPattern.MatchString(prose))
}

// Hints are drawn only from selected, revalidated sources and current business
// tool evidence. Never append an arbitrary first URL or turn a customer's link
// into the business's checkout destination. The model still chooses the relevant
// page and the independent evidence reviewer checks that association.
func checkActionLinks(question, answer, evidence, businessEvidence string, sources []models.Knowledge) (string, []answerLinkHint) {
	known := map[string]bool{}
	for _, value := range referenceAnswerLinks(evidence) {
		known[value] = validAnswerLink(value)
	}
	trusted := map[string]bool{}
	var hints []answerLinkHint
	add := func(id uint, question, text string) {
		for _, value := range referenceAnswerLinks(text) {
			if validAnswerLink(value) && !trusted[value] {
				trusted[value] = true
				hints = append(hints, answerLinkHint{SourceID: id, Question: clipContextText(question, 180), URL: value})
			}
		}
	}
	for _, source := range sources {
		add(source.ID, source.Question, source.Question+"\n"+source.Answer+"\n"+source.SourceURL)
	}
	add(0, "Data operasional yang diperiksa", businessEvidence)
	hints = hints[:min(len(hints), 5)]
	links := referenceAnswerLinks(answer)
	action := needsActionLink(question, answer)
	for _, value := range links {
		if !known[value] || action && !trusted[value] {
			return "unsupported_links", hints
		}
	}
	if action && len(trusted) > 0 && len(links) == 0 {
		return "action_link_required", hints
	}
	return "", nil
}
