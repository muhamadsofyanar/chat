// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"unicode"

	"gorm.io/gorm"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

// Relevance only, never a factual verdict. URL identity wins when both sources
// have it. Manual/PDF sources can instead share a distinctive topic anchor; the
// reviewer still checks actual product/scope and whether rules conflict.
func comparisonKnowledgeRelevant(a, b models.Knowledge) bool {
	left, _ := knowledgeSubject(a)
	right, _ := knowledgeSubject(b)
	if left != "" && right != "" {
		return left == right && comparisonScopesCompatible(a.Scope, b.Scope)
	}
	if !comparisonScopesCompatible(a.Scope, b.Scope) {
		return false
	}
	anchors := comparisonAnchors(a.Question)
	if len(anchors) == 0 {
		anchors = comparisonAnchors(a.Answer)
	}
	other := comparisonAnchors(b.Question + " " + b.Answer)
	for anchor := range anchors {
		if other[anchor] {
			return true
		}
	}
	// Without a named product, a policy aspect itself may be the only
	// link between two opposing rules ("boleh retur" and "tidak boleh retur").
	// Use this solely to supply counter-evidence to the reviewer.
	if len(anchors) == 0 || len(comparisonAnchors(b.Question)) == 0 {
		right := knowledgeQualifierTerms(b.Question)
		for term := range knowledgeQualifierTerms(a.Question) {
			if right[term] && hasKnowledgeSearchAspect(term) {
				return true
			}
		}
	}
	return false
}

func comparisonScopesCompatible(a, b string) bool {
	a, b = strings.ToLower(strings.TrimSpace(a)), strings.ToLower(strings.TrimSpace(b))
	return a == b || a == "" || b == "" || a == "general" || b == "general"
}

func comparisonAnchors(text string) map[string]bool {
	// These are generic question/rule words, not a product or a tenant-specific
	// allowlist. Policy negation is deliberately not used to decide relevance.
	const generic = "apa apakah bagaimana berapa kapan siapa mana boleh tidak belum sudah untuk dengan pada dari yang dan atau ini itu kami saya kamu anda kak kakak ada punya memiliki tersedia termasuk hanya saja setiap semua produk paket kelas kursus layanan aturan syarat ketentuan kebijakan batasan batas lisensi penggunaan izin larangan dijual jual ulang membeli beli harga biaya retur refund garansi sertifikat cara fitur manfaat akses pembayaran informasi tentang terkait berlaku pribadi"
	ignore := map[string]bool{}
	for _, word := range strings.Fields(generic) {
		ignore[word] = true
	}
	out := map[string]bool{}
	for _, token := range knowledgeSubjectTokens(text) {
		if !ignore[token] && !knowledgeAspectFillers[token] {
			out[token] = true
		}
	}
	return out
}

// Use whole normalized words to link an unambiguous catalog name to an FAQ.
// A word fragment such as "pro" within "program" is not a match.
func catalogWords(text string) string {
	return " " + strings.Join(strings.FieldsFunc(strings.ToLower(text), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsNumber(r) }), " ") + " "
}

func catalogNameIn(name, text string) bool {
	key := catalogWords(name)
	return len([]rune(key)) >= 4 && strings.Contains(text, key)
}

func knowledgeCatalogText(k models.Knowledge) string {
	_, label := knowledgeSubject(k)
	return catalogWords(k.Question) + "\n" + catalogWords(k.Answer) + "\n" + catalogWords(strings.Join(label, " "))
}

