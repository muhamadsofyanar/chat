// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

const maxProductReadBytes = 24000

// Keep live checks, discovery and the detailed read on the same snapshot.
var agentProductColumns = []string{"id", "name", "product_type", "price", "description", "details_json", "knowledge", "ai_sales_guidance", "buttons_json", "checkout_steps_json", "checkout_handoff", "image_path", "image_mime", "updated_at"}

func productEvidence(p models.Product, full bool) (map[string]any, bool) {
	data := map[string]any{"product_id": p.ID, "name": p.Name, "product_type": NormalizeProductType(p.ProductType), "order_via_chat": productOrderEvidence(p), "price": p.Price, "image": availableAgentImage("product", p.ID, p.ImagePath)}
	truncated := false
	for _, field := range []struct {
		name, text string
		limit      int
	}{{"description", p.Description, 1000}, {"details", p.DetailsJSON, 1200}, {"knowledge", p.Knowledge, 1500}} {
		value := field.text
		if !full {
			value = clipContextText(value, field.limit)
		}
		data[field.name] = value
		truncated = truncated || value != field.text
	}
	data["truncated"] = truncated
	return data, truncated
}

// Caller holds the turn lock. Truncated rows are discovery only: their claims
// cannot support an answer or calculation until read_product has supplied the
// full conditions. Other complete catalog results remain usable.
func (s *agentTurnState) recordProduct(p models.Product, full bool) map[string]any {
	if s.productFacts == nil {
		s.productFacts = map[uint]models.Product{}
	}
	if s.productIncomplete == nil {
		s.productIncomplete = map[uint]bool{}
	}
	if previous, ok := s.productFacts[p.ID]; ok && productDeliveryDigest(previous) == productDeliveryDigest(p) && !s.productIncomplete[p.ID] {
		full = true // A later search must not discard a completed read.
	}
	data, truncated := productEvidence(p, full)
	s.productFacts[p.ID], s.productIncomplete[p.ID] = p, truncated
	key := fmt.Sprintf("product:%d", p.ID)
	if truncated {
		s.recordBusinessFact(key, "")
	} else {
		raw, _ := json.Marshal(data)
		s.recordBusinessFact(key, string(raw))
	}
	// Guidance belongs to the planner only. Never include it in the JSON
	// serialized above for the fact checker, amounts, calculations or conflicts.
	if guidance := strings.TrimSpace(p.AISalesGuidance); guidance != "" {
		if full {
			data["sales_guidance_only"] = guidance
		} else {
			data["sales_guidance_only"] = clipContextText(guidance, 1200)
			data["guidance_truncated"] = data["sales_guidance_only"] != guidance
		}
	}
	for _, id := range s.productIDs {
		if id == p.ID {
			return data
		}
	}
	s.productIDs = append(s.productIDs, p.ID)
	return data
}

func (s *agentTurnState) readProduct(ctx context.Context, agentID uint, in agentToolInput) (*agentToolResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.productFacts[in.ProductID]; !ok || in.ProductID == 0 {
		return &agentToolResult{Issue: "unknown_product", Notice: "Pilih product_id dari lookup_products terlebih dahulu."}, nil
	}
	var p models.Product
	if err := database.DB.WithContext(ctx).Select(agentProductColumns).Where("agent_id = ? AND id = ?", agentID, in.ProductID).First(&p).Error; err != nil {
		return nil, err
	}
	if len(p.Name)+len(p.Description)+len(p.DetailsJSON)+len(p.Knowledge) > maxProductReadBytes {
		return &agentToolResult{Issue: "source_too_long", Notice: "Rincian produk terlalu panjang untuk diperiksa lengkap. Jangan menyimpulkan aturan dari cuplikan; gunakan sumber resmi lain yang lengkap atau handoff."}, nil
	}
	if s.freshBusinessFacts(ctx, agentID) != "" {
		s.clearCalculations()
	}
	return &agentToolResult{Data: s.recordProduct(p, true), Notice: "Rincian lengkap produk. Pertahankan batasan dan syarat yang relevan saat menjawab."}, nil
}

// AnswerProduct is intentionally separate from a knowledge source. A catalog
// ID must never become the revision ID of a similarly numbered FAQ.
type AnswerProduct struct {
	ID    uint   `json:"id"`
	Name  string `json:"name"`
	Price string `json:"price,omitempty"`
}

// Report only complete reads linked to a checked factual response, not
// everything the model discovered while searching for alternatives.
func (s *agentTurnState) answerProducts() []AnswerProduct {
	if s.approved == nil || s.approved.input.Kind != "answer" {
		return nil
	}
	text := catalogWords(s.approved.input.Answer)
	var out []AnswerProduct
	for _, id := range s.productIDs {
		p, ok := s.productFacts[id]
		if !ok || s.productIncomplete[id] {
			continue
		}
		if !catalogNameIn(p.Name, text) && !(catalogNameIn(p.Name, catalogWords(s.userMessage)) && p.Price != "" && strings.Contains(s.approved.input.Answer, p.Price)) {
			continue
		}
		out = append(out, AnswerProduct{ID: id, Name: p.Name, Price: p.Price})
	}
	return out
}
