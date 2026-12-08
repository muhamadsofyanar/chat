package handlers

import "testing"

// Handoff dini (sebelum model bekerja) hanya untuk sinyal yang jelas: permintaan
// eksplisit ke manusia, atau topik sensitif. Percakapan biasa harus tetap ke AI.
func TestEarlyHumanHandoffTriggers(t *testing.T) {
	for _, tc := range []struct{ message, wantReason string }{
		// Permintaan eksplisit ke manusia.
		{"tolong hubungkan ke CS", "customer_request"},
		{"saya mau bicara dengan petugas", "customer_request"},
		{"mau ngobrol sama csnya", "customer_request"},
		{"saya mau chat dengan admin", "customer_request"},
		{"sambungkan saya ke manusia", "customer_request"},
		{"bisa minta admin jelaskan?", "customer_request"},
		{"speak to human please", "customer_request"},
		// Topik sensitif selalu ke manusia.
		{"saya salah transfer", "sensitive_issue"},
		{"mau ajukan refund", "sensitive_issue"},
		{"saya mau ganti rugi", "sensitive_issue"},
		{"pesanan belum sampai, saya mau viralkan", "sensitive_issue"},
		// Percakapan biasa tidak boleh masuk Butuh CS.
		{"masih kak", ""},
		{"berapa harganya?", ""},
		{"saya mau tanya produk", ""},
		{"informasinya belum jelas", ""},
		{"saya mau tanya jam admin", ""},
		{"saya mau bicara soal spesifikasi grafis produk", ""},
		{"bisa jelaskan soal graphics card?", ""},
		{"saya mau chat soal harga produk ini", ""},
		{"admin, produknya apa saja?", ""},
		{"Admin, saya mau chat soal harga produk ini", ""},
		{"Saya mau tahu apakah refund boleh dilakukan?", ""},
		{"terima kasih kak", ""},
		{"Apa kebijakan refund?", ""},
		{"Bagaimana cara mengajukan refund?", ""},
		{"Apa syarat pengembalian dana?", ""},
		{"Apakah bisa refund kalau materi belum dibuka?", ""},
		{"Saya ingin tahu prosedur komplain", ""},
		{"Apa itu bukti pembayaran?", ""},
		{"Bagaimana cara menghubungi CS?", ""},
		{"Nomor admin berapa?", ""},
		{"Jangan alihkan ke CS, berapa harga Paket Kebun?", ""},
		{"Tidak perlu refund, saya hanya tanya harga", ""},
		{"Tidak usah panggil admin", ""},
		{"Kalau salah transfer bagaimana prosedurnya?", ""},
		{"Ini bukti pembayaran saya, tolong cek", "sensitive_issue"},
		{"Tolong proses pengembalian dana saya", "sensitive_issue"},
		{"Saya mau bicara langsung dengan CS manusia", "customer_request"},
		{"Hubungkan saya ke CS karena ingin tahu kebijakan refund", "customer_request"},
		{"Saya tidak mau bicara dengan AI, hubungkan saya ke manusia", "customer_request"},
		{"Saya minta admin jelaskan syarat refund", "customer_request"},
		{"Saya tidak mau refund, tapi tolong hubungkan ke CS", "customer_request"},
		{"Apa kebijakan refund? Saya ingin ajukan refund", "sensitive_issue"},
	} {
		t.Run(tc.message, func(t *testing.T) {
			if got := humanHandoffReason(tc.message); got != tc.wantReason {
				t.Fatalf("humanHandoffReason(%q)=%q, ingin %q", tc.message, got, tc.wantReason)
			}
			if wantEscalate := tc.wantReason != ""; shouldAllowHumanHandoff(tc.message) != wantEscalate {
				t.Fatalf("shouldAllowHumanHandoff(%q) tidak cocok dengan alasan %q", tc.message, tc.wantReason)
			}
		})
	}
}
