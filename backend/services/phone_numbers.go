// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

// WhatsApp expects +country-code queries. One number may arrive from several
// imports/formats; checking it once avoids duplicate work and double-prefix bugs.
func whatsAppNumberQueries(numbers []string) []string {
	queries := make([]string, 0, len(numbers))
	seen := make(map[string]bool, len(numbers))
	for _, input := range numbers {
		number := NormalizePhone(input)
		if valid, _ := ValidatePhoneForWA(number); !valid || seen[number] {
			continue
		}
		seen[number] = true
		queries = append(queries, "+"+number)
	}
	return queries
}
