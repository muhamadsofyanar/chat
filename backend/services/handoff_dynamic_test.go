package services

import "testing"

func TestCustomHandoffReasonMatchesConfiguredPhrase(t *testing.T) {
	triggers := "garansi di atas 1 tahun\nminta diskon besar, ketemu pemilik"
	if got := CustomHandoffReason("Kak, garansi di atas 1 tahun bagaimana?", triggers); got != "custom_trigger" {
		t.Fatalf("got %q", got)
	}
	if got := CustomHandoffReason("Saya mau ketemu pemilik tokonya", triggers); got != "custom_trigger" {
		t.Fatalf("got %q", got)
	}
	if got := CustomHandoffReason("Garansinya berapa lama?", triggers); got != "" {
		t.Fatalf("frasa umum tidak boleh tertelan, got %q", got)
	}
	if got := CustomHandoffReason("Harganya berapa?", ""); got != "" {
		t.Fatalf("tanpa pengaturan harus kosong, got %q", got)
	}
}

func TestConfiguredHandoffReplyUsesTemplateAndVariables(t *testing.T) {
	got := ConfiguredHandoffReply("Halo {nama}, saya {cs} teruskan ke tim ya. Nomor Kakak {nomor} sudah kami catat.", "customer_request", "Budi", "CS Berkah", "628123")
	want := "Halo Budi, saya CS Berkah teruskan ke tim ya. Nomor Kakak 628123 sudah kami catat."
	if got != want {
		t.Fatalf("got %q want %q", got, want)
	}
	if got := ConfiguredHandoffReply("", "customer_request", "", "CS", "628"); got != HandoffFallbackReply("customer_request") {
		t.Fatalf("template kosong harus jatuh ke cadangan, got %q", got)
	}
	if got := RenderHandoffTemplate("Halo {nama}", "", "CS", "628"); got != "Halo Kak" {
		t.Fatalf("nama kosong harus jadi Kak, got %q", got)
	}
}
