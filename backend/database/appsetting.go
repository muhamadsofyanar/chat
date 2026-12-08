// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package database

import "wa-assistant/backend/models"

// GetAppSetting membaca setting platform; mengembalikan def bila kosong/tak ada.
func GetAppSetting(key, def string) string {
	var s models.AppSetting
	if DB.First(&s, "`key` = ?", key).Error != nil || s.Value == "" {
		return def
	}
	return s.Value
}

// SetAppSetting menyimpan (upsert) setting platform.
func SetAppSetting(key, value string) {
	DB.Save(&models.AppSetting{Key: key, Value: value})
}
