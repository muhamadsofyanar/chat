// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"regexp"
	"strings"
)

var indirectServiceAnswer = regexp.MustCompile(`(?i)\b(?:yang\s+(?:saya|kami)\s+tahu|setahu\s+(?:saya|kami)|sepengetahuan\s+(?:saya|kami))\b`)

func directServiceInstruction() string {
	return `
JAWABAN LAYANAN YANG LANGSUNG:
- Pahami produk dan aspek yang ditanyakan. Cari sumber spesifik untuk aspek itu; baca rincian jika hasil pencarian belum lengkap.
- Jawaban dimulai dari inti yang didukung sumber, lalu alasan atau langkah yang relevan. Jangan mengisi jawaban dengan informasi sampingan supaya terlihat tahu.
- Jika sumber menyatakan batasan, sampaikan tegas tanpa ragu buatan. Contoh HANYA jika sumber memang menyatakannya: "Belum bisa untuk shared hosting, Kak. Aplikasi ini memerlukan VPS."
- Ketiadaan fakta bukan bukti penolakan. Panduan instalasi lokal atau bantuan setup server TIDAK membuktikan kompatibilitas maupun ketidakcocokan shared hosting. Jangan menyimpulkan tidak bisa/belum bisa/tidak tersedia hanya karena sumber tidak membahasnya.
- Untuk pertanyaan gabungan, jawab setiap bagian yang didukung sumber dan nyatakan secara spesifik bagian yang belum tercantum. Ketidakpastian pada satu bagian tidak membatalkan fakta yang sudah terverifikasi. Bila perlu pengecekan tim, gunakan check_answer dengan answer berisi fakta dan handoff berisi pengantar bantuan tim; aplikasi menyimpan antrean sebelum mengirim keduanya.
- Bila pertanyaan sudah jelas dan pencarian tetap belum menemukan jawabannya, minta penanganan tim melalui request_handoff (Agentic AI) atau [[ESCALATE]] (mode standar). Aplikasi menyimpan antrean sebelum mengirim pemberitahuan koordinasi. Jangan mengarang janji tindak lanjut atau mengaku telah berdiskusi dengan tim.
- Riwayat chat membantu memahami kebutuhan, tetapi fakta lama harus diperiksa kembali di sumber aktif. Sumber yang dicabut, diarsipkan, kedaluwarsa, atau dihapus tidak boleh dipakai sebagai bukti melalui riwayat.
`
}

func directServiceIssue(reply string) string {
	if strings.Contains(reply, "[[") {
		return ""
	}
	text := styleURL.ReplaceAllString(reply, "")
	// Uncertainty is an aspect-level evidence decision, not a formatting error.
	// A useful partial answer must reach the independent completeness review.
	if indirectServiceAnswer.MatchString(text) {
		return "indirect_answer"
	}
	return ""
}
