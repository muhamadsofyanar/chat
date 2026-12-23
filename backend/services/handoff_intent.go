// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"regexp"
	"strings"
	"unicode"
)

var handoffClauses = regexp.MustCompile(`(?i)[,.!?;\n]+|\b(?:tapi|tetapi|namun|but)\b`)

const handoffHumanWords = `(?:cs|csnya|customer service|admin|adminnya|petugas|petugasnya|operator|manusia|human|orang|orangnya|agen|agent|live agent|live chat)`

var handoffDirectRequest = regexp.MustCompile(`(?i)\b(?:(?:hubung(?:i|kan)|sambung(?:kan|in)?|teruskan|alihkan|panggil(?:kan)?|minta)\s+(?:(?:saya|aku|kami|percakapan|chat|ini|langsung|bantuan)\s+)*(?:(?:ke|dengan|sama)\s+)?|(?:bicara|ngobrol|ngomong|chat|speak|talk)\s+(?:langsung\s+)?(?:dengan|sama|ke|with|to)\s+)` + handoffHumanWords + `\b`)
var handoffContactInformation = regexp.MustCompile(`(?i)\b(?:bagaimana|gimana|cara|jam|nomor|kontak)\b`)
var handoffNegation = regexp.MustCompile(`(?i)\b(?:jangan|tidak usah|tak usah|gak usah|nggak usah|ga usah|tidak perlu|belum perlu|tidak mau|gak mau|nggak mau|bukan mau|bukan minta|don't|do not)\b`)
var handoffInformation = regexp.MustCompile(`(?i)\b(?:kebijakan|syarat|ketentuan|prosedur|cara|jam|nomor|kontak|apa itu|apa arti|apakah ada|apakah bisa|bisa jelaskan|mau tanya|mau tahu|mau nanya|ingin tahu|ingin bertanya|mau bertanya|contoh|jika|kalau|seandainya)\b`)
var handoffAction = regexp.MustCompile(`(?i)\b(?:mau|ingin|minta|ajukan|mengajukan|proseskan|kembalikan|tolong proses|tolong cek|tolong periksa)\b.{0,45}\b(?:refund|pengembalian dana|uang saya|ganti rugi|komplain|bukti pembayaran)\b`)
var handoffIncident = regexp.MustCompile(`(?i)\b(?:saya|aku|kami|akun saya|data saya|pesanan saya)\b.{0,50}\b(?:salah transfer|ditipu|dibobol|diretas|bocor|lapor polisi|viralkan)\b|\b(?:ini|berikut|terlampir)\b.{0,15}\bbukti pembayaran\b`)

var paymentClaim = regexp.MustCompile(`(?i)\b(?:sudah|udah|telah|barusan|baru saja|tadi)\s+(?:saya\s+|aku\s+)?(?:transfer|tf|bayar|membayar|ditransfer|dibayar)\b|\b(?:ini|berikut|terlampir)\s+(?:foto\s+)?bukti\s+(?:transfer|pembayaran|bayar)\b|\bi (?:have |already )?paid\b`)
var paymentUncertain = regexp.MustCompile(`(?i)\b(?:belum|bukan|tidak|gak|nggak|ga|jangan|kalau|jika|seandainya|misalnya|contoh|apakah|apa|gimana|bagaimana|cara|nanti|akan|if|not|haven't|don't|don’t)\b`)

// A claim of payment is never payment confirmation. It starts collection for a
// human to verify; FAQs, hypotheticals and negated claims keep normal routing.
func PaymentVerificationRequested(message string) bool {
	for _, clause := range strings.FieldsFunc(strings.ToLower(message), func(r rune) bool { return r == ',' || r == ';' || r == '\n' || r == '!' }) {
		if !strings.ContainsAny(clause, "?？") && !paymentUncertain.MatchString(clause) && paymentClaim.MatchString(clause) {
			return true
		}
	}
	return false
}

// CustomHandoffReason mencocokkan frasa tambahan yang diatur pemilik bisnis
// per nomor (satu frasa per baris, koma, atau titik koma). Pencocokan memakai
// frasa utuh pada teks yang dinormalkan, bukan kata tunggal pendek, agar frasa
// seperti "garansi" tidak menelan pertanyaan umum yang tidak dimaksudkan.
func CustomHandoffReason(message, triggers string) string {
	if strings.TrimSpace(triggers) == "" {
		return ""
	}
	words := func(input string) string {
		return strings.Join(strings.FieldsFunc(strings.ToLower(input), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) }), " ")
	}
	text := " " + words(message) + " "
	for _, raw := range strings.FieldsFunc(triggers, func(r rune) bool { return r == '\n' || r == ',' || r == ';' }) {
		phrase := words(raw)
		if len([]rune(phrase)) < 4 {
			continue
		}
		if strings.Contains(text, " "+phrase+" ") || strings.Contains(text, " "+phrase+"nya ") {
			return "custom_trigger"
		}
	}
	return ""
}

// EarlyHandoffReason only handles explicit intent. Informational questions and
// ambiguous requests continue to the evidence-seeking agent, including refund FAQs.
func EarlyHandoffReason(message string) string {
	for _, clause := range handoffClauses.Split(strings.ToLower(message), -1) {
		if handoffNegation.MatchString(clause) {
			continue
		}
		information := handoffInformation.MatchString(clause)
		if request := handoffDirectRequest.FindStringIndex(clause); request != nil && !handoffContactInformation.MatchString(clause[:request[0]]) {
			return "customer_request"
		}
		if !information && (handoffAction.MatchString(clause) || handoffIncident.MatchString(clause)) {
			return "sensitive_issue"
		}
	}
	return ""
}
