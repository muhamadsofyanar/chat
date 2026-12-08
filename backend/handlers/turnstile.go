// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"encoding/json"
	"log"
	"net/http"
	"net/url"
	"os"
)

// verifyTurnstile memeriksa token Turnstile ke Cloudflare.
// Kalau TURNSTILE_SECRET_KEY belum diset, skip (dev mode).
func verifyTurnstile(token string) bool {
	if token == "" {
		return false
	}
	secret := os.Getenv("TURNSTILE_SECRET_KEY")
	if secret == "" {
		return true
	}
	resp, err := http.PostForm("https://challenges.cloudflare.com/turnstile/v0/siteverify", url.Values{
		"secret":   {secret},
		"response": {token},
	})
	if err != nil {
		log.Printf("Turnstile verify error: %v", err)
		return false
	}
	defer resp.Body.Close()
	var result struct {
		Success bool `json:"success"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return false
	}
	return result.Success
}
