// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"strings"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
)

type broadcastGuardRecipient = services.MessageRecipient

// BroadcastConsentSummary mengembalikan ringkasan catatan lokal untuk tampilan Kontak.
// Angka ini berasal dari aktivitas ChatLoop, bukan quality rating atau verifikasi WhatsApp.
func BroadcastConsentSummary(c *gin.Context) {
	agentID, ok := resolveAgent(c)
	if !ok {
		return
	}

	var activeConsent, marketingConsent, optedOut, interacted int64
	database.DB.Model(&models.ContactConsent{}).
		Where("agent_id = ? AND revoked_at IS NULL", agentID).
		Distinct("number").Count(&activeConsent)
	database.DB.Model(&models.ContactConsent{}).
		Where("agent_id = ? AND category = ? AND revoked_at IS NULL", agentID, "marketing").
		Distinct("number").Count(&marketingConsent)
	database.DB.Model(&models.OptOut{}).
		Where("agent_id = ?", agentID).
		Count(&optedOut)
	database.DB.Model(&models.ChatHistory{}).
		Where("agent_id = ? AND message <> ''", agentID).
		Distinct("sender").Count(&interacted)

	c.JSON(200, gin.H{"data": gin.H{
		"active_consent":    activeConsent,
		"marketing_consent": marketingConsent,
		"interacted":        interacted,
		"opted_out":         optedOut,
	}})
}

// normalizeGuardRecipients merapikan daftar penerima: normalisasi nomor + buang duplikat/kosong.
func normalizeGuardRecipients(in []broadcastGuardRecipient) []broadcastGuardRecipient {
	seen := map[string]bool{}
	out := make([]broadcastGuardRecipient, 0, len(in))
	for _, r := range in {
		number := services.NormalizePhone(r.Number)
		if valid, _ := services.ValidatePhoneForWA(number); !valid || seen[number] {
			continue
		}
		seen[number] = true
		out = append(out, broadcastGuardRecipient{Number: number, Name: strings.TrimSpace(r.Name), Variables: r.Variables})
	}
	return out
}
