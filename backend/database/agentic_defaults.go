// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package database

import (
	"gorm.io/gorm"
	"wa-assistant/backend/models"
)

// Upgrades existing installations without enabling outbound replies or changing
// any persona. The legacy flag remains in the schema for older clients.
func enableAutomaticAgentic(db *gorm.DB) error {
	return db.Model(&models.Agent{}).Where("agentic_enabled = ?", false).UpdateColumn("agentic_enabled", true).Error
}
