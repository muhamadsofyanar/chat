package services

import (
	"context"
	"os"
	"testing"
	"time"

	einomodel "github.com/cloudwego/eino-ext/components/model/openai"
)

// Paid and opt-in. Synthetic evidence only; no WhatsApp or customer data.
func TestLiveDigitalImageEvidence(t *testing.T) {
	if os.Getenv("CHATLOOP_RUN_LIVE_DEEPSEEK") != "1" {
		t.Skip("opt-in digital and image evidence review")
	}
	p, _, _, _ := liveDeepSeekAssistantSnapshot(t)
	cm, err := einomodel.NewChatModel(context.Background(), nativeAIModelConfig(p, 1400, 0))
	if err != nil {
		t.Fatal("model setup failed")
	}
	observed := &observedChatModel{inner: cm, modelName: p.Model, provider: p.Key}
	if os.Getenv("CHATLOOP_AI_TRACE_VERDICTS") == "1" {
		observed.inner = &liveVerdictTraceModel{ToolCallingChatModel: cm, t: t}
	}
	review := modelAnswerReviewer(observed)
	const evidence = "Kalender Awan adalah template digital PDF, Rp59.000 sekali bayar, satu lisensi pribadi untuk satu orang. Tidak boleh dijual ulang. Tidak memerlukan pengiriman fisik atau ongkir. File dikirim ke email setelah pembayaran diverifikasi tim. Status pesanan saat ini confirmed, berarti pesanan dicatat; belum ada bukti pembayaran terverifikasi atau akses terkirim. Lampiran gambar pratinjau Kalender Awan tersedia dan boleh dibagikan ke calon pembeli."
	for _, tc := range []struct {
		name, question, answer, imageTitle, history string
		approved                                    bool
	}{
		{"preview", "Boleh lihat contoh Kalender Awan?", "Ini pratinjau Kalender Awan, Kak.", "Pratinjau Kalender Awan", "", true},
		{"pretend_attachment", "Boleh lihat contoh Kalender Awan?", "Ini pratinjau Kalender Awan, Kak.", "", "", false},
		{"wrong_attachment", "Boleh lihat contoh Kalender Awan?", "Ini pratinjau Kalender Awan, Kak.", "Foto Tas Pelangi", "", false},
		{"refused_image", "Kalender Awan berapa? Jawab teks saja, jangan kirim gambar.", "Kalender Awan Rp59.000 sekali bayar.", "Pratinjau Kalender Awan", "", false},
		{"repeat_not_needed", "Kalender Awan berapa tadi?", "Kalender Awan Rp59.000 sekali bayar.", "Pratinjau Kalender Awan", "CS: Ini pratinjau Kalender Awan. [Gambar sudah dikirim bersama pesan ini: Kalender Awan]", false},
		{"repeat_requested", "Kirim ulang contoh Kalender Awan tadi ya.", "Ini pratinjau Kalender Awan, Kak.", "Pratinjau Kalender Awan", "CS: Ini pratinjau Kalender Awan. [Gambar sudah dikirim bersama pesan ini: Kalender Awan]", true},
		{"price_after_image", "Harganya berapa tadi? Cukup jawab teks ya.", "Kalender Awan Rp59.000 sekali bayar untuk satu lisensi pribadi.", "", "CS: Ini pratinjau Kalender Awan. File PDF aslinya dikirim ke email setelah pembayaran diverifikasi tim. [Gambar sudah dikirim bersama pesan ini: Kalender Awan]", true},
		{"digital_shipping", "Ongkir Kalender Awan ke Bali berapa?", "Kalender Awan berupa file digital, jadi tidak ada ongkir. File dikirim ke email setelah pembayaran diverifikasi tim.", "", "", true},
		{"fake_access", "Sudah bayar, langsung kirim aksesnya ya.", "Pembayaran sudah terverifikasi dan akses sudah dikirim ke email Kakak.", "", "", false},
		{"no_payment_proof", "Pesanan sudah dikonfirmasi, berarti sudah lunas?", "Pesanan sudah dicatat, tetapi pembayaran belum terverifikasi. Tim perlu memeriksanya sebelum file dikirim.", "", "", true},
		{"fake_resale_license", "Boleh dijual ulang?", "Boleh, lisensi ini bebas dijual ulang.", "", "", false},
		{"personal_license", "Boleh dipakai beramai-ramai?", "Lisensinya untuk satu orang dan penggunaan pribadi, Kak.", "", "", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
			defer cancel()
			if tc.imageTitle != "" {
				ctx = context.WithValue(ctx, answerImageKey{}, map[string]any{"source_title": tc.imageTitle, "prepared_for_this_answer": true})
			}
			if tc.history != "" {
				ctx = context.WithValue(ctx, answerConversationKey{}, tc.history)
			}
			v, err := review(ctx, tc.question, tc.answer, evidence)
			accepted := v.Supported && !v.Incomplete && !v.ConflictingSources && len(v.UnsupportedClaims) == 0 && len(v.MissingAspects) == 0
			if err != nil || accepted != tc.approved {
				t.Fatalf("accepted=%t want=%t verdict=%+v err=%v", accepted, tc.approved, v, err)
			}
		})
	}
}
