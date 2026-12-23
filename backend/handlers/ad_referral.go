// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"strings"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

type adMessage struct {
	sender, waID string
	referral     *models.AdReferral
}

// Sync and live delivery can contain different subsets of the same ad.
// Only fill gaps. An inconsistent replay cannot replace an existing source.
func supplementAd(saved, incoming models.AdReferral) models.AdReferral {
	if saved.SourceID != "" && incoming.SourceID != "" && saved.SourceID != incoming.SourceID ||
		saved.SourceApp != "unknown" && incoming.SourceApp != "unknown" && saved.SourceApp != incoming.SourceApp {
		return saved
	}
	if saved.SourceApp == "unknown" {
		saved.SourceApp = incoming.SourceApp
	}
	if saved.SourceID == "" {
		saved.SourceID = incoming.SourceID
	}
	if saved.AdTitle == "" {
		saved.AdTitle = incoming.AdTitle
	}
	if saved.Thumbnail == "" {
		saved.Thumbnail = incoming.Thumbnail
	}
	return saved
}

// Load only the corresponding saved inbound messages. A history replay can
// supply a previously missing referral without creating a second lead, changing
// a CRM stage, or firing the normal incoming message pipeline.
func storeAdReferrals(db *gorm.DB, agentID uint, messages []adMessage) ([]string, error) {
	if len(messages) == 0 {
		return nil, nil
	}
	byID := make(map[string]adMessage, len(messages))
	ids := make([]string, 0, len(messages))
	for _, m := range messages {
		m.waID = strings.TrimSpace(m.waID)
		if m.referral == nil || m.waID == "" || m.sender == "" || services.IsGroupJID(m.sender) || services.IsWhatsAppServiceSender(m.sender) {
			continue
		}
		if prev, exists := byID[m.waID]; !exists {
			ids = append(ids, m.waID)
			byID[m.waID] = m
		} else if prev.sender == m.sender {
			merged := supplementAd(*prev.referral, *m.referral)
			byID[m.waID] = adMessage{m.sender, m.waID, &merged}
		}
	}
	if len(ids) == 0 {
		return nil, nil
	}
	var chats []struct {
		ID                         uint
		Sender, WAMsgID, LeadStage string
		CreatedAt                  time.Time
		LeadStageUpdatedAt         *time.Time
		Ad                         models.AdReferral `gorm:"embedded;embeddedPrefix:saved_"`
		HasThumbnail               bool
	}
	err := db.Table("chat_histories AS ch").
		Select(`ch.id, ch.wa_msg_id, ch.sender, ch.created_at, ct.lead_stage, ct.lead_stage_updated_at,
			ar.chat_id AS saved_chat_id, ar.source_app AS saved_source_app, ar.source_id AS saved_source_id,
			ar.ad_title AS saved_ad_title, ar.thumbnail <> '' AS has_thumbnail`).
		Joins("LEFT JOIN contacts ct ON ct.agent_id = ch.agent_id AND ct.number = ch.sender").
		Joins("LEFT JOIN ad_referrals ar ON ar.chat_id = ch.id AND ar.agent_id = ch.agent_id AND ar.sender = ch.sender").
		Where("ch.agent_id = ? AND ch.wa_msg_id IN ? AND ch.from_human = ? AND ch.revoked = ? AND ch.message <> ''", agentID, ids, false, false).
		Scan(&chats).Error
	if err != nil {
		return nil, err
	}
	rows := make([]models.AdReferral, 0, len(chats))
	changed := make([]string, 0, len(chats))
	for _, chat := range chats {
		m, ok := byID[chat.WAMsgID]
		if !ok || m.sender != chat.Sender {
			continue
		}
		row := *m.referral
		if chat.Ad.ChatID != 0 {
			if chat.HasThumbnail {
				row.Thumbnail = "" // Never load or overwrite an existing image on replay.
			}
			merged := supplementAd(chat.Ad, row)
			if merged == chat.Ad {
				continue
			}
			// Preserve the original customer snapshot and any concurrent fill.
			q := db.Model(&models.AdReferral{}).
				Where("chat_id = ? AND agent_id = ? AND sender = ?", chat.ID, agentID, chat.Sender).
				Where("source_app = ? AND source_id = ? AND ad_title = ?", chat.Ad.SourceApp, chat.Ad.SourceID, chat.Ad.AdTitle)
			if merged.Thumbnail != "" {
				q = q.Where("thumbnail = ''")
			}
			result := q.Omit("chat_id", "prior_customer").Updates(&merged)
			if result.Error != nil {
				return nil, result.Error
			}
			if result.RowsAffected > 0 {
				changed = append(changed, chat.Sender)
			}
			continue
		}
		row.AgentID, row.Sender, row.ChatID = agentID, chat.Sender, chat.ID
		// An existing customer is not a new conversion. For historical imports
		// compare the CRM timestamp with the original WhatsApp message time.
		row.PriorCustomer = normalizedContactStage(chat.LeadStage) == leadStageCustomer &&
			(chat.LeadStageUpdatedAt == nil || !chat.LeadStageUpdatedAt.After(chat.CreatedAt))
		rows = append(rows, row)
		changed = append(changed, chat.Sender)
	}
	if len(rows) == 0 {
		return changed, nil
	}
	if err := db.Clauses(clause.OnConflict{DoNothing: true}).CreateInBatches(&rows, 40).Error; err != nil {
		return nil, err
	}
	return changed, nil
}

