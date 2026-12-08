// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"fmt"
	"regexp"
	"sort"
	"strings"
	"unicode/utf8"
)

// MessageRecipient carries a snapshot of each recipient's campaign data.
// Keeping it with the job makes scheduling, retries and sender rotation stable.
type MessageRecipient struct {
	Number    string            `json:"number"`
	Name      string            `json:"name"`
	Variables map[string]string `json:"variables,omitempty"`
}

var messageVariablePattern = regexp.MustCompile(`\{([a-zA-Z][a-zA-Z0-9_]*)\}`)
var messageVariableKey = regexp.MustCompile(`^[a-z][a-z0-9_]{0,63}$`)

func MessageVariableNames(message string) []string {
	seen := map[string]bool{}
	var names []string
	for _, match := range messageVariablePattern.FindAllStringSubmatch(message, -1) {
		key := strings.ToLower(match[1])
		if !seen[key] {
			seen[key] = true
			names = append(names, key)
		}
	}
	return names
}

func validateRecipientVariables(r MessageRecipient, required []string) error {
	if len(r.Variables) > 50 {
		return fmt.Errorf("maksimal 50 variabel tambahan per penerima")
	}
	keys := make([]string, 0, len(r.Variables))
	for key := range r.Variables {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	for _, key := range keys {
		if !messageVariableKey.MatchString(key) || key == "nama" || key == "nomor" || key == "constructor" || key == "prototype" {
			return fmt.Errorf("nama variabel %q tidak valid; gunakan huruf kecil, angka, dan garis bawah, selain nama/nomor", key)
		}
		if utf8.RuneCountInString(r.Variables[key]) > 2000 {
			return fmt.Errorf("nilai {%s} melebihi 2.000 karakter", key)
		}
	}
	for _, key := range required {
		if key == "nama" { // The established fallback for an unnamed contact is kak.
			continue
		}
		value := r.Variables[key]
		if key == "nomor" {
			value = r.Number
		}
		if strings.TrimSpace(value) == "" {
			return fmt.Errorf("nilai {%s} belum diisi", key)
		}
	}
	return nil
}

// Validate every branch of spin text before storing the job, so an unchosen
// preview branch cannot conceal missing data until messages are already sent.
func ValidateMessageRecipients(message string, recipients []MessageRecipient) error {
	required := MessageVariableNames(message)
	for i, r := range recipients {
		if err := validateRecipientVariables(r, required); err != nil {
			return fmt.Errorf("Penerima ke-%d: %w", i+1, err)
		}
	}
	return nil
}

// Render once, after spin selection. Values are literal recipient data: braces,
// dollar signs or spin syntax inside a value never trigger another substitution.
func RenderRecipientMessage(message string, r MessageRecipient) (string, error) {
	if err := validateRecipientVariables(r, MessageVariableNames(message)); err != nil {
		return "", err
	}
	return messageVariablePattern.ReplaceAllStringFunc(message, func(token string) string {
		key := strings.ToLower(token[1 : len(token)-1])
		switch key {
		case "nama":
			if name := strings.TrimSpace(r.Name); name != "" {
				return name
			}
			return "kak"
		case "nomor":
			return r.Number
		default:
			return r.Variables[key]
		}
	}), nil
}
