package models

import "time"

type GroupPreset struct {
	ID        uint      `gorm:"primaryKey" json:"id"`
	AgentID   uint      `gorm:"not null;uniqueIndex:idx_group_preset_name" json:"-"`
	Name      string    `gorm:"size:100;not null;uniqueIndex:idx_group_preset_name" json:"name"`
	Groups    []string  `gorm:"serializer:json;type:text;not null" json:"groups"`
	UpdatedAt time.Time `json:"updated_at"`
}
