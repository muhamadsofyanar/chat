// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package models

import "time"

// A job belongs to the Inbox that created it. Never re-arm a claimed job on restart.
type InboxJob struct {
	MediaType    string     `gorm:"size:16" json:"media_type,omitempty"`
	MediaPath    string     `gorm:"type:text" json:"-"`
	MediaHash    string     `gorm:"size:64" json:"-"`
	FileName     string     `gorm:"size:255" json:"file_name,omitempty"`
	Mimetype     string     `gorm:"size:128" json:"-"`
	LocationJSON string     `gorm:"type:text" json:"-"`
	ID           uint       `gorm:"primaryKey" json:"id"`
	AgentID      uint       `gorm:"index:idx_inbox_jobs_chat,priority:1;not null" json:"-"`
	Account      string     `gorm:"size:32;not null" json:"-"`
	Sender       string     `gorm:"size:32;index:idx_inbox_jobs_chat,priority:2;not null" json:"sender"`
	OwnerID      uint       `json:"-"`
	Token        string     `gorm:"uniqueIndex;size:64;not null" json:"-"`
	Kind         string     `gorm:"size:16" json:"kind"`
	ContextToken string     `gorm:"size:64" json:"-"`
	Body         string     `gorm:"type:text" json:"body"`
	DueAt        time.Time  `gorm:"index:idx_inbox_jobs_due,priority:2" json:"due_at"`
	Recurrence   string     `gorm:"size:12;not null;default:''" json:"recurrence,omitempty"`
	TimeZone     string     `gorm:"size:64" json:"timezone,omitempty"`
	RepeatUntil  string     `gorm:"size:10" json:"repeat_until,omitempty"`
	FirstDueAt   *time.Time `json:"first_due_at,omitempty"`
	SentCount    uint       `gorm:"not null;default:0" json:"sent_count,omitempty"`
	LastSentAt   *time.Time `json:"last_sent_at,omitempty"`
	Status       string     `gorm:"size:16;index:idx_inbox_jobs_due,priority:1" json:"status"`
	Reason       string     `gorm:"size:200" json:"reason,omitempty"`
	WAMsgID      string     `gorm:"size:128" json:"-"`
	CallAt       *time.Time `json:"-"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
}

type InboxCallRule struct {
	AIMissed      bool      `gorm:"default:false;not null" json:"ai_missed"`
	ID            uint      `gorm:"primaryKey" json:"-"`
	AgentID       uint      `gorm:"uniqueIndex;not null" json:"-"`
	Account       string    `gorm:"size:32" json:"-"`
	Reject        bool      `json:"reject"`
	ReplyRejected bool      `json:"reply_rejected"`
	ReplyMissed   bool      `json:"reply_missed"`
	RejectedText  string    `gorm:"type:text" json:"rejected_text"`
	MissedText    string    `gorm:"type:text" json:"missed_text"`
	UpdatedAt     time.Time `json:"-"`
}
