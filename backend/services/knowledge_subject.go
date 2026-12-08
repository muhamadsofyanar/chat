// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"gorm.io/gorm"
	"net/url"
	"strings"
	"unicode"
	"wa-assistant/backend/models"
)

// Product-page metadata narrows discovery; it never proves prices or other
// business facts. General policy pages stay available alongside the product.
func knowledgeSubject(k models.Knowledge) (string, []string) {
	sourceURL := k.SourceURL
	if k.SubjectURL != "" {
		sourceURL = k.SubjectURL
	}
	u, err := url.Parse(sourceURL)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return "", nil
	}
	parts := strings.Split(strings.Trim(u.Path, "/"), "/")
	if len(parts) < 2 {
		return "", nil
	}
	switch strings.ToLower(parts[len(parts)-2]) {
	case "p", "product", "products", "produk", "course", "courses", "kelas", "layanan":
	default:
		return "", nil
	}
	label, err := url.PathUnescape(parts[len(parts)-1])
	if err != nil {
		return "", nil
	}
	label = strings.ReplaceAll(strings.ReplaceAll(label, "-", " "), "_", " ")
	u.RawQuery, u.Fragment = "", ""
	return strings.ToLower(strings.TrimSuffix(u.String(), "/")), knowledgeSubjectTokens(label)
}

// Corrections keep their simulation provenance while inheriting the product
// identity of the reviewed source. Archived parent text is never answer evidence.
func ResolveKnowledgeSubjects(db *gorm.DB, agentID uint, rows []models.Knowledge) error {
	needed := false
	for i := range rows {
		rows[i].SubjectURL = ""
		if rows[i].SupersedesID > 0 {
			needed = true
		}
	}
	if !needed {
		return nil
	}
	var lineage []models.Knowledge
	if err := db.Select("id", "agent_id", "source_url", "supersedes_id").Where("agent_id = ?", agentID).Find(&lineage).Error; err != nil {
		return err
	}
	byID := map[uint]models.Knowledge{}
	for _, row := range lineage {
		byID[row.ID] = row
	}
	for i := range rows {
		if id, _ := knowledgeSubject(rows[i]); id != "" {
			continue
		}
		current := rows[i]
		seen := map[uint]bool{}
		for depth := 0; depth < 20 && current.AgentID == agentID; depth++ {
			if id, _ := knowledgeSubject(current); id != "" {
				rows[i].SubjectURL = id
				break
			}
			if current.SupersedesID == 0 || seen[current.SupersedesID] {
				break
			}
			seen[current.SupersedesID] = true
			parent, ok := byID[current.SupersedesID]
			if !ok {
				break
			}
			current = parent
		}
	}
	return nil
}

func knowledgeSubjectTokens(text string) []string {
	tokens := tokenizeQuery(text)
	seen := map[string]bool{}
	for _, token := range tokens {
		seen[token] = true
	}
	for _, token := range strings.FieldsFunc(strings.ToLower(text), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsNumber(r) }) {
		if token == "whatsapp" {
			token = "wa"
		}
		shortName := token == "wa" || token == "ai"
		number := token != "" && strings.TrimFunc(token, unicode.IsDigit) == ""
		if (shortName || number) && !seen[token] {
			tokens = append(tokens, token)
			seen[token] = true
		}
	}
	return tokens
}

func selectKnowledgeSubjects(query string, items []KBItem) []KBItem {
	subjects := map[string][]string{}
	frequency := map[string]int{}
	for _, item := range items {
		id, tokens := knowledgeSubject(item.K)
		if id == "" || subjects[id] != nil {
			continue
		}
		subjects[id] = tokens
		seen := map[string]bool{}
		for _, token := range tokens {
			if !seen[token] {
				frequency[token]++
				seen[token] = true
			}
		}
	}
	if len(subjects) < 2 {
		return items
	}
	queryTokens := map[string]bool{}
	for _, token := range knowledgeSubjectTokens(query) {
		queryTokens[token] = true
	}
	selected := map[string]bool{}
	for id, tokens := range subjects {
		seen := map[string]bool{}
		matches := 0
		score := 0.0
		for _, token := range tokens {
			if queryTokens[token] && !seen[token] {
				matches++
				score += 1.0 / float64(frequency[token])
				seen[token] = true
			}
		}
		if matches >= 2 && score >= 1.4 {
			selected[id] = true
		}
	}
	if len(selected) == 0 {
		return items
	}
	filtered := make([]KBItem, 0, len(items))
	for _, item := range items {
		id, _ := knowledgeSubject(item.K)
		if id == "" || selected[id] {
			filtered = append(filtered, item)
		}
	}
	return filtered
}

// Once a product is identified, rank its FAQs by the requested aspect. Repeating
// a long product name in every URL must not outrank a generic price/benefits FAQ.
func knowledgeAspectTokens(query string, items []KBItem) []string {
	tokens := tokenizeQuery(query)
	querySet := map[string]bool{}
	for _, token := range knowledgeSubjectTokens(query) {
		querySet[token] = true
	}
	matchedSubject := map[string]bool{}
	seen := map[string]bool{}
	for _, item := range items {
		id, subject := knowledgeSubject(item.K)
		if id == "" || seen[id] {
			continue
		}
		seen[id] = true
		matches := 0
		for _, token := range subject {
			if querySet[token] {
				matches++
			}
		}
		if matches < 2 {
			continue
		}
		for _, token := range subject {
			matchedSubject[token] = true
		}
	}
	if matchedSubject["wa"] {
		matchedSubject["whatsapp"] = true
	}
	var aspects []string
	for _, token := range tokens {
		if !matchedSubject[token] && !(len(matchedSubject) > 0 && knowledgeAspectFillers[token]) {
			aspects = append(aspects, token)
		}
	}
	if len(aspects) == 0 {
		return tokens
	}
	return aspects
}

// With a known product these words describe the request's shape, not a fact
// to rank. Keeping "produk" can push every generic FAQ above the price FAQ.
var knowledgeAspectFillers = map[string]bool{
	"produk": true, "kelas": true, "kursus": true, "berapa": true, "bagaimana": true,
	"saja": true, "utama": true, "sekarang": true, "bandingkan": true, "banding": true,
	"buat": true, "satu": true, "poin": true, "per": true, "jelaskan": true, "detail": true,
	"secara": true, "setelah": true, "kalau": true, "sebelum": true, "resmi": true,
}

func sameKnowledgeSubject(a, b models.Knowledge) bool {
	left, _ := knowledgeSubject(a)
	right, _ := knowledgeSubject(b)
	return left != "" && left == right && a.Scope == b.Scope
}

// Distinct product pages must not be deduplicated merely because both have
// generic questions like "Apa saja manfaat produk ini?".
func DifferentKnowledgeSubjects(a, b models.Knowledge) bool {
	left, _ := knowledgeSubject(a)
	right, _ := knowledgeSubject(b)
	return left != "" && right != "" && left != right
}
