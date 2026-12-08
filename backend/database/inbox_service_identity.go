// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package database

import (
	"errors"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/models"
)

// Older phone normalization changed WhatsApp's PSA user "0" to "62".
// Neither is a valid customer phone number. Repair only this exact legacy alias;
// keep message IDs/content/timestamps and merge an already restored read state.
func repairLegacyWhatsAppServiceIdentity() error {
	return DB.Transaction(func(tx *gorm.DB) error {
		var oldStates []models.InboxReadState
		if err := tx.Where("sender = ?", "62").Find(&oldStates).Error; err != nil {
			return err
		}
		for _, old := range oldStates {
			var current models.InboxReadState
			err := tx.Where("agent_id = ? AND sender = ?", old.AgentID, "0").First(&current).Error
			if errors.Is(err, gorm.ErrRecordNotFound) {
				if err := tx.Model(&old).Updates(map[string]any{"sender": "0", "chat_name": "WhatsApp Business"}).Error; err != nil {
					return err
				}
				continue
			}
			if err != nil {
				return err
			}
			updates := map[string]any{
				"last_msg_at":  newerTimePointer(current.LastMsgAt, old.LastMsgAt),
				"last_read_at": newerTimePointer(current.LastReadAt, old.LastReadAt),
				"chat_name":    "WhatsApp Business",
			}
			if old.WhatsAppSynced && (!current.WhatsAppSynced || (old.WhatsAppStateAt != nil && (current.WhatsAppStateAt == nil || old.WhatsAppStateAt.After(*current.WhatsAppStateAt)))) {
				updates["whats_app_synced"], updates["whats_app_state_at"], updates["whats_app_unread_count"] = true, old.WhatsAppStateAt, old.WhatsAppUnreadCount
			}
			if old.PinChangedAt != nil && (current.PinChangedAt == nil || old.PinChangedAt.After(*current.PinChangedAt)) {
				updates["pinned"], updates["pin_changed_at"] = old.Pinned, old.PinChangedAt
			}
			if err := tx.Model(&current).Updates(updates).Error; err != nil {
				return err
			}
			if err := tx.Delete(&old).Error; err != nil {
				return err
			}
		}
		if err := tx.Model(&models.ChatHistory{}).Where("sender = ?", "62").Update("sender", "0").Error; err != nil {
			return err
		}
		var labels []models.ChatLabel
		if err := tx.Where("sender = ?", "62").Find(&labels).Error; err != nil {
			return err
		}
		for _, label := range labels {
			oldID := label.ID
			label.ID, label.Sender = 0, "0"
			if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&label).Error; err != nil {
				return err
			}
			if err := tx.Delete(&models.ChatLabel{}, oldID).Error; err != nil {
				return err
			}
		}
		return nil
	})
}
