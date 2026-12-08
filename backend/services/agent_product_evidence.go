// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"context"
	"encoding/json"
	"fmt"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

const maxProductReadBytes = 24000

func productEvidence(p models.Product, full bool) (map[string]any, bool) {
	data := map[string]any{"product_id": p.ID, "name": p.Name, "product_type": p.ProductType, "price": p.Price, "image": availableAgentImage("product", p.ID, p.ImagePath)}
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
	if err := database.DB.WithContext(ctx).Select("id", "name", "product_type", "price", "description", "details_json", "knowledge", "image_path", "image_mime", "updated_at").Where("agent_id = ? AND id = ?", agentID, in.ProductID).First(&p).Error; err != nil {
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
