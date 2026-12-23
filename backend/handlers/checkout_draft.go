// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

const (
	checkoutReviewKey = "_checkout_review"
	checkoutSchemaKey = "_checkout_schema"
	checkoutAIKey     = "_checkout_ai"
)

var errStaleDraft = errors.New("draf sudah berubah")

// A compact version token binds a UI action to the exact data it represents.
// Customer identity and access are checked independently against the database.
func draftFingerprint(values ...any) string {
	raw, _ := json.Marshal(values)
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:16])
}

func checkoutSchema(product models.Product) string {
	return draftFingerprint(product.ID, normalizeProductType(product.ProductType), parseCheckoutSteps(product))
}

func checkoutReview(product models.Product, dataJSON string) string {
	var data map[string]string
	_ = json.Unmarshal([]byte(dataJSON), &data)
	return draftFingerprint(checkoutSchema(product), checkoutSummary(product, parseCheckoutSteps(product), dataJSON), data["_edit_order_id"])
}

func checkoutData(session models.ProductCheckoutSession) map[string]string {
	var data map[string]string
	if json.Unmarshal([]byte(session.DataJSON), &data) != nil || data == nil {
		return map[string]string{}
	}
	return data
}

func prepareCheckoutDraft(session *models.ProductCheckoutSession, product models.Product) {
	data := checkoutData(*session)
	data[checkoutSchemaKey] = checkoutSchema(product)
	delete(data, checkoutReviewKey)
	if session.Status == "confirming" {
		data[checkoutReviewKey] = checkoutReview(product, session.DataJSON)
	}
	encoded, _ := json.Marshal(data)
	session.DataJSON = string(encoded)
	session.ExpiresAt = time.Now().Add(checkoutSessionTTL)
}

func checkoutAction(session models.ProductCheckoutSession, action string) string {
	id := fmt.Sprintf("checkout:%d:%s", session.ID, action)
	if review := checkoutData(session)[checkoutReviewKey]; review != "" {
		id += ":" + review
	}
	return id
}

func checkoutOption(session models.ProductCheckoutSession, step checkoutStepConfig, index, option int) string {
	return fmt.Sprintf("checkout:%d:option:%d:%d:%s", session.ID, index, option, draftFingerprint(step, session.DataJSON))
}

func staleCheckout() productInteractionResult {
	return productInteractionResult{handled: true, reply: "Pilihan itu berasal dari sesi pesanan sebelumnya. Silakan lanjutkan dari pesan terbaru."}
}

// MySQL's default collation ignores case and accents. Draft values must
// match exactly, including a case-only correction to a name or email.
func matchingDraftData(query *gorm.DB, original string) *gorm.DB {
	if query.Dialector.Name() == "mysql" {
		return query.Where("BINARY data_json = ?", original)
	}
	return query.Where("data_json = ?", original)
}

func cancelAIProductDrafts(tx *gorm.DB, agentID uint) error {
	// This marker is always written by json.Marshal. Only checkout initiated by
	// the AI is disabled. Manual product cards remain usable with AI switched off.
	return tx.Model(&models.ProductCheckoutSession{}).Where("agent_id = ? AND status IN ? AND INSTR(data_json, ?) > 0", agentID, []string{"collecting", "confirming"}, `"`+checkoutAIKey+`":"true"`).Updates(map[string]any{"status": "cancelled", "data_json": "{}"}).Error
}

func closeCheckoutDraft(s models.ProductCheckoutSession, status string) bool {
	if s.Status != "collecting" && s.Status != "confirming" {
		return false
	}
	updates := map[string]any{"status": status}
	if status == "cancelled" {
		updates["data_json"] = "{}"
	}
	q := database.DB.Model(&models.ProductCheckoutSession{}).Where("id = ? AND agent_id = ? AND sender = ? AND product_id = ? AND status = ? AND step_index = ?", s.ID, s.AgentID, s.Sender, s.ProductID, s.Status, s.StepIndex)
	changed := matchingDraftData(q, s.DataJSON).Updates(updates)
	return changed.Error == nil && changed.RowsAffected == 1
}