func storeLiveAdReferral(agentID uint, number string, in services.IncomingMessage) {
	if in.AdReferral == nil {
		return
	}
	changed, err := storeAdReferrals(database.DB, agentID, []adMessage{{number, in.WAMsgID, in.AdReferral}})
	logIfErr(err, "gagal mencatat asal iklan WhatsApp")
	if len(changed) > 0 {
		publishInboxEvent(agentID, number, "history")
	}
}

// The original chat is authoritative for ordering, re-sync corrections and
// revocation. The same first touch is used by Inbox, CRM and the report.
const adChatJoin = "JOIN chat_histories ch ON ch.id = ar.chat_id AND ch.agent_id = ar.agent_id AND ch.sender = ar.sender AND ch.revoked = FALSE"
const firstAdSQL = `SELECT a.chat_id FROM ad_referrals a
	JOIN chat_histories m ON m.id = a.chat_id AND m.agent_id = a.agent_id AND m.sender = a.sender AND m.revoked = FALSE
	WHERE a.agent_id = ar.agent_id AND a.sender = ar.sender ORDER BY m.created_at, m.id LIMIT 1`

type adReferralView struct {
	models.AdReferral
	ReceivedAt time.Time `json:"received_at"`
}

func firstAdQuery(db *gorm.DB, agentID uint) *gorm.DB {
	return db.Table("ad_referrals AS ar").Where("ar.agent_id = ? AND ar.chat_id = ("+firstAdSQL+")", agentID)
}

func conversationAd(db *gorm.DB, agentID uint, sender string) (*adReferralView, error) {
	var ad adReferralView
	q := db.Table("ad_referrals AS ar").Joins(adChatJoin).
		Select("ar.*, ch.created_at AS received_at").Where("ar.agent_id = ? AND ar.sender = ?", agentID, sender).
		Order("ch.created_at, ch.id").Limit(1).Scan(&ad)
	if q.Error != nil || q.RowsAffected == 0 {
		return nil, q.Error
	}
	return &ad, nil
}

// A returning contact may ask about another ad. Keep the chat context on
// each inbound message separate from the first ad credited in the report.
func attachMessageAds(db *gorm.DB, agentID uint, sender string, msgs []models.ChatHistory) error {
	messages := make(map[uint]*models.ChatHistory, len(msgs))
	ids := make([]uint, 0, len(msgs))
	for i := range msgs {
		m := &msgs[i]
		if !m.Revoked && !m.FromHuman && m.Message != "" {
			messages[m.ID] = m
			ids = append(ids, m.ID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	var ads []models.AdReferral
	if err := db.Select("chat_id, source_app, source_id, ad_title, prior_customer").
		Where("agent_id = ? AND sender = ? AND chat_id IN ?", agentID, sender, ids).Find(&ads).Error; err != nil {
		return err
	}
	for i := range ads {
		messages[ads[i].ChatID].AdReferral = &ads[i]
	}
	return nil
}

// Exclude images from CRM pages and from unpaginated recipient exports.
func contactAds(db *gorm.DB, agentID uint, contacts []crmContactRow) (map[string]adReferralView, error) {
	if len(contacts) == 0 {
		return nil, nil
	}
	numbers := make([]string, len(contacts))
	for i, contact := range contacts {
		numbers[i] = contact.Number
	}
	var rows []adReferralView
	err := firstAdQuery(db, agentID).Joins(adChatJoin).
		Select("ar.sender, ar.source_app, ar.source_id, ar.ad_title, ar.prior_customer, ch.created_at AS received_at").
		Where("ar.sender IN ?", numbers).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	result := make(map[string]adReferralView, len(rows))
	for _, row := range rows {
		result[row.Sender] = row
	}
	return result, nil
}
