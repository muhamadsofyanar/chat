// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package models

// AppSetting = setting platform global (key-value), diatur super-admin.
// Mis. key "ai_preset" -> model AI aktif untuk seluruh tenant.
type AppSetting struct {
	Key   string `gorm:"primaryKey;size:64" json:"key"`
	Value string `gorm:"type:text" json:"value"`
}