// In a broadcast pool, a manual card may be delivered by another number in the
// same tenant. Agent-selected products must belong to the conversational agent.
func openCheckoutDraft(product *models.Product, session *models.ProductCheckoutSession, fromAI bool) error {
	return database.DB.Transaction(func(tx *gorm.DB) error {
		var agent models.Agent
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Select("id", "tenant_id", "ai_enabled").
			Where("id = ? AND tenant_id = ?", session.AgentID, session.TenantID).First(&agent).Error; err != nil {
			return err
		}
		if fromAI && (!agent.AIEnabled || product.AgentID != agent.ID) {
			return errStaleDraft
		}
		var current models.Product
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND tenant_id = ?", session.ProductID, session.TenantID).First(&current).Error; err != nil {
			return err
		}
		if !productHasCheckout(current) || checkoutSchema(current) != checkoutSchema(*product) || current.Name != product.Name || current.AgentID != product.AgentID {
			return errStaleDraft
		}
		*product = current
		if fromAI {
			data := checkoutData(*session)
			data[checkoutAIKey] = "true"
			encoded, _ := json.Marshal(data)
			session.DataJSON = string(encoded)
		}
		prepareCheckoutDraft(session, current)
		// Only the short-lived draft is replaced. Confirmed orders live separately.
		if err := tx.Where("agent_id = ? AND sender = ?", session.AgentID, session.Sender).Delete(&models.ProductCheckoutSession{}).Error; err != nil {
			return err
		}
		return tx.Create(session).Error
	})
}

func checkoutProductForUpdate(tx *gorm.DB, session models.ProductCheckoutSession) (models.Product, error) {
	var product models.Product
	data := checkoutData(session)
	if data[checkoutAIKey] == "true" {
		var agent models.Agent
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Select("id").
			Where("id = ? AND tenant_id = ? AND ai_enabled = ?", session.AgentID, session.TenantID, true).First(&agent).Error; err != nil {
			return product, err
		}
	}
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND tenant_id = ?", session.ProductID, session.TenantID).First(&product).Error; err != nil {
		return product, err
	}
	if !productHasCheckout(product) || data[checkoutAIKey] == "true" && product.AgentID != session.AgentID || data[checkoutSchemaKey] != "" && data[checkoutSchemaKey] != checkoutSchema(product) {
		return product, errStaleDraft
	}
	return product, nil
}

func checkoutUpdate(session models.ProductCheckoutSession) map[string]any {
	return map[string]any{"data_json": session.DataJSON, "step_index": session.StepIndex, "status": session.Status, "expires_at": session.ExpiresAt}
}

// The model can return after cancellation, an edit or another answer. Compare
// the original state and bind the next summary in the same transaction.
func saveCheckoutDraft(previous models.ProductCheckoutSession, next *models.ProductCheckoutSession, product models.Product) bool {
	if previous.Status != "collecting" && previous.Status != "confirming" {
		return false
	}
	return database.DB.Transaction(func(tx *gorm.DB) error {
		current, err := checkoutProductForUpdate(tx, previous)
		if err != nil {
			return err
		}
		if checkoutSchema(current) != checkoutSchema(product) || current.Name != product.Name || current.Price != product.Price {
			return errStaleDraft
		}
		prepareCheckoutDraft(next, current)
		q := tx.Model(&models.ProductCheckoutSession{}).Where("id = ? AND agent_id = ? AND sender = ? AND product_id = ? AND status = ? AND step_index = ? AND expires_at > ?", previous.ID, previous.AgentID, previous.Sender, previous.ProductID, previous.Status, previous.StepIndex, time.Now())
		changed := matchingDraftData(q, previous.DataJSON).Updates(checkoutUpdate(*next))
		if changed.Error != nil {
			return changed.Error
		}
		if changed.RowsAffected != 1 {
			return errStaleDraft
		}
		return nil
	}) == nil
}
