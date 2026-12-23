// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Re-read and lock the persisted draft: an old button, incomplete form, or
// repeated delivery must not create a premature or duplicate order.
func confirmProductOrder(session models.ProductCheckoutSession, product models.Product, _ []checkoutStepConfig) productInteractionResult {
	return reviewProductDraft(session, product, true)
}

func orderVersion(order models.ProductOrder) string {
	return draftFingerprint(order.ID, order.OrderCode, order.Status, order.DataJSON, order.Summary)
}

func reviewProductDraft(session models.ProductCheckoutSession, product models.Product, approve bool) productInteractionResult {
	result := productInteractionResult{handled: true}
	confirmed := false
	newOrder := false
	natural := conversationalAIFormEnabled(session.AgentID)
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		current, err := checkoutProductForUpdate(tx, session)
		if err != nil {
			return err
		}
		product = current
		var fresh models.ProductCheckoutSession
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND agent_id = ? AND sender = ? AND product_id = ?", session.ID, session.AgentID, session.Sender, product.ID).First(&fresh).Error; err != nil {
			return err
		}
		if fresh.Status == "completed" {
			result.reply = "Pesanan ini sudah dikonfirmasi sebelumnya. Tidak ada pesanan baru yang dibuat."
			return nil
		}
		if session.Status != fresh.Status || session.StepIndex != fresh.StepIndex || session.DataJSON != fresh.DataJSON || session.TenantID != fresh.TenantID {
			return errStaleDraft
		}
		if time.Now().After(fresh.ExpiresAt) || (fresh.Status != "collecting" && fresh.Status != "confirming") {
			return fmt.Errorf("sesi pesanan tidak aktif")
		}
		steps := parseCheckoutSteps(product)
		data := map[string]string{}
		if err := json.Unmarshal([]byte(fresh.DataJSON), &data); err != nil || data == nil {
			return errStaleDraft
		}
		if version := data[checkoutSchemaKey]; version != "" && version != checkoutSchema(product) {
			return errStaleDraft
		}
		for i, step := range steps {
			if _, valid := checkoutAnswerValue(step, data[step.Key]); !valid || step.Required && data["_incomplete_"+step.Key] == "true" {
				fresh.StepIndex, fresh.Status = i, "collecting"
				prepareCheckoutDraft(&fresh, product)
				result = checkoutQuestion(fresh, product, step, i)
				if natural {
					result = productConversationResult(fresh, product, false)
				}
				return tx.Model(&fresh).Updates(checkoutUpdate(fresh)).Error
			}
		}
		// Confirm only the summary seen in this exact draft. Old sessions with
		// no version get one review before they can create a real order.
		review := checkoutReview(product, fresh.DataJSON)
		if !approve || fresh.Status != "confirming" || data[checkoutReviewKey] != review {
			fresh.Status = "confirming"
			fresh.StepIndex = len(steps)
			prepareCheckoutDraft(&fresh, product)
			result = checkoutConfirmation(fresh, product, steps, natural)
			if data[checkoutReviewKey] != "" && data[checkoutReviewKey] != review {
				result.reply = "Rincian pesanan berubah. Mohon periksa kembali.\n\n" + result.reply
			}
			return tx.Model(&fresh).Updates(checkoutUpdate(fresh)).Error
		}
		editID, parseErr := strconv.ParseUint(data["_edit_order_id"], 10, 64)
		if data["_edit_order_id"] != "" && (parseErr != nil || editID == 0) {
			return errStaleDraft
		}
		priorOrder := data["_edit_order_version"]
		delete(data, "_edit_order_id")
		delete(data, "_edit_order_version")
		delete(data, checkoutReviewKey)
		delete(data, checkoutSchemaKey)
		delete(data, checkoutAIKey)
		delete(data, confirmedOrderKey)
		delete(data, conversationEditKey)
		raw, _ := json.Marshal(data)
		summary := checkoutSummary(product, steps, string(raw))
		if editID > 0 {
			var order models.ProductOrder
			if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND tenant_id = ? AND agent_id = ? AND sender = ? AND product_id = ? AND status = ?", editID, fresh.TenantID, fresh.AgentID, fresh.Sender, product.ID, "confirmed").First(&order).Error; err != nil {
				return err
			}
			if priorOrder == "" || orderVersion(order) != priorOrder {
				return errStaleDraft
			}
			if err := tx.Model(&order).Updates(map[string]any{"data_json": string(raw), "summary": summary, "status": "confirmed"}).Error; err != nil {
				return err
			}
			result.reply = "Pesanan *" + order.OrderCode + "* sudah diperbarui sesuai informasi terbaru."
			data[confirmedOrderKey] = strconv.FormatUint(uint64(order.ID), 10)
		} else {
			suffix := make([]byte, 6)
			if _, err := rand.Read(suffix); err != nil {
				return err
			}
			code := "ORD-" + time.Now().Format("060102") + "-" + strings.ToUpper(hex.EncodeToString(suffix))
			order := models.ProductOrder{TenantID: fresh.TenantID, AgentID: fresh.AgentID, ProductID: product.ID, Sender: fresh.Sender, OrderCode: code, Status: "confirmed", DataJSON: string(raw), Summary: summary}
			if err := tx.Create(&order).Error; err != nil {
				return err
			}
			newOrder = true
			message := strings.TrimSpace(product.CheckoutSuccessMessage)
			if message == "" {
				message = "Pesanan *{order_code}* berhasil dicatat. Terima kasih."
			} else if !strings.Contains(message, "{order_code}") {
				message += "\n\nKode pesanan *{order_code}*"
			}
			result.reply = strings.NewReplacer("{order_code}", code, "{product}", product.Name).Replace(message)
			data[confirmedOrderKey] = strconv.FormatUint(uint64(order.ID), 10)
		}
		data[checkoutReviewKey] = review
		raw, _ = json.Marshal(data)
		if err := tx.Model(&fresh).Updates(map[string]any{"status": "completed", "data_json": string(raw)}).Error; err != nil {
			return err
		}
		confirmed = true
		result.handoff = product.CheckoutHandoff || data["_vision_needs_human"] == "true"
		return nil
	})
	if err == errStaleDraft || err == gorm.ErrRecordNotFound {
		return staleCheckout()
	}
	if err != nil {
		return productInteractionResult{handled: true, reply: "Pesanan belum berhasil disimpan. Silakan periksa datanya lalu konfirmasikan kembali."}
	}
	if confirmed {
		markProductLead(session.AgentID, session.Sender, "customer")
		if newOrder {
			stopActiveFollowUps(session.AgentID, session.Sender, "pesanan dikonfirmasi")
		}
	}
	return result
}
