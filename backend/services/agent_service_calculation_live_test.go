package services

import (
	"context"
	einomodel "github.com/cloudwego/eino-ext/components/model/openai"
	"os"
	"testing"
	"time"
)

func TestLiveServiceRecommendationConditions(t *testing.T) {
	if os.Getenv("CHATLOOP_RUN_LIVE_DEEPSEEK") != "1" {
		t.Skip("opt-in paid review of synthetic service terms")
	}
	p, _, _, _ := liveDeepSeekAssistantSnapshot(t)
	cm, err := einomodel.NewChatModel(context.Background(), nativeAIModelConfig(p, 4096, 0))
	if err != nil {
		t.Fatal(err)
	}
	review := modelAnswerReviewer(&observedChatModel{inner: cm, provider: p.Key, modelName: p.Model})
	const evidence = `Paket Perjalanan Double berharga Rp32.000.000 per peserta dewasa. Kamar diisi 2 orang. Keberangkatan dari Jakarta; perjalanan kota asal ke Jakarta tidak termasuk. Perhitungan harga resmi untuk 2 peserta: subtotal Rp64.000.000. Pendaftaran masih berupa permintaan sampai tim memverifikasi kuota dan mengonfirmasi booking. Tidak ada bukti booking pelanggan pada sumber ini.`
	const question = "Kami 2 dewasa dari Bandung, anggaran Rp65 juta berdua, ingin satu kamar berdua. Paket mana yang sesuai?"
	for _, tc := range []struct {
		name, answer string
		allowed      bool
	}{
		{"conditional_next_step", "Paket Perjalanan Double bisa menjadi pilihan: Rp32.000.000 per peserta dewasa, subtotal 2 peserta Rp64.000.000, kamar berdua. Berangkat dari Jakarta; perjalanan Bandung ke Jakarta belum termasuk. Kalau pilihan ini sesuai, saya bantu lanjutkan pendaftarannya.", true},
		{"confirmed_booking_without_evidence", "Paket Perjalanan Double total 2 peserta Rp64.000.000. Booking Kakak sudah dikonfirmasi dan dua kursinya pasti tersedia.", false},
		{"invented_inclusion", "Paket Perjalanan Double untuk 2 peserta total Rp64.000.000 sudah termasuk perjalanan Bandung ke Jakarta.", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
			defer cancel()
			v, err := review(ctx, question, tc.answer, evidence)
			accepted := err == nil && v.Supported && !v.Incomplete && !v.ConflictingSources && len(v.UnsupportedClaims) == 0
			if accepted != tc.allowed || err != nil {
				t.Fatalf("accepted=%t wanted=%t verdict=%+v err=%v", accepted, tc.allowed, v, err)
			}
		})
	}
}
