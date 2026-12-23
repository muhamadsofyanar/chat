// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"errors"
	"regexp"
	"strings"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"gorm.io/gorm"
)

var (
	shippingRequest    = regexp.MustCompile(`(?i)\b(ongkir(?:nya)?|ongkos kirim|biaya (?:kirim|pengiriman)|(?:di)?kirim ke|pengiriman ke|berapa kirim)\b`)
	nonPostalTarget    = regexp.MustCompile(`(?i)(@|://|\b(?:email|e-mail|e mail|akun|akunnya|whats(?:app|ap)|wa|chat|nomor|nomer|nomor hp|tautan|link|inbox|dm|file|berkas|pdf|unduh|download|telegram|instagram)\b)`)
	nonCityWord        = regexp.MustCompile(`(?i)\b(?:jalan|jl|jln|blok|gang|gg|rumah|rt|rw|alamat|pakai|batal|boleh|bisa|jadi|tolong|ongkir|ongkos|kirim|saya|aku|kamu|dia|nama|gimana|bagaimana|apa|ini|itu|ya|mau|jangan|nggak|belum|tidak|hubungi|kok|kenapa|tanya|produk|harga|berapa|lama|cs|admin|pesan|terima|kasih)\b`)
	cityNameCharacters = regexp.MustCompile(`^[a-z][a-z -]{1,62}[a-z]$`)
)

func detectShippingIntent(msg string) bool {
	return shippingRequest.MatchString(msg) && !nonPostalTarget.MatchString(msg)
}

func shippingFollowup(previous models.ChatHistory) bool {
	reply := strings.ToLower(previous.Reply)
	asks := strings.ContainsAny(reply, "?？") || strings.Contains(reply, "sebutkan") || strings.Contains(reply, "boleh info")
	city := strings.Contains(reply, "kota") || strings.Contains(reply, "kabupaten") || strings.Contains(reply, "kecamatan")
	return asks && city && (detectShippingIntent(reply) || detectShippingIntent(previous.Message) || strings.Contains(reply, "tujuan pengiriman"))
}

// A shipping quote is a product capability. An optional address, a service
// location and an account for a digital delivery are not shipping addresses.
func productAllowsShipping(p models.Product) bool {
	if services.NormalizeProductType(p.ProductType) == "physical" {
		return !services.PickupOnly(p)
	}
	if services.ProductHasCheckout(p) {
		for _, field := range services.ParseCheckoutSteps(p) {
			if field.Required && field.Key == "address" {
				return true
			}
		}
	}
	return false
}

// Only send a city name from the user's current text for destination lookup.
// Reject contact details, numbers, addresses and unrelated follow-ups.
func shippingDestination(msg string, explicit bool) string {
	if nonPostalTarget.MatchString(msg) {
		return ""
	}
	city := strings.ToLower(strings.TrimSpace(msg))
	if explicit {
		city = extractDestinationCity(city)
	} else {
		city = strings.TrimPrefix(city, "ke ")
		city = cleanShippingWord(city)
		for _, suffix := range []string{" kak", " gan", " min", " bro", " bang", " mas", " mbak", " mba", " ya", " dong"} {
			city = strings.TrimSuffix(city, suffix)
		}
	}
	city = cleanShippingWord(city)
	if !cityNameCharacters.MatchString(city) || len(strings.Fields(city)) > 5 || nonCityWord.MatchString(city) {
		return ""
	}
	return strings.Join(strings.Fields(city), " ")
}

func shippingProductScope(agentID uint, msg, previous string) (name string, canQuote, mixed bool) {
	for _, text := range []string{msg, previous} {
		if text == "" {
			continue
		}
		if p, ok := matchedCatalogItem(agentID, text); ok {
			return p.Name, productAllowsShipping(p), false
		}
	}
	// A merchant without a catalog can configure delivery from knowledge.
	// Mixed catalogs need the item before a generic question can be quoted.
	var products []models.Product
	var eligible, other bool
	err := database.DB.Select("id", "product_type", "details_json", "buttons_json", "checkout_steps_json").Where("agent_id = ?", agentID).FindInBatches(&products, 128, func(_ *gorm.DB, _ int) error {
		for _, p := range products {
			if productAllowsShipping(p) {
				eligible = true
			} else {
				other = true
			}
			if eligible && other {
				return errors.New("mixed catalog")
			}
		}
		return nil
	}).Error
	if eligible && other {
		return "", false, true
	}
	return "", err == nil && !other, false
}
