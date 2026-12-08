package services

import (
	"encoding/json"
	"testing"
)

func TestCustomerCountNormalizesExactNumbersOnly(t *testing.T) {
	for text, want := range map[string]int{"1": 1, "02": 2, "berdua": 2, "bertiga": 3, "dua": 2, "sebelas": 11, "dua puluh tiga": 23, "seratus dua": 102, "sembilan ratus sembilan puluh sembilan": 999, "seribu": 1000, "dua ribu dua puluh": 2020} {
		if got, ok := ParseCustomerCount(text); !ok || got != want {
			t.Errorf("%q: got %d, %v; want %d", text, got, ok, want)
		}
	}
	for _, text := range []string{"", "nol", "0", "-1", "+2", "2.5", "2-3", "dua atau tiga", "sekitar dua", "dua juta", "satu dua", "dua puluh sebelas", "seratus seratus", "1000000", "jangan dua"} {
		if got, ok := ParseCustomerCount(text); ok {
			t.Errorf("ambiguous or invalid count accepted: %q = %d", text, got)
		}
	}
}

func TestServiceNumberNeedsEquivalentCustomerEvidence(t *testing.T) {
	fields := []ServiceField{{Key: "quantity", Type: "number", Label: "Jumlah orang"}}
	for _, tc := range []struct{ message, value, evidence, want string }{
		{"Kami berdua.", "berdua", "berdua", "2"},
		{"Kami berdua.", "2", "berdua", "2"},
		{"Untuk dua puluh orang", "dua puluh", "dua puluh", "20"},
		{"Untuk 2 orang", "2", "2 orang", "2"},
		{"Kami berdua.", "3", "berdua", ""},
		{"Mungkin dua atau tiga", "2", "dua atau tiga", ""},
		{"Belum tahu jumlahnya", "2", "berdua", ""},
	} {
		raw, _ := json.Marshal(ServiceExtraction{Fields: map[string]ServiceFieldValue{"quantity": {Value: tc.value, Evidence: tc.evidence}}})
		got, err := parseServiceExtraction(string(raw), tc.message, fields)
		if err != nil || got.Fields["quantity"].Value != tc.want {
			t.Errorf("%q -> %+v, %v; want %q", tc.message, got, err, tc.want)
		}
	}
}

func TestServiceNumberUsesConfiguredUnitWithoutGuessing(t *testing.T) {
	for _, tc := range []struct{ label, message, value, evidence, want string }{
		{"Berapa lisensi atau akses?", "Saya pesan satu lisensi", "1", "satu lisensi", "1"},
		{"Berapa lisensi atau akses?", "Saya pesan satu lisensi", "satu lisensi", "satu lisensi", "1"},
		{"Berapa tiket?", "dua puluh tiket", "20", "dua puluh tiket", "20"},
		{"Berapa peserta?", "sekitar dua peserta", "2", "sekitar dua peserta", ""},
		{"Berapa lisensi atau akses?", "dua atau tiga lisensi", "2", "dua atau tiga lisensi", ""},
		{"Berapa lisensi atau akses?", "dua atau tiga lisensi", "dua", "dua atau tiga lisensi", ""},
		{"Berapa lisensi atau akses?", "2 atau 3 lisensi", "2", "2 atau 3 lisensi", ""},
		{"Berapa lisensi atau akses?", "bukan dua lisensi", "dua", "bukan dua lisensi", ""},
		{"Berapa lisensi atau akses?", "bukan dua lisensi", "2", "bukan dua lisensi", ""},
		{"Berapa lisensi atau akses?", "satu lisensi", "2", "satu lisensi", ""},
		{"Berapa peserta?", "dua tablet", "2", "dua tablet", ""},
	} {
		fields := []ServiceField{{Key: "quantity", Type: "number", Label: tc.label}}
		raw, _ := json.Marshal(ServiceExtraction{Fields: map[string]ServiceFieldValue{"quantity": {Value: tc.value, Evidence: tc.evidence}}})
		got, err := parseServiceExtraction(string(raw), tc.message, fields)
		if err != nil || got.Fields["quantity"].Value != tc.want {
			t.Errorf("%q: %+v err=%v want=%s", tc.message, got, err, tc.want)
		}
	}
}
