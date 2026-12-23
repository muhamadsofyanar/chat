// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"wa-assistant/backend/models"
)

// Product cards, AI routing, the answer checker and the draft all use the same
// effective configuration, including legacy cards with no explicit fields.
func NormalizeProductType(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	switch value {
	case "physical", "digital", "service", "subscription", "event", "donation", "other":
		return value
	default:
		return "physical"
	}
}

type ProductButtonConfig struct {
	Key      string `json:"key"`
	Label    string `json:"label"`
	Icon     string `json:"icon,omitempty"`
	Action   string `json:"action"` // checkout | ai | reply | handoff
	Response string `json:"response,omitempty"`
}

type CheckoutStepConfig struct {
	Key      string   `json:"key"`
	Label    string   `json:"label"`
	Type     string   `json:"type"` // text | number | select
	Required bool     `json:"required"`
	Options  []string `json:"options,omitempty"`
}

func DefaultProductButtons() []ProductButtonConfig {
	return []ProductButtonConfig{
		{Key: "order", Label: "Pesan Sekarang", Icon: "🛒", Action: "checkout"},
		{Key: "ask", Label: "Tanya Detail", Icon: "💬", Action: "ai"},
	}
}

func DefaultCheckoutStepsForType(productType string) []CheckoutStepConfig {
	note := CheckoutStepConfig{Key: "note", Label: "Ada catatan tambahan? Ketik lewati jika tidak ada.", Type: "text", Required: false}
	switch NormalizeProductType(productType) {
	case "digital":
		return []CheckoutStepConfig{
			{Key: "quantity", Label: "Mau pesan berapa lisensi atau akses?", Type: "number", Required: true},
			{Key: "customer_name", Label: "Pesanan ini atas nama siapa?", Type: "text", Required: true},
			{Key: "delivery_account", Label: "Kirim akses ke email atau akun mana?", Type: "text", Required: true}, note,
		}
	case "subscription":
		return []CheckoutStepConfig{
			{Key: "customer_name", Label: "Langganan ini atas nama siapa?", Type: "text", Required: true},
			{Key: "package", Label: "Paket atau durasi mana yang dipilih?", Type: "text", Required: true},
			{Key: "account", Label: "Akun atau email yang akan memakai layanan?", Type: "text", Required: true},
			{Key: "start_date", Label: "Kapan langganan ingin dimulai?", Type: "text"}, note,
		}
	case "service":
		return []CheckoutStepConfig{
			{Key: "customer_name", Label: "Layanan ini atas nama siapa?", Type: "text", Required: true},
			{Key: "need", Label: "Ceritakan kebutuhan atau hasil yang diinginkan.", Type: "text", Required: true},
			{Key: "schedule", Label: "Kapan waktu layanan yang diinginkan?", Type: "text", Required: true},
			{Key: "location", Label: "Layanan dilakukan online atau di lokasi mana?", Type: "text"}, note,
		}
	case "event":
		return []CheckoutStepConfig{
			{Key: "participant_name", Label: "Pendaftaran peserta atas nama siapa?", Type: "text", Required: true},
			{Key: "participants", Label: "Berapa peserta yang akan ikut?", Type: "number", Required: true},
			{Key: "session", Label: "Jadwal atau sesi mana yang dipilih?", Type: "text", Required: true},
			{Key: "contact", Label: "Email atau kontak peserta yang digunakan?", Type: "text"}, note,
		}
	case "donation":
		return []CheckoutStepConfig{
			{Key: "donor_name", Label: "Boleh dibantu nama lengkapnya?", Type: "text", Required: true},
			{Key: "items", Label: "Barang apa saja yang akan didonasikan?", Type: "text", Required: true},
			{Key: "condition", Label: "Bagaimana kondisi barangnya?", Type: "text", Required: true},
			{Key: "pickup_address", Label: "Di mana alamat lengkap penjemputannya?", Type: "text", Required: true},
			{Key: "pickup_schedule", Label: "Kapan waktu penjemputan yang diharapkan?", Type: "text"}, note,
		}
	case "other":
		return []CheckoutStepConfig{
			{Key: "customer_name", Label: "Permintaan ini atas nama siapa?", Type: "text", Required: true},
			{Key: "need", Label: "Pilihan atau kebutuhan apa yang diinginkan?", Type: "text", Required: true}, note,
		}
	}
	return []CheckoutStepConfig{
		{Key: "quantity", Label: "Mau pesan berapa?", Type: "number", Required: true},
		{Key: "customer_name", Label: "Pesanan ini atas nama siapa?", Type: "text", Required: true},
		{Key: "address", Label: "Kirim ke alamat lengkap mana?", Type: "text", Required: true},
		note,
	}
}

