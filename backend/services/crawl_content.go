// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

var crawlLoadingLine = regexp.MustCompile(`(?i)^(?:memuat(?:\s+(?:toko|halaman|produk|data|konten))?|loading(?:\s+(?:store|page|products|data|content))?|mohon tunggu|please wait|tunggu sebentar)[\s.!…]*$`)

func crawlHasLoadingText(content string) bool {
	for _, line := range strings.Split(content, "\n") {
		if crawlLoadingLine.MatchString(strings.TrimSpace(line)) {
			return true
		}
	}
	return false
}

// CrawlContentIssue is shared by extraction, API eligibility, and the training
// worker. Old saved loading screens must not consume AI credit on a retry.
func CrawlContentIssue(content string) string {
	content = strings.TrimSpace(content)
	if crawlHasLoadingText(content) {
		return "Isi halaman masih menampilkan loading. Ambil ulang website sebelum menyusun draf."
	}
	if utf8.RuneCountInString(content) < 40 {
		return "Isi halaman belum cukup untuk menjadi bahan pengetahuan. Ambil ulang website atau gunakan halaman yang lebih lengkap."
	}
	return ""
}

func crawlNeedsBrowser(rawHTML, content string) bool {
	hasScript := strings.Contains(strings.ToLower(rawHTML), "<script")
	return hasScript && (utf8.RuneCountInString(content) < minUsefulContentRunes || crawlHasLoadingText(content))
}
