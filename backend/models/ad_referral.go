// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package models

// AdReferral follows the Inbox account and the original message. A separate
// sparse table keeps thumbnails out of ordinary chat reads, AI and webhooks.
type AdReferral struct {
	ChatID        uint   `gorm:"primaryKey;autoIncrement:false" json:"-"`
	AgentID       uint   `gorm:"not null;index:idx_referral_sender,priority:1;index:idx_referral_source,priority:1" json:"-"`
	Sender        string `gorm:"size:32;not null;index:idx_referral_sender,priority:2" json:"-"`
	SourceApp     string `gorm:"size:16;not null;index:idx_referral_source,priority:2" json:"source_app"`
	SourceID      string `gorm:"size:96;not null;index:idx_referral_source,priority:3" json:"source_id,omitempty"`
	AdTitle       string `gorm:"size:200" json:"ad_title,omitempty"`
	Thumbnail     string `gorm:"type:text" json:"thumbnail,omitempty"`
	PriorCustomer bool   `gorm:"not null;default:false" json:"prior_customer"`
}
