// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package models

import "time"

// A receipt belongs to a login and one scheduled occurrence. Snoozing the alert
// never changes the customer's DueAt or completes the task.
type FollowUpReminderReceipt struct {
	ID           uint      `gorm:"primaryKey"`
	Key          string    `gorm:"size:64;not null;uniqueIndex"`
	TaskID       uint      `gorm:"not null;index"`
	AgentID      uint      `gorm:"not null;index"`
	UserID       uint      `gorm:"not null;index"`
	OccurrenceAt time.Time `gorm:"not null;index"`
	NotifiedAt   *time.Time
	SnoozedUntil *time.Time
	CreatedAt    time.Time
	UpdatedAt    time.Time
}

// Independent opt-in: installing reminders must not enable external delivery.
type FollowUpNotificationSetting struct {
	AgentID      uint      `gorm:"primaryKey" json:"-"`
	Enabled      bool      `gorm:"not null;default:false" json:"enabled"`
	Number       string    `gorm:"size:32" json:"number"`
	DashboardURL string    `gorm:"size:512" json:"dashboard_url"`
	EnabledAt    time.Time `json:"-"`
	UpdatedAt    time.Time `json:"-"`
}

// Persist the message ID before the side effect. Unknown outcomes are never
// retried blindly. No customer transcript or draft is copied into this table.
type FollowUpNotificationDelivery struct {
	ID           uint       `gorm:"primaryKey" json:"id"`
	Key          string     `gorm:"size:64;not null;uniqueIndex" json:"-"`
	TaskID       uint       `gorm:"not null;index" json:"task_id"`
	AgentID      uint       `gorm:"not null;index" json:"-"`
	OccurrenceAt time.Time  `gorm:"not null;index" json:"-"`
	Recipient    string     `gorm:"size:32" json:"-"`
	MessageID    string     `gorm:"size:64;index" json:"-"`
	Status       string     `gorm:"size:24" json:"status"`
	SentAt       *time.Time `json:"sent_at,omitempty"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"-"`
}
