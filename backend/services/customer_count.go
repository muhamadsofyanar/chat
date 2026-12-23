// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

// ParseCustomerCount normalizes an exact count, not a sentence or an estimate.
// Callers must still verify that the quoted value came from the customer and
// apply the field's limits. This does not infer dates, prices, or order intent.
func ParseCustomerCount(value string) (int, bool) {
	value = strings.ToLower(strings.Join(strings.Fields(value), " "))
	if value == "" {
		return 0, false
	}
	digits := true
	for _, r := range value {
		if r < '0' || r > '9' {
			digits = false
			break
		}
	}
	if digits {
		n, err := strconv.Atoi(value)
		return n, err == nil && n > 0 && n <= 999999
	}
	units := map[string]int{"satu": 1, "dua": 2, "tiga": 3, "empat": 4, "lima": 5, "enam": 6, "tujuh": 7, "delapan": 8, "sembilan": 9, "sepuluh": 10, "sebelas": 11}
	if strings.HasPrefix(value, "ber") {
		n, ok := units[strings.TrimPrefix(value, "ber")]
		return n, ok && n >= 2 && n <= 10
	}
	var small func([]string) (int, bool)
	small = func(words []string) (int, bool) {
		if len(words) == 0 {
			return 0, true
		}
		if len(words) == 1 {
			n, ok := units[words[0]]
			return n, ok
		}
		n, ok := units[words[0]]
		if !ok || n < 1 || n > 9 {
			return 0, false
		}
		if words[1] == "belas" && n >= 2 && len(words) == 2 {
			return 10 + n, true
		}
		if words[1] == "puluh" && n >= 2 && len(words) <= 3 {
			rest, valid := small(words[2:])
			return n*10 + rest, valid && rest < 10
		}
		return 0, false
	}
	belowThousand := func(words []string) (int, bool) {
		if len(words) > 0 && words[0] == "seratus" {
			n, ok := small(words[1:])
			return 100 + n, ok
		}
		if len(words) >= 2 && words[1] == "ratus" {
			h, ok := units[words[0]]
			n, valid := small(words[2:])
			return h*100 + n, ok && h >= 2 && h <= 9 && valid
		}
		return small(words)
	}
	words := strings.Fields(value)
	if words[0] == "seribu" {
		n, ok := belowThousand(words[1:])
		return 1000 + n, ok
	}
	for i, word := range words {
		if word == "ribu" {
			h, ok := belowThousand(words[:i])
			n, valid := belowThousand(words[i+1:])
			return h*1000 + n, ok && h >= 2 && valid
		}
	}
	n, ok := belowThousand(words)
	return n, ok && n > 0
}

var (
	countBadPrefix   = regexp.MustCompile(`(?i)(?:[+−–—/\-]|\d[.,:]|\b(?:rp\.?|idr|pukul|jam|tanggal|tgl|nomor|no\.?|usia|umur|sekitar|kisaran|kira-kira|kurang lebih|mungkin|atau|sampai|hingga|s/d|s\.d\.|bukan|belum|tidak|jangan|batal|nggak|gak|ga|tak|atau pun)(?:\s+(?:mau|jadi|pakai|pesan|beli|untuk|sebanyak|ambil|order|dulu|yang|perlu|usah)){0,3}|\b` + countWord + `)\s*$`)
	countBadSuffix   = regexp.MustCompile(`(?i)^(?:[.,:]\d|\s*(?:[-–—−/+%]|(?:atau|sampai|hingga|s/d|s\.d\.|juta|jt|ribu|rb|rupiah|persen|setengah|koma|\d|\b` + countWord + `)\b))`)
	countReplacement = regexp.MustCompile(`(?i)^\s*(?:[\p{L}]+\s*)?[,;]?\s*(?:(?:eh|ralat|koreksi|tapi|ubah|ganti|menjadi|jadi)\s*[:,]?\s*){1,3}(?:` + countQuote + `)\b`)
)

func insideWord(s string, start, end int) bool {
	isWord := func(r rune) bool { return unicode.IsLetter(r) || unicode.IsNumber(r) || unicode.IsMark(r) || r == '_' }
	before, _ := utf8.DecodeLastRuneInString(s[:start])
	first, _ := utf8.DecodeRuneInString(s[start:end])
	last, _ := utf8.DecodeLastRuneInString(s[start:end])
	after, _ := utf8.DecodeRuneInString(s[end:])
	return isWord(before) && isWord(first) || isWord(last) && isWord(after)
}

// A quoted fragment must describe a whole count. Check its surroundings too:
// "dua" in "dua puluh", "2" in "12", a range, negation or a later correction
// cannot authorize an order quantity. start/end are byte offsets in the source.
func exactCountSpan(source string, start, end int) bool {
	if start < 0 || end <= start || end > len(source) || insideWord(source, start, end) {
		return false
	}
	prefix := source[max(0, start-120):start]
	suffix := source[end:min(len(source), end+120)]
	return !countBadPrefix.MatchString(prefix) && !countBadSuffix.MatchString(suffix) && !countReplacement.MatchString(suffix)
}

func customerQuote(source, quote string, number bool) bool {
	if quote == "" {
		return false
	}
	for pos := 0; pos < len(source); {
		index := strings.Index(source[pos:], quote)
		if index < 0 {
			return false
		}
		start := pos + index
		end := start + len(quote)
		if number {
			if exactCountSpan(source, start, end) {
				return true
			}
		} else if !insideWord(source, start, end) {
			return true
		}
		pos = end
	}
	return false
}
