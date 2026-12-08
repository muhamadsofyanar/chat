// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"
	"unicode"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

const confirmedOrderKey = "_confirmed_order_id"

// Whole-message grammar, deliberately narrow: a confirmation with a question,
// correction, negation, payment claim or new request must reach normal routing.
func isRepeatOrderConfirmation(text string) bool {
	if strings.ContainsAny(text, "?？") {
		return false
	}
	words := strings.FieldsFunc(strings.ToLower(strings.TrimSpace(text)), func(r rune) bool { return unicode.IsSpace(r) || strings.ContainsRune(".,!", r) })
	if len(words) == 0 || len(words) > 12 {
		return false
	}
	affirmative := false
	for _, word := range words {
		switch word {
		case "iya", "ya", "yap", "yup", "oke", "ok", "okay", "benar", "betul", "bener", "sesuai", "lanjut", "lanjutkan", "proses", "setuju":
			affirmative = true
		case "sudah", "udah", "datanya", "data", "semua", "semuanya", "itu", "ini", "pesanan", "pesanannya", "tolong", "silakan", "kak", "kakak", "mas", "mbak", "bro":
		default:
			return false
		}
	}
	return affirmative
}

func completedOrderAcknowledgement(agentID uint, sender, text, actionID string, now time.Time) productInteractionResult {
	if actionID == "" && !isRepeatOrderConfirmation(text) {
		return productInteractionResult{}
	}
	var session models.ProductCheckoutSession
	if database.DB.Where("agent_id = ? AND sender = ? AND status = ? AND updated_at >= ?", agentID, sender, "completed", now.Add(-15*time.Minute)).First(&session).Error != nil {
		return productInteractionResult{}
	}
	if actionID != "" && actionID != fmt.Sprintf("checkout:%d:confirm", session.ID) {
		return productInteractionResult{}
	}
	var data map[string]string
	if json.Unmarshal([]byte(session.DataJSON), &data) != nil {
		return productInteractionResult{}
	}
	orderID, _ := strconv.ParseUint(data[confirmedOrderKey], 10, 64)
	query := database.DB.Where("tenant_id = ? AND agent_id = ? AND sender = ? AND product_id = ? AND status = ?", session.TenantID, agentID, sender, session.ProductID, "confirmed")
	if orderID != 0 {
		query = query.Where("id = ?", orderID)
	} else {
		// Legacy sessions lack the relation. Accept only one matching recent
		// order; ambiguity falls through instead of acknowledging the wrong one.
		query = query.Where("updated_at >= ? AND updated_at <= ?", session.UpdatedAt.Add(-time.Second), session.UpdatedAt.Add(time.Second))
	}
	var orders []models.ProductOrder
	if query.Limit(2).Find(&orders).Error != nil || len(orders) != 1 || orders[0].OrderCode == "" {
		return productInteractionResult{}
	}
	if actionID == "" {
		var last models.ChatHistory
		if database.DB.Where("agent_id = ? AND sender = ? AND reply <> '' AND revoked = ? AND delivery_status IN ?", agentID, sender, false, []string{"", "sent", "delivered", "read", "read_inferred", "played"}).Order("created_at DESC, id DESC").First(&last).Error != nil || !strings.Contains(last.Reply, orders[0].OrderCode) {
			return productInteractionResult{} // An "oke" after a different topic is not a repeat checkout.
		}
	}
	return productInteractionResult{handled: true, reply: "Pesanan *" + orders[0].OrderCode + "* sudah tercatat, Kak. Konfirmasi ini tidak membuat pesanan baru."}
}
