// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"fmt"
	"strings"
	"unicode"
)

// Conflict decisions need two literal witnesses from current official sources.
// Customer messages, prior assistant replies and attachments cannot qualify.
type answerConflictQuote struct {
	Source string `json:"source"`
	Quote  string `json:"quote"`
}

type answerSourceConflict struct {
	Left  answerConflictQuote `json:"left"`
	Right answerConflictQuote `json:"right"`
}

type answerAspectCoverage struct {
	RequestQuote string `json:"request_quote"`
	AnswerQuote  string `json:"answer_quote"`
	Status       string `json:"status"`
}

func validateAnswerHandoffClaims(answer string, required bool, quotes []string) error {
	if !required && len(quotes) == 0 {
		return nil
	}
	if !required || len(quotes) == 0 || len(quotes) > 4 {
		return fmt.Errorf("handoff claim requires a literal action quote from answer, not question or planned_handoff")
	}
	for _, quote := range quotes {
		if len([]rune(strings.TrimSpace(quote))) < 8 || !strings.Contains(answer, quote) {
			return fmt.Errorf("handoff action quote must occur in answer itself")
		}
	}
	return nil
}

// An explicit multi-question message cannot be approved by reviewing just one
// question. Quotes force the verdict to account for each requested sentence.
// Semantic coverage within a sentence is still judged by the evidence model.
func validateAnswerCoverage(question, answer string, aspects []answerAspectCoverage, plannedHandoff ...bool) ([]string, error) {
	var requests []string
	// A question mark in a URL query is not another customer request.
	boundaries := styleURL.FindAllStringIndex(question, -1)
	start := 0
	var parts []string
	for i, char := range question {
		if char != '?' {
			continue
		}
		inURL := false
		for _, boundary := range boundaries {
			if i >= boundary[0] && i < boundary[1] {
				inURL = true
				break
			}
		}
		if !inURL {
			parts = append(parts, question[start:i])
			start = i + 1
		}
	}
	parts = append(parts, question[start:])
	for _, part := range parts {
		// Trailing reactions and repeated punctuation do not add a request.
		if part = strings.TrimSpace(part); strings.IndexFunc(part, func(r rune) bool { return unicode.IsLetter(r) || unicode.IsDigit(r) }) >= 0 {
			requests = append(requests, part)
		}
	}
	if len(aspects) == 0 && len(requests) <= 1 {
		return nil, nil
	}
	if len(aspects) == 0 || len(aspects) > 12 {
		return nil, fmt.Errorf("coverage must account for every requested question")
	}
	covered := make([]bool, len(requests))
	var missing []string
	for _, aspect := range aspects {
		quote := strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(aspect.RequestQuote), "?"))
		// A shared prefix must not cover several distinct questions. Very
		// short quotes (e.g. "DP?") are valid only as a complete request.
		found := false
		for i, request := range requests {
			if quote != request && (len([]rune(quote)) < 3 || !strings.Contains(request, quote)) {
				continue
			}
			found = true
			if !covered[i] {
				covered[i] = true
				break
			}
		}
		if !found {
			return nil, fmt.Errorf("coverage request_quote must come from one original question")
		}
		switch aspect.Status {
		case "handoff":
			if len(plannedHandoff) == 0 || !plannedHandoff[0] {
				return nil, fmt.Errorf("coverage handoff requires a recorded action plan")
			}
		case "missing":
			missing = append(missing, quote)
		case "answered", "unavailable", "clarification":
			if strings.TrimSpace(aspect.AnswerQuote) == "" || !strings.Contains(answer, aspect.AnswerQuote) {
				return nil, fmt.Errorf("coverage answer_quote must be present in the actual answer")
			}
		default:
			return nil, fmt.Errorf("invalid coverage status")
		}
	}
	for _, accounted := range covered {
		if !accounted {
			return nil, fmt.Errorf("coverage skipped an original question; review all requested aspects")
		}
	}
	return missing, nil
}

func validateAnswerConflicts(ctx context.Context, evidence string, conflict bool, pairs []answerSourceConflict) error {
	if !conflict {
		if len(pairs) != 0 {
			return fmt.Errorf("conflict witnesses disagree with verdict")
		}
		return nil
	}
	if len(pairs) == 0 || len(pairs) > 4 {
		return fmt.Errorf("conflict requires two official source quotes")
	}
	sources := map[string]string{"evidence": evidence}
	comparison, _ := ctx.Value(answerComparisonKey{}).([]map[string]any)
	for _, source := range comparison {
		answer, _ := source["answer"].(string)
		sources["comparison:"+fmt.Sprint(source["source_id"])] = answer
	}
	for _, pair := range pairs {
		for _, witness := range []answerConflictQuote{pair.Left, pair.Right} {
			text, ok := sources[witness.Source]
			if !ok || len([]rune(strings.TrimSpace(witness.Quote))) < 8 || !strings.Contains(text, witness.Quote) {
				return fmt.Errorf("conflict quote is not in its official source; history is not authority")
			}
		}
		if strings.TrimSpace(pair.Left.Quote) == strings.TrimSpace(pair.Right.Quote) {
			return fmt.Errorf("conflict needs distinct opposing facts")
		}
	}
	return nil
}

