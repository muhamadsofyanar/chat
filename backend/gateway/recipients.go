// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package gateway

import (
	"context"
	"fmt"
	"time"

	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// SendRecipient is shared by single-number and rotating workers. Only an
// unclaimed pending row may enter the network, even after a reassignment.
func (s Sender) SendRecipient(ctx context.Context, recipient models.BroadcastRecipient, m services.Outbound) error {
	id, err := s.Device.NewOutboundID()
	if err != nil {
		return err
	}
	// RefreshCounts locks the campaign before reading its recipients. Acquire
	// these locks in the same order, before taking the individual row. A
	// shared campaign lock lets workers claim different rows concurrently
	// while preventing cancellation from racing with this short transaction.
	err = s.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var campaign models.Broadcast
		parent := tx.Clauses(clause.Locking{Strength: "SHARE"}).
			Select("id").Where("id = ? AND status = ?", recipient.BroadcastID, models.BroadcastRunning).
			Limit(1).Find(&campaign)
		if parent.Error != nil {
			return parent.Error
		}
		if parent.RowsAffected == 0 {
			return ErrAlreadyClaimed
		}
		claim := tx.Model(&models.BroadcastRecipient{}).
			Where("id = ? AND broadcast_id = ? AND status = ? AND (agent_id = ? OR agent_id IS NULL OR agent_id = 0)", recipient.ID, campaign.ID, "pending", s.AgentID).
			Updates(map[string]any{"status": "sending", "agent_id": s.AgentID, "account": s.Account, "attempted_at": time.Now(), "message_id": id, "delivery_status": "sending", "error": ""})
		if claim.Error != nil {
			return claim.Error
		}
		if claim.RowsAffected == 0 {
			return ErrAlreadyClaimed
		}
		return nil
	})
	if err == ErrAlreadyClaimed {
		return err
	}
	if err != nil {
		return fmt.Errorf("%w: %v", ErrStore, err)
	}
	// The claim must commit and release both locks before we touch WhatsApp.
	m.Campaign = true
	m.Account = s.Account
	submitted, err := s.Device.SendOutbound(ctx, id, m)
	status := outcome(submitted, err)
	changes := map[string]any{"status": status, "delivery_status": status}
	switch status {
	case "sent":
		changes["sent_at"] = time.Now()
	case "uncertain":
		changes["error"] = ErrUnknown.Error()
		err = ErrUnknown
	case "failed":
		// The caller applies the existing rejection, pause or skip policy.
		changes["status"] = "pending"
		if !submitted {
			changes["message_id"] = ""
		}
		if err == nil {
			err = ErrRejected
		}
	}
	res := s.DB.Model(&models.BroadcastRecipient{}).Where("id = ? AND status = ? AND message_id = ?", recipient.ID, "sending", id).Updates(changes)
	if res.Error != nil {
		return fmt.Errorf("%w: %v", ErrStore, res.Error)
	}
	if res.RowsAffected == 0 {
		var row models.BroadcastRecipient
		if s.DB.Select("status").Where("id = ? AND message_id = ?", recipient.ID, id).First(&row).Error != nil || row.Status != "sent" {
			return ErrUnknown
		}
		return nil
	}
	if status == "uncertain" {
		if e := RefreshCounts(s.DB, recipient.BroadcastID); e != nil {
			return fmt.Errorf("%w: %v", ErrStore, e)
		}
	}
	return err
}

// Unbound rows predate account pinning. The first account change assigns
// them to their original owner before activating the new one.
func ForAccount(db *gorm.DB, account string) *gorm.DB {
	return db.Where("(account = ? OR account IS NULL OR account = '')", account)
}

// Only real receipts advance a status. A late delivery must not undo a read.
func Receipt(db *gorm.DB, agentID uint, account string, ids []string, status string) error {
	previous := []string{"sending", "uncertain", "sent"}
	switch status {
	case "sent": // explicit server acknowledgement in a later WhatsApp history sync
		previous = []string{"sending", "uncertain"}
	case "delivered":
	case "read":
		previous = append(previous, "delivered")
	case "played":
		previous = append(previous, "delivered", "read")
	default:
		return nil
	}
	if len(ids) == 0 {
		return nil
	}
	if err := ForAccount(db, account).Model(&models.GatewayDelivery{}).Where("agent_id = ? AND message_id IN ? AND status IN ?", agentID, ids, previous).Update("status", status).Error; err != nil {
		return err
	}
	var campaigns []uint
	if err := ForAccount(db, account).Model(&models.BroadcastRecipient{}).Where("agent_id = ? AND message_id IN ? AND status IN ?", agentID, ids, []string{"sending", "uncertain"}).
		Distinct().Pluck("broadcast_id", &campaigns).Error; err != nil {
		return err
	}
	if err := ForAccount(db, account).Model(&models.BroadcastRecipient{}).
		Where("agent_id = ? AND message_id IN ? AND status IN ? AND delivery_status IN ?", agentID, ids, []string{"sending", "uncertain", "sent"}, previous).
		Updates(map[string]any{"delivery_status": status, "status": "sent", "sent_at": gorm.Expr("COALESCE(sent_at, attempted_at, ?)", time.Now()),
			"error": gorm.Expr("CASE WHEN error = ? THEN '' ELSE error END", ErrUnknown.Error())}).Error; err != nil {
		return err
	}
	for _, id := range campaigns {
		if err := RefreshCounts(db, id); err != nil {
			return err
		}
	}
	return nil
}

func RefreshCounts(db *gorm.DB, id uint) error {
	updates := map[string]any{}
	for _, state := range []string{"sent", "uncertain", "failed", "skipped"} {
		updates[state] = db.Model(&models.BroadcastRecipient{}).Select("COUNT(*)").Where("broadcast_id = ? AND status = ?", id, state)
	}
	return db.Model(&models.Broadcast{}).Where("id = ?", id).Updates(updates).Error
}

// Run before starting any workers. An interrupted attempt must never silently
// become pending again. A subsequent receipt can still resolve it.
func Recover(db *gorm.DB) error {
	return db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&models.GatewayDelivery{}).Where("status = ?", "sending").Update("status", "uncertain").Error; err != nil {
			return err
		}
		var campaigns []uint
		if err := tx.Model(&models.BroadcastRecipient{}).Where("status = ?", "sending").Distinct().Pluck("broadcast_id", &campaigns).Error; err != nil {
			return err
		}
		if len(campaigns) == 0 {
			return nil
		}
		if err := tx.Model(&models.BroadcastRecipient{}).Where("status = ?", "sending").
			Updates(map[string]any{"status": "uncertain", "delivery_status": "uncertain", "error": ErrUnknown.Error()}).Error; err != nil {
			return err
		}
		for _, id := range campaigns {
			if err := RefreshCounts(tx, id); err != nil {
				return err
			}
		}
		return nil
	})
}

func Status(db *gorm.DB, agentID uint, account, id string) (string, error) {
	var record models.GatewayDelivery
	r := ForAccount(db, account).Select("status").Where("agent_id = ? AND message_id = ?", agentID, id).Limit(1).Find(&record)
	if r.Error != nil || r.RowsAffected > 0 {
		return record.Status, r.Error
	}
	var recipient models.BroadcastRecipient
	r = ForAccount(db, account).Select("delivery_status").Where("agent_id = ? AND message_id = ?", agentID, id).Limit(1).Find(&recipient)
	if r.Error != nil {
		return "", r.Error
	}
	if r.RowsAffected == 0 {
		return "", gorm.ErrRecordNotFound
	}
	return recipient.DeliveryStatus, nil
}