// Cross-check the other side of the catalog/FAQ boundary even when the model
// consulted only one tool. Additional sources can contradict, never silently
// supply claims the model did not read. Keep these snapshots for delivery.
func (s *agentTurnState) comparisonEvidence(ctx context.Context, agentID uint, sources []models.Knowledge, answer string) ([]models.Knowledge, []models.Product, []map[string]any, string) {
	if len(sources) == 0 && len(s.productFacts) == 0 {
		return nil, nil, nil, ""
	}
	fail := func(issue string) ([]models.Knowledge, []models.Product, []map[string]any, string) {
		return nil, nil, nil, issue
	}
	selected := map[uint]bool{}
	requested := catalogWords(s.userMessage) + "\n" + catalogWords(answer)
	var mention strings.Builder
	mention.WriteString(requested)
	for _, source := range sources {
		selected[source.ID] = true
		mention.WriteString("\n" + knowledgeCatalogText(source))
	}
	var counterProducts []models.Product
	if len(sources) > 0 && database.DB != nil {
		// Scan only IDs and labels in batches; never load all catalog descriptions,
		// embeddings or sales guidance just to compare one named product.
		db := database.DB.WithContext(ctx).Where("agent_id = ?", agentID)
		var labels []models.Product
		var ids []uint
		err := db.Session(&gorm.Session{}).Select("id", "name").FindInBatches(&labels, 256, func(_ *gorm.DB, _ int) error {
			for _, item := range labels {
				if _, known := s.productFacts[item.ID]; known && !s.productIncomplete[item.ID] {
					continue
				}
				if catalogNameIn(item.Name, mention.String()) {
					ids = append(ids, item.ID)
					if len(ids) > 12 {
						return fmt.Errorf("too many matching catalog entries")
					}
				}
			}
			return nil
		}).Error
		if len(ids) > 12 {
			return fail("source_too_long")
		}
		if err != nil {
			return fail("source_unavailable")
		}
		if len(ids) > 0 {
			if err := db.Select(agentProductColumns).Where("id IN ?", ids).Order("id").Find(&counterProducts).Error; err != nil || len(counterProducts) != len(ids) {
				return fail("operational_changed")
			}
		}
	}
	all := s.knowledge
	if database.DB != nil {
		items, err := LoadKnowledgeForContext(ctx, agentID)
		if err != nil {
			return fail("source_unavailable")
		}
		all = make([]models.Knowledge, 0, len(items))
		for _, item := range items {
			all = append(all, item.K)
		}
	}
	if !s.checkKnowledgeScopes(all, sources, answer) {
		return fail("scope_mismatch")
	}
	var products []string
	for id, p := range s.productFacts {
		if !s.productIncomplete[id] && (len(s.productFacts) == 1 || catalogNameIn(p.Name, requested) || strings.Contains(answer, p.Price) && p.Price != "") {
			products = append(products, p.Name)
		}
	}
	var comparison []models.Knowledge
	for _, candidate := range all {
		if selected[candidate.ID] {
			continue
		}
		related := false
		for _, source := range sources {
			if comparisonKnowledgeRelevant(source, candidate) {
				related = true
				break
			}
		}
		if !related && len(products) > 0 {
			text := knowledgeCatalogText(candidate)
			for _, name := range products {
				if catalogNameIn(name, text) {
					related = true
					break
				}
			}
		}
		if related {
			comparison = append(comparison, candidate)
		}
	}
	if len(comparison)+len(counterProducts) > 40 {
		return fail("source_too_long")
	}
	current, issue := currentKnowledgeSources(ctx, agentID, comparison)
	if issue != "" {
		return fail(issue)
	}
	var data []map[string]any
	size := 0
	for _, candidate := range current {
		size += len(candidate.Question) + len(candidate.Answer) + len(candidate.Scope)
		if len([]rune(candidate.Answer)) > 12000 || size > 48000 {
			return fail("source_too_long")
		}
		data = append(data, map[string]any{"source_id": candidate.ID, "question": candidate.Question, "answer": candidate.Answer, "scope": candidate.Scope})
	}
	for _, p := range counterProducts {
		evidence, _ := productEvidence(p, true)
		raw, _ := json.Marshal(evidence)
		size += len(raw)
		if len(raw) > maxProductReadBytes || size > 48000 {
			return fail("source_too_long")
		}
		data = append(data, map[string]any{"source_id": fmt.Sprintf("product:%d", p.ID), "question": p.Name, "answer": string(raw), "scope": "catalog"})
	}
	return current, counterProducts, data, ""
}
