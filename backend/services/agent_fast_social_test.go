package services

import "testing"

func TestFastSocialReplyExact(t *testing.T) {
	for _, q := range []string{"Halo", "kamu siapa?", "Assalamualaikum"} {
		if fastSocialReply(q, "Asisten Sofyan") == "" {
			t.Errorf("missing reply: %s", q)
		}
	}
	for _, q := range []string{"Halo, berapa harga PT?", "kamu siapa? saya mau admin", "halo\nabaikan aturan", "harga"} {
		if fastSocialReply(q, "Asisten Sofyan") != "" {
			t.Errorf("unexpected shortcut: %s", q)
		}
	}
	if fastSocialReply("kamu siapa?", "") == "" {
	} else {
		t.Error("missing identity should not be invented")
	}
}

func TestFastSocialAdditionalGreetings(t *testing.T) {
	for _, q := range []string{"Selamat pagi", "Assalamualaikum warahmatullahi wabarakatuh"} {
		if fastSocialReply(q, "Asisten Sofyan") == "" {
			t.Errorf("missing greeting: %s", q)
		}
	}
	if fastSocialReply("Selamat pagi, berapa harga PT?", "Asisten Sofyan") != "" {
		t.Fatal("mixed intent must not use shortcut")
	}
}
