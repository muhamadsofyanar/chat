// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"os"
	"strings"
)

// Optional operator-controlled pilot scope. An unset value preserves normal
// operation; a configured list only permits exact, validated phone numbers.
// This is checked at ingress and again immediately before automatic delivery.
func AutomaticRecipientAllowed(number string) bool {
	raw := strings.TrimSpace(os.Getenv("CHATLOOP_AI_PILOT_RECIPIENTS"))
	if raw == "" {
		return true
	}
	if strings.Contains(number, "@") {
		return false
	}
	number = NormalizePhone(number)
	if valid, _ := ValidatePhoneForWA(number); !valid {
		return false
	}
	for _, item := range strings.Split(raw, ",") {
		candidate := NormalizePhone(strings.TrimSpace(item))
		if valid, _ := ValidatePhoneForWA(candidate); valid && candidate == number {
			return true
		}
	}
	return false
}
