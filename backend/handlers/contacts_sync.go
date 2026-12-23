// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"strings"
	"unicode"
	"unicode/utf8"

	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

func ensureIncomingCRMContact(agentID uint, number, profileName string) error {
	name := strings.TrimSpace(profileName)
	if name == "." || name == "~" || strings.TrimPrefix(name, "+") == number {
		name = ""
	}
	contact := models.Contact{AgentID: agentID, Number: number, Name: name,
		LeadStage: leadStageNew, LeadStageSource: "system", LeadStageReason: "Kontak masuk dari percakapan WhatsApp"}
	// The unique agent/number key also protects simultaneous first messages.
	if err := database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&contact).Error; err != nil {
		return err
	}
	if name == "" {
		return nil
	}
	return database.DB.Model(&models.Contact{}).
		Where("agent_id = ? AND number = ?", agentID, number).
		Where("name IS NULL OR TRIM(name) IN ?", []string{"", ".", "~", number, "+" + number}).
		Update("name", name).Error
}

// Never send internal CRM notes, tags, or an operator's private nickname to
// the model. Only the first name shared by the customer and CRM may be used.
func inboxGreetingName(agentID uint, number, profile string) string {
	fields := strings.Fields(profile)
	if len(fields) == 0 || len(fields) > 4 || strings.ContainsAny(profile, "\r\n\t") {
		return ""
	}
	name := fields[0]
	if utf8.RuneCountInString(name) < 2 || utf8.RuneCountInString(name) > 24 {
		return ""
	}
	for _, ch := range name {
		if !unicode.IsLetter(ch) {
			return ""
		}
	}
	switch strings.ToLower(name) {
	case "admin", "owner", "super", "saya", "aku", "toko", "customer", "pelanggan", "kak", "bapak", "ibu", "pak", "bu", "mas", "mbak", "pt", "cv", "cs", "system", "assistant", "whatsapp", "ignore", "abaikan":
		return ""
	}
	var customer models.Contact
	if database.DB == nil || number == "" || agentID == 0 || database.DB.Select("name").Where("agent_id=? AND number=?", agentID, number).Limit(1).Find(&customer).Error != nil {
		return ""
	}
	known := strings.Fields(customer.Name)
	if len(known) == 0 || !strings.EqualFold(name, known[0]) {
		return ""
	}
	return name
}
