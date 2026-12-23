// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package models

import "time"

// InboxArchiveBatch contains a lossless snapshot of a small batch of SQL rows.
// Only the paired account in this agent can put them back into the live Inbox.
type InboxArchiveBatch struct {
	ID        uint   `gorm:"primaryKey"`
	AgentID   uint   `gorm:"not null;index:idx_inbox_archive,priority:1"`
	Account   string `gorm:"size:32;not null;index:idx_inbox_archive,priority:2" json:"-"`
	Source    string `gorm:"size:64;not null;index:idx_inbox_archive,priority:3"`
	Rows      int
	Payload   []byte `gorm:"type:longblob;not null" json:"-"`
	CreatedAt time.Time
}

// WebhookDelivery exposes only safe operational metadata. Payload is encrypted
// while a retry is possible. Neither the URL nor the signing secret is stored.
type WebhookDelivery struct {
	ID            uint       `gorm:"primaryKey" json:"-"`
	DeliveryID    string     `gorm:"size:36;uniqueIndex;not null" json:"id"`
	AgentID       uint       `gorm:"not null;index:idx_hook_agent,priority:1" json:"-"`
	Account       string     `gorm:"size:32" json:"-"`
	Event         string     `gorm:"size:48;not null" json:"event"`
	TargetHash    string     `gorm:"size:64;not null" json:"-"`
	Payload       string     `gorm:"type:longtext" json:"-"`
	Status        string     `gorm:"size:16;not null;index:idx_hook_due,priority:1;index:idx_hook_agent,priority:2" json:"status"`
	Attempts      int        `gorm:"not null;default:0" json:"attempts"`
	HTTPStatus    int        `json:"http_status,omitempty"`
	LastError     string     `gorm:"size:190" json:"last_error,omitempty"`
	NextAttemptAt *time.Time `gorm:"index:idx_hook_due,priority:2" json:"next_attempt_at,omitempty"`
	ExpiresAt     time.Time  `gorm:"index" json:"expires_at"`
	CreatedAt     time.Time  `gorm:"index" json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
}

// OutboundJob is the short-lived, encrypted content for an opted-in queued
// message. The permanent identifier/status and idempotency live in GatewayDelivery.
type OutboundJob struct {
	DeliveryID    uint      `gorm:"primaryKey;autoIncrement:false"`
	AgentID       uint      `gorm:"not null;index"`
	Account       string    `gorm:"size:32;not null" json:"-"`
	Payload       string    `gorm:"type:longtext;not null" json:"-"`
	NextAttemptAt time.Time `gorm:"index;not null"`
	ExpiresAt     time.Time `gorm:"index;not null"`
	Attempts      int
}