const answerAuthorityInstructions = `OTORITAS DAN TINDAKAN:
- requires_handoff menilai JANJI TINDAKAN DALAM ANSWER SAJA, bukan apakah pelanggan meminta CS atau perlu CS. planned_handoff=true TIDAK otomatis berarti requires_handoff=true. Bila true, handoff_quotes wajib berisi maksimal 4 kutipan PERSIS dari answer yang berisi janji koordinasi/tindakan tim; kutipan dari question tidak sah. Contoh answer="Tiket termasuk. Maskapai belum tercantum." dengan question meminta CS dan planned_handoff=true: requires_handoff=false, handoff_quotes=[]. Contoh answer="Saya bantu mintakan pengecekan tim.": requires_handoff=true, handoff_quotes=["Saya bantu mintakan pengecekan tim."]. Batas informasi bukan janji tindakan.
- planned_handoff=true berasal dari aplikasi dan berarti pemberitahuan bantuan tim akan diperiksa terpisah serta antrean wajib disimpan sebelum balasan dikirim. Untuk ASPEK PERMINTAAN BANTUAN TIM/CS, coverage boleh status=handoff dengan answer_quote kosong jika planned_handoff=true. Jangan menganggap semua fakta sudah terjawab hanya karena ada handoff: aspek informasi yang diketahui tetap wajib dijawab, dan bagian yang belum ada harus dijelaskan batas informasinya. Jawaban fakta tidak perlu mengulang pengantar tim. planned_handoff bukan bukti tim sudah membaca/mengerjakan/menyetujui atau transaksi berhasil.
- KELENGKAPAN: sertakan coverage, array maksimal 12 objek {"request_quote":"potongan persis pertanyaan pelanggan","answer_quote":"potongan persis jawaban","status":"answered|unavailable|clarification|missing"}. Daftar SETIAP aspek yang diminta, termasuk beberapa aspek dalam satu kalimat dan kalimat setelah tanda tanya. Pilih request_quote spesifik dari masing-masing kalimat asli yang menyertakan nama objek jika ada. Tanda baca berulang dan emoji saja bukan pertanyaan tambahan. answered bila bagian tersebut terjawab sesuai bukti; unavailable bila batas informasi spesifik untuk bagian itu dinyatakan; clarification bila klarifikasi memang diperlukan; missing bila bagian itu diabaikan, dengan answer_quote="". Satu bagian yang dijelaskan belum tersedia tidak menjawab bagian lainnya. Contoh: pertanyaan fasilitas yang sudah diketahui DAN identitas pelaksana yang belum diketahui tetap memerlukan dua entri; jawaban hanya identitas tidak lengkap. complete=false bila satu aspek missing. Wajib mengaudit coverage SEBELUM memutuskan complete.
- Nilai harga/fakta dari evidence saat ini. Riwayat asisten, question, customer_references, persona dan customer_attachments TIDAK boleh membentuk konflik dengan harga/kebijakan resmi. Bila harga lama berbeda dengan harga sumber sekarang, gunakan harga sekarang; jangan menolak jawaban hanya karena berbeda dari riwayat.
- conflict=true WAJIB menyertakan conflicts (maksimal 4) berisi pasangan {"left":{"source":"evidence","quote":"kutipan persis"},"right":{"source":"comparison:123","quote":"kutipan persis"}}. source hanya evidence atau comparison:<source_id>, termasuk comparison:product:123 untuk pembanding katalog. Periksa silang harga serta syarat katalog dan FAQ produk yang sama. Jangan memakai pembanding untuk mengesahkan jawaban tanpa sumber utama. Dua kutipan boleh dari evidence jika memang mengandung dua fakta berlawanan. Kutipan lengkap minimal 8 karakter harus benar-benar ada di sumber tersebut dan menjelaskan fakta berlawanan untuk produk, aspek, periode dan cakupan SAMA. Perbedaan total dan harga satuan, paket berbeda, biaya tambahan, atau sumber saling melengkapi BUKAN konflik. conflicts=[] jika tidak ada konflik.
- requires_handoff WAJIB boolean: true bila answer menjanjikan/mengaku meneruskan, meminta pemeriksaan, koordinasi atau bantuan tim/CS untuk pelanggan, termasuk ungkapan lembut seperti "saya mintakan pengecekan tim". Penawaran bersyarat seperti "bila ingin, bisa dibantu tim" dan penjelasan kebijakan tentang cara menghubungi tim bukan tindakan saat ini. Menyatakan tim sudah memeriksa/menyetujui/menangani tanpa bukti tetap unsupported. answer tidak menjalankan handoff: aplikasi perlu memindahkan pengantarnya ke field handoff pada check_answer dan mencatatnya sebelum mengirim. Jangan menyamakan pengakuan tindakan dengan batas informasi seperti "nomor penerbangan belum tercantum di sumber yang diperiksa".
- Pisahkan setiap aspek pertanyaan. Jika sebagian fakta tersedia, jawaban berguna dengan fakta tersebut dan batas informasi spesifik untuk aspek lain boleh complete=true. Frasa "belum bisa saya pastikan" bukan alasan menolak seluruh jawaban. Tolak bila jawaban mengabaikan bagian yang sudah didukung sumber, menyatakan ketidakpastian untuk fakta yang tersedia, atau hanya berisi ketidakpastian tanpa membantu pertanyaan yang jelas. Rekomendasi berdasarkan subtotal resmi boleh disertai pengecualian biaya dan satu klarifikasi apakah anggaran juga mencakup biaya tersebut; ambiguitas cakupan anggaran saja bukan konflik dan bukan alasan handoff.`
