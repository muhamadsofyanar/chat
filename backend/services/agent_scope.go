// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"sort"
	"strings"
	"time"

	"wa-assistant/backend/models"
)

// A location in the most recent customer message can clarify a follow-up.
// Do not carry a location across an intervening handoff, old conversation or
// an assistant's suggestion that the customer did not actually choose.
func previousScopeMessage(history []models.ChatHistory, agentID uint, sender string) string {
	for i := len(history) - 1; i >= 0 && i >= len(history)-2; i-- {
		row := history[i]
		if row.Revoked || row.FromHuman || row.MediaType == "system" || (row.AgentID != 0 && row.AgentID != agentID) || (sender != "" && sender != row.Sender) || (!row.CreatedAt.IsZero() && time.Since(row.CreatedAt) > 30*time.Minute) {
			return ""
		}
		if msg := strings.TrimSpace(row.Message); msg != "" {
			return msg
		}
		if DeliveredChatContext(row).Reply == "" {
			return ""
		}
	}
	return ""
}

func scopeLabel(value string) string {
	name := strings.TrimSpace(catalogWords(value))
	if name == "general" {
		return ""
	}
	for _, prefix := range []string{"cabang ", "lokasi ", "area ", "wilayah ", "paket ", "kelas ", "layanan ", "produk "} {
		if rest, ok := strings.CutPrefix(name, prefix); ok {
			return rest
		}
	}
	return name
}

// Consume longer labels first so "Bandung Barat" doesn't imply "Bandung".
// If both are named independently they remain two distinct requests.
func namedScopes(labels []string, text string) map[string]bool {
	words := catalogWords(text)
	found := map[string]bool{}
	for _, label := range labels {
		token := " " + label + " "
		if strings.Contains(words, token) {
			found[label] = true
			words = strings.ReplaceAll(words, token, " ")
		}
	}
	return found
}

func priorScopeApplies(prior, question string, labels []string) bool {
	words := catalogWords(prior)
	for _, marker := range []string{" cabang ", " paket ", " kelas ", " layanan ", " produk ", " lokasi "} {
		for _, label := range labels {
			if strings.Contains(words, marker+label+" ") {
				return true
			}
		}
	}
	for _, label := range labels {
		if strings.TrimSpace(words) == label {
			return true
		}
	}
	previous := knowledgeQualifierTerms(prior)
	for term := range knowledgeQualifierTerms(question) {
		if previous[term] {
			return true
		}
	}
	return false
}

// Scope is not a conflict. If active variants of the same FAQ give different
// answers, require the selected evidence to match the requested variant.
// A comparison without a selected scope is allowed only if it labels all variants.
func (s *agentTurnState) checkKnowledgeScopes(all, selected []models.Knowledge, answer string) bool {
	if len(selected) == 0 {
		return true
	}
	byQuestion := make(map[string]map[string]bool)
	for _, src := range selected {
		label := scopeLabel(src.Scope)
		if label == "" {
			continue
		}
		key := catalogWords(src.Question)
		if byQuestion[key] == nil {
			byQuestion[key] = make(map[string]bool)
		}
		byQuestion[key][label] = true
	}
	for key, chosen := range byQuestion {
		var labels []string
		seen := map[string]bool{}
		facts := map[string]bool{}
		for _, item := range all {
			if catalogWords(item.Question) != key {
				continue
			}
			label := scopeLabel(item.Scope)
			if label == "" {
				continue
			}
			if !seen[label] {
				labels = append(labels, label)
				seen[label] = true
			}
			facts[strings.TrimSpace(item.Answer)] = true
		}
		if len(labels) < 2 || len(facts) < 2 {
			continue
		}
		sort.Slice(labels, func(i, j int) bool { return len(labels[i]) > len(labels[j]) })
		asked := namedScopes(labels, s.userMessage)
		if len(asked) == 0 && s.previousScope != "" && priorScopeApplies(s.previousScope, key, labels) {
			asked = namedScopes(labels, s.previousScope)
		}
		stated := namedScopes(labels, answer)
		if len(asked) == 0 {
			asked = seen
		}
		for _, label := range labels {
			if asked[label] != chosen[label] || (stated[label] && !chosen[label]) || (chosen[label] && len(chosen) > 1 && !stated[label]) {
				return false
			}
		}
	}
	return true
}

