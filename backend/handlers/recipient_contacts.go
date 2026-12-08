// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"context"
	"sort"
	"strings"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/phone"
	"wa-assistant/backend/services"
)

var recipientContactNames = func(ctx context.Context, agentID uint) (map[string]string, error) {
	return services.WA(agentID).CachedContactNames(ctx)
}

// Every WhatsApp recipient source uses the selected account's saved address
// book. An unknown name stays empty; profile and CRM names are never substituted.
func respondWhatsAppRecipients(c *gin.Context, agentID uint, numbers []string) {
	names, err := recipientContactNames(c.Request.Context(), agentID)
	if err != nil {
		c.JSON(502, gin.H{"error": "Nama kontak WhatsApp belum bisa dimuat. Coba kembali."})
		return
	}
	var optOuts []string
	if err := database.DB.Model(&models.OptOut{}).Where("agent_id = ?", agentID).Pluck("sender", &optOuts).Error; err != nil {
		c.JSON(500, gin.H{"error": "Status penerima belum bisa diperiksa"})
		return
	}
	excluded := make(map[string]bool, len(optOuts))
	for _, number := range optOuts {
		excluded[services.NormalizePhone(number)] = true
	}
	seen := make(map[string]bool, len(numbers))
	contacts := make([]services.WAContact, 0, len(numbers))
	for _, raw := range numbers {
		// Group and LID identifiers are not phone numbers. Never strip @lid
		// and accidentally send a broadcast to its numeric ID.
		if strings.Contains(raw, "@") {
			continue
		}
		number := services.NormalizePhone(raw)
		valid, _ := phone.Validate(number)
		if !valid || excluded[number] || seen[number] {
			continue
		}
		seen[number] = true
		contacts = append(contacts, services.WAContact{Number: number, Name: strings.TrimSpace(names[number])})
	}
	sort.Slice(contacts, func(i, j int) bool { return contacts[i].Number < contacts[j].Number })
	c.JSON(200, gin.H{"data": contacts})
}