func InquiryButtons() []ProductButtonConfig {
	return slices.DeleteFunc(DefaultProductButtons(), func(b ProductButtonConfig) bool { return b.Action != "ai" })
}

func PickupOnly(p models.Product) bool {
	if NormalizeProductType(p.ProductType) != "physical" {
		return false
	}
	var details []models.ProductDetail
	if json.Unmarshal([]byte(p.DetailsJSON), &details) == nil {
		for _, d := range details {
			value := strings.TrimRight(strings.TrimSpace(d.Value), ".!")
			if strings.EqualFold(strings.TrimSpace(d.Label), "Pengiriman") && strings.EqualFold(value, "Hanya ambil di tempat") {
				return true
			}
		}
	}
	return false
}

func ValidConfigKey(value string) bool {
	if value == "" || len(value) > 40 {
		return false
	}
	for _, r := range value {
		if !((r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '_') {
			return false
		}
	}
	return true
}

func ValidateProductConfig(buttonsJSON, stepsJSON string) error {
	var buttons []ProductButtonConfig
	var steps []CheckoutStepConfig
	if err := json.Unmarshal([]byte(buttonsJSON), &buttons); err != nil {
		return fmt.Errorf("tombol produk tidak valid")
	}
	if err := json.Unmarshal([]byte(stepsJSON), &steps); err != nil {
		return fmt.Errorf("langkah checkout tidak valid")
	}
	if err := validateProductButtons(buttons); err != nil {
		return err
	}
	return validateCheckoutSteps(steps)
}

func validateProductButtons(buttons []ProductButtonConfig) error {
	if len(buttons) == 0 || len(buttons) > 3 {
		return fmt.Errorf("produk membutuhkan 1-3 tombol yang valid")
	}
	seen := map[string]bool{}
	validActions := map[string]bool{"checkout": true, "ai": true, "reply": true, "handoff": true}
	for _, button := range buttons {
		if !ValidConfigKey(button.Key) || seen[button.Key] || strings.TrimSpace(button.Label) == "" || len([]rune(button.Label)) > 24 || !validActions[button.Action] {
			return fmt.Errorf("konfigurasi tombol produk tidak valid")
		}
		if len([]rune(strings.TrimSpace(button.Icon))) > 8 {
			return fmt.Errorf("ikon tombol produk terlalu panjang")
		}
		if button.Action == "reply" && strings.TrimSpace(button.Response) == "" {
			return fmt.Errorf("tombol jawaban manual membutuhkan teks balasan")
		}
		seen[button.Key] = true
	}

	return nil
}

func validateCheckoutSteps(steps []CheckoutStepConfig) error {
	if len(steps) == 0 || len(steps) > 12 {
		return fmt.Errorf("checkout membutuhkan 1-12 langkah yang valid")
	}
	seen := map[string]bool{}
	for _, step := range steps {
		if !ValidConfigKey(step.Key) || strings.HasPrefix(step.Key, "_") || seen[step.Key] || strings.TrimSpace(step.Label) == "" || len([]rune(step.Label)) > 500 {
			return fmt.Errorf("konfigurasi langkah checkout tidak valid")
		}
		if step.Type != "text" && step.Type != "number" && step.Type != "select" {
			return fmt.Errorf("jenis jawaban checkout tidak valid")
		}
		if step.Type == "select" && (len(step.Options) < 2 || len(step.Options) > 10) {
			return fmt.Errorf("langkah pilihan membutuhkan 2-10 opsi")
		}
		if step.Type == "select" {
			options := make(map[string]bool)
			for _, item := range step.Options {
				key := strings.ToLower(strings.TrimSpace(item))
				if key == "" || options[key] {
					return fmt.Errorf("isi semua opsi dengan pilihan yang berbeda")
				}
				options[key] = true
			}
		}
		seen[step.Key] = true
	}
	return nil
}

func ParseProductButtons(p models.Product) []ProductButtonConfig {
	buttons := ParseProductButtonsJSON(p.ButtonsJSON)
	if !usableCheckoutSteps(p) {
		buttons = slices.DeleteFunc(buttons, func(b ProductButtonConfig) bool { return b.Action == "checkout" })
		if len(buttons) == 0 {
			return InquiryButtons()
		}
	}
	return buttons
}

func ParseProductButtonsJSON(raw string) []ProductButtonConfig {
	var buttons []ProductButtonConfig
	if strings.TrimSpace(raw) == "" {
		return DefaultProductButtons()
	}
	if json.Unmarshal([]byte(raw), &buttons) != nil || validateProductButtons(buttons) != nil {
		return InquiryButtons()
	}
	return buttons
}

func ParseCheckoutSteps(p models.Product) []CheckoutStepConfig {
	var steps []CheckoutStepConfig
	if json.Unmarshal([]byte(p.CheckoutStepsJSON), &steps) != nil || len(steps) == 0 {
		steps = DefaultCheckoutStepsForType(p.ProductType)
	}
	if PickupOnly(p) {
		steps = slices.DeleteFunc(steps, func(step CheckoutStepConfig) bool { return step.Key == "address" })
	}
	return steps
}

// UsesCheckoutPreset compares effective fields so older clients and pickup-only
// products can switch types without carrying a shipping form into a digital sale.
// A renamed, reordered or otherwise customized question stays owner-controlled.
func UsesCheckoutPreset(p models.Product) bool {
	if strings.TrimSpace(p.CheckoutStepsJSON) != "" && !json.Valid([]byte(p.CheckoutStepsJSON)) {
		return false
	}
	fields := ParseCheckoutSteps(p)
	p.CheckoutStepsJSON = ""
	return slices.EqualFunc(fields, ParseCheckoutSteps(p), func(actual, expected CheckoutStepConfig) bool {
		if actual.Key != expected.Key || actual.Type != expected.Type || actual.Required != expected.Required || len(actual.Options) != 0 {
			return false
		}
		if actual.Key == "note" && NormalizeProductType(p.ProductType) == "physical" {
			switch actual.Label {
			case "Ada catatan untuk pesanan? Ketik *lewati* jika tidak ada.", "Ada catatan untuk pesanan? Ketik lewati jika tidak ada.":
				return true
			}
		}
		return actual.Label == expected.Label
	})
}

// An empty field on older catalogs means "use the preset". A broken saved
// form must never start a different data collection flow.
func usableCheckoutSteps(product models.Product) bool {
	if strings.TrimSpace(product.CheckoutStepsJSON) == "" {
		return true
	}
	var fields []CheckoutStepConfig
	if json.Unmarshal([]byte(product.CheckoutStepsJSON), &fields) != nil || validateCheckoutSteps(fields) != nil {
		return false
	}
	return !PickupOnly(product) || slices.ContainsFunc(fields, func(f CheckoutStepConfig) bool { return f.Key != "address" })
}

func ProductHasCheckout(product models.Product) bool {
	for _, button := range ParseProductButtons(product) {
		if button.Action == "checkout" {
			return true
		}
	}
	return false
}

// The model needs to know which information is required, never internal
// instructions from a button, example, confirmation template or field label.
func productOrderEvidence(product models.Product) map[string]any {
	if !ProductHasCheckout(product) {
		return map[string]any{"enabled": false}
	}
	keys := make([]string, 0)
	custom := false
	for _, step := range ParseCheckoutSteps(product) {
		if !step.Required {
			continue
		}
		switch step.Key {
		case "customer_name", "quantity", "address", "delivery_account", "account", "need", "schedule", "location", "package", "start_date", "participant_name", "participants", "session", "contact", "donor_name", "items", "condition", "pickup_address", "pickup_schedule", "note":
			keys = append(keys, step.Key)
		default:
			custom = true
		}
	}
	return map[string]any{"enabled": true, "confirmation_required": true, "required_fields": keys, "other_required_fields": custom, "handoff_after_confirmation": product.CheckoutHandoff}
}
