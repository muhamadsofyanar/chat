// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

// Keep the evidence actually reviewed, including calculation inputs and sources
// checked for contradictions, until the last bubble has been delivered.
func (s *agentTurnState) attachDeliveryEvidence(r *ChatResult) {
	seen := map[uint]bool{}
	for _, k := range r.knowledgeSnapshot {
		seen[k.ID] = true
	}
	add := func(k models.Knowledge) {
		if !seen[k.ID] {
			r.knowledgeSnapshot = append(r.knowledgeSnapshot, k)
			seen[k.ID] = true
		}
	}
	if s.approved != nil {
		for _, k := range s.approved.comparison {
			add(k)
		}
	}
	for _, id := range s.calculationSourceIDs {
		for _, k := range s.knowledge {
			if k.ID == id {
				add(k)
				break
			}
		}
	}
	r.productSnapshot = map[uint]models.Product{}
	if s.approved != nil {
		for _, p := range s.approved.comparisonProducts {
			r.productSnapshot[p.ID] = p
		}
	}
	for id, p := range s.productFacts {
		if !s.productIncomplete[id] {
			r.productSnapshot[id] = p
		}
	}
	r.orderSnapshot = map[uint]models.ProductOrder{}
	for id, o := range s.orderFacts {
		r.orderSnapshot[id] = o
	}
}

type deliveryEvidenceRef struct {
	Kind        string `json:"kind"`
	ID          uint   `json:"id"`
	Digest      string `json:"digest"`
	AnswerBytes int    `json:"answer_bytes,omitempty"`
}
type deliveryEvidence struct {
	Version     int                   `json:"version"`
	AgentID     uint                  `json:"agent_id"`
	Sender      string                `json:"sender"`
	ReplyDigest string                `json:"reply_digest"`
	Refs        []deliveryEvidenceRef `json:"refs"`
}

func evidenceDigest(value any) string {
	data, _ := json.Marshal(value)
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}
func knowledgeDeliveryDigest(k models.Knowledge) string {
	return evidenceDigest([]any{k.ID, k.Question, k.Answer, k.Scope, k.SourceURL, k.SubjectURL, k.SupersedesID, k.ImagePath, k.UpdatedAt.UTC()})
}
func productDeliveryDigest(p models.Product) string {
	return evidenceDigest([]any{p.ID, p.Name, p.ProductType, p.Price, p.Description, p.DetailsJSON, p.Knowledge, p.AISalesGuidance, p.ButtonsJSON, p.CheckoutStepsJSON, p.CheckoutHandoff, p.ImagePath, p.ImageMime, p.UpdatedAt.UTC()})
}
func orderDeliveryDigest(o models.ProductOrder) string {
	return evidenceDigest([]any{o.ID, o.Sender, o.OrderCode, o.Status, o.UpdatedAt.UTC()})
}

// Only the trusted send path creates this envelope. Hashes avoid duplicating
// source text in every bubble while binding retries to their original evidence.
func (r ChatResult) DeliveryEvidenceJSON(agentID uint, sender, part string) string {
	envelope := deliveryEvidence{Version: 1, AgentID: agentID, Sender: sender, ReplyDigest: evidenceDigest(part), Refs: []deliveryEvidenceRef{}}
	for _, k := range r.knowledgeSnapshot {
		envelope.Refs = append(envelope.Refs, deliveryEvidenceRef{Kind: "knowledge", ID: k.ID, Digest: knowledgeDeliveryDigest(k), AnswerBytes: len(k.Answer)})
	}
	for _, p := range r.productSnapshot {
		envelope.Refs = append(envelope.Refs, deliveryEvidenceRef{Kind: "product", ID: p.ID, Digest: productDeliveryDigest(p)})
	}
	for _, o := range r.orderSnapshot {
		envelope.Refs = append(envelope.Refs, deliveryEvidenceRef{Kind: "order", ID: o.ID, Digest: orderDeliveryDigest(o)})
	}
	for _, m := range r.customerMediaSnapshot {
		envelope.Refs = append(envelope.Refs, deliveryEvidenceRef{Kind: "media", ID: m.ID, Digest: evidenceDigest(m)})
	}
	data, _ := json.Marshal(envelope)
	return string(data)
}

// Validate again after typing/uploading. A retry is delivery of the old answer,
// never permission to use obsolete prices, an unpublished FAQ or a revoked file.
func ValidateAnswerDelivery(ctx context.Context, agentID uint, sender, part, raw string) error {
	var envelope deliveryEvidence
	if len(raw) > 100000 || json.Unmarshal([]byte(raw), &envelope) != nil || envelope.Version != 1 || envelope.AgentID != agentID || envelope.Sender != sender || envelope.ReplyDigest != evidenceDigest(part) || envelope.Refs == nil || len(envelope.Refs) > 100 {
		return fmt.Errorf("bukti balasan tidak tersedia atau tidak sesuai")
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	for _, ref := range envelope.Refs {
		if database.DB == nil || ref.ID == 0 {
			return fmt.Errorf("sumber balasan tidak tersedia")
		}
		db := database.DB.WithContext(ctx)
		var digest string
		switch ref.Kind {
		case "knowledge":
			var k models.Knowledge
			if db.Omit("embedding").Where("id = ? AND agent_id = ? AND active = ? AND review_status = ?", ref.ID, agentID, true, "published").First(&k).Error != nil {
				return fmt.Errorf("sumber pengetahuan tidak tersedia")
			}
			now := time.Now()
			if (k.EffectiveFrom != nil && k.EffectiveFrom.After(now)) || (k.EffectiveUntil != nil && !k.EffectiveUntil.After(now)) || ref.AnswerBytes < 0 || ref.AnswerBytes > len(k.Answer) {
				return fmt.Errorf("sumber pengetahuan berubah")
			}
			resolved := []models.Knowledge{k}
			if ResolveKnowledgeSubjects(db, agentID, resolved) != nil {
				return fmt.Errorf("subjek sumber tidak tersedia")
			}
			k = resolved[0]
			k.Answer = k.Answer[:ref.AnswerBytes]
			digest = knowledgeDeliveryDigest(k)
		case "product":
			var p models.Product
			if db.Where("id = ? AND agent_id = ?", ref.ID, agentID).First(&p).Error != nil {
				return fmt.Errorf("produk tidak tersedia")
			}
			digest = productDeliveryDigest(p)
		case "order":
			var o models.ProductOrder
			if db.Where("id = ? AND agent_id = ? AND sender = ?", ref.ID, agentID, sender).First(&o).Error != nil {
				return fmt.Errorf("pesanan tidak tersedia")
			}
			digest = orderDeliveryDigest(o)
		case "media":
			var m models.ChatHistory
			if customerMediaQuery(ctx, db, agentID, sender).Where("id = ?", ref.ID).First(&m).Error != nil {
				return fmt.Errorf("lampiran pelanggan tidak tersedia")
			}
			digest = evidenceDigest(customerMediaSnapshot{ID: m.ID, AgentID: agentID, Sender: sender, Text: m.MediaText, Status: m.MediaReadStatus, Note: m.MediaReadNote})
		default:
			return fmt.Errorf("jenis sumber tidak dikenal")
		}
		if digest != ref.Digest {
			return fmt.Errorf("sumber balasan berubah")
		}
	}
	return ctx.Err()
}
