// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package models

import "time"

// GatewayDelivery is the durable identity of one send. Never persist the
// caller's key, message body, OTP, attachment or URL in the delivery ledger.
type GatewayDelivery struct {
	ID          uint      `gorm:"primaryKey"`
	AgentID     uint      `gorm:"not null;uniqueIndex:ux_delivery_key,priority:1;uniqueIndex:ux_delivery_message,priority:1;index:idx_delivery_state,priority:1"`
	Account     string    `gorm:"size:32" json:"-"`
	KeyHash     *string   `gorm:"size:64;uniqueIndex:ux_delivery_key,priority:2"`
	Purpose     string    `gorm:"size:24"`
	Automatic   bool      `gorm:"not null;default:false"`
	PayloadHash string    `gorm:"size:64"`
	MessageID   string    `gorm:"size:64;not null;uniqueIndex:ux_delivery_message,priority:2"`
	Status      string    `gorm:"size:24;not null;index:idx_delivery_state,priority:2"`
	CreatedAt   time.Time `gorm:"index"`
	UpdatedAt   time.Time
}

// WADeviceHealth is a per-number snapshot, independent of the WhatsApp session
// store. A transport disconnect and a WhatsApp reach-out restriction can coexist.
type WADeviceHealth struct {
	AgentID            uint       `gorm:"primaryKey;autoIncrement:false" json:"-"`
	Account            string     `gorm:"size:32" json:"-"`
	LastConnectedAt    *time.Time `json:"last_connected_at"`
	LastDisconnectedAt *time.Time `json:"last_disconnected_at"`
	LastReason         string     `gorm:"size:40" json:"last_reason"`
	ReconnectDay       string     `gorm:"size:10" json:"reconnect_day"`
	Reconnects         int        `json:"reconnects_today"`
	ReachoutLimited    bool       `json:"reachout_limited"`
	ReachoutUntil      *time.Time `json:"reachout_until"`
	TemporaryBan       bool       `json:"temporary_ban"`
	BanUntil           *time.Time `json:"ban_until"`
	UpdatedAt          time.Time  `json:"-"`
}
