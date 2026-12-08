// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package models

import "time"

// The oldest canonical message in ChatHistory is the durable page cursor.
// This record preserves operator intent and retry state across process restarts.
type HistorySyncJob struct {
	AgentID        uint       `gorm:"primaryKey" json:"agent_id"`
	Sender         string     `gorm:"size:32;not null" json:"sender"`
	State          string     `gorm:"size:24;index;not null" json:"state"`
	PagesCompleted int        `gorm:"not null;default:0" json:"pages_completed"`
	Attempts       int        `gorm:"not null;default:0" json:"attempts"`
	LastError      string     `gorm:"type:text" json:"last_error"`
	StartedAt      time.Time  `json:"started_at"`
	FinishedAt     *time.Time `json:"finished_at,omitempty"`
	UpdatedAt      time.Time  `json:"updated_at"`
}