// Classify only simple, unqualified questions. Unknown words (including
// locations, dates, a second request or a particular product) go to the agent.
func simpleScopedTopic(text string) string {
	if len(text) > 200 || strings.Count(text, "?") > 1 {
		return ""
	}
	var words []string
	for _, term := range strings.Fields(catalogWords(text)) {
		if term == "tanya" {
			continue
		}
		switch strings.TrimSuffix(term, "nya") {
		case "hai", "halo", "kak", "sis", "min", "gan", "permisi", "maaf", "ya", "dong", "saya", "aku", "mohon", "tolong", "boleh", "mau", "ingin", "tahu", "info", "berapa", "brp", "kapan", "mana", "dimana", "di", "dari", "sampai", "mulai", "pukul", "jam", "kah", "sih", "apakah", "apa", "itu", "yang":
			continue
		case "toko", "cabang", "kantor", "outlet", "gerai":
			words = append(words, "tempat")
		default:
			words = append(words, strings.TrimSuffix(term, "nya"))
		}
	}
	switch strings.Join(words, " ") {
	case "buka", "buka tempat", "tempat buka", "operasional", "operasional tempat", "tempat operasional", "buka tutup", "buka tutup tempat", "tutup", "tutup tempat", "tempat tutup":
		return "hours"
	case "alamat", "alamat tempat", "lokasi tempat", "tempat alamat", "tempat lokasi":
		return "address"
	case "harga paket", "biaya paket", "paket harga", "paket biaya":
		return "package"
	}
	return ""
}

// This is a fixed application question, never a factual answer or a model
// draft. It needs no provider round trip and cannot certify a successful test.
func (s *agentTurnState) missingScopeQuestion(ctx context.Context, agentID uint, tone string, history []models.ChatHistory, opt ChatOptions) string {
	if s.requiredHandoff || s.followUpDraft || s.allowedWorkflow != "" || s.collectionEvidence != "" || opt.CustomerAttachment || opt.ShippingContext != "" || EarlyHandoffReason(s.userMessage) != "" {
		return ""
	}
	topic := simpleScopedTopic(s.userMessage)
	if topic == "" {
		return ""
	}
	items, err := LoadKnowledgeForContext(ctx, agentID)
	if err != nil {
		return ""
	}
	byScope := map[string]string{}
	var labels []string
	different := false
	for _, item := range items {
		if simpleScopedTopic(item.K.Question) != topic {
			continue
		}
		label := scopeLabel(item.K.Scope)
		fact := strings.TrimSpace(item.K.Answer)
		if topic != "package" {
			// Other common schedule scopes need the model to ask the right kind of question.
			for _, part := range strings.Fields(label) {
				switch part {
				case "weekday", "weekend", "sabtu", "minggu", "hari", "senin", "selasa", "rabu", "kamis", "jumat", "libur", "ramadan", "musim", "periode", "online", "offline", "biasa", "malam", "pagi", "sore", "siang", "reguler", "member":
					return ""
				}
			}
		}
		if label == "" || fact == "" {
			return ""
		}
		if previous, exists := byScope[label]; exists {
			if previous != fact {
				return ""
			}
			continue
		}
		if len(labels) > 0 && byScope[labels[0]] != fact {
			different = true
		}
		labels = append(labels, label)
		byScope[label] = fact
	}
	if !different || len(namedScopes(labels, s.userMessage)) > 0 || (priorScopeApplies(s.previousScope, s.userMessage, labels) && len(namedScopes(labels, s.previousScope)) > 0) {
		return ""
	}
	reply := "Boleh tahu cabang yang dimaksud?"
	if strings.EqualFold(tone, "formal") {
		reply = "Cabang mana yang Anda maksud?"
	}
	if topic == "package" {
		reply = "Paket mana yang ingin dicek harganya?"
	}
	if len(history) > 0 && strings.TrimSpace(DeliveredChatContext(history[len(history)-1]).Reply) == reply {
		return ""
	}
	return reply
}
