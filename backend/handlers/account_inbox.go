// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"bytes"
	"encoding/gob"
	"errors"
	"fmt"
	"log"
	"slices"
	"strings"
	"time"

	"wa-assistant/backend/config"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Live tables keep their existing (agent_id, ...) uniqueness and fast Inbox
// queries. Inactive data never participates in those queries or worker scans.
// Only this fixed list of tables may be archived or restored. CRM, permissions,
// consent/opt-outs, templates and configuration belong to the agent.
func accountInboxModels() []any {
	return []any{
		&models.ChatHistory{}, &models.AdReferral{}, &models.InboxReadState{}, &models.MessageReaction{},
		&models.Handoff{}, &models.HandoffNotification{}, &models.ConversationMemory{},
		&models.InboxJob{}, &models.InboxCallRule{},
		&models.ConversationWork{}, &models.FollowUpTask{}, &models.FollowUpReminderReceipt{},
		&models.FollowUpNotificationDelivery{}, &models.FollowUpNotificationSetting{},
		&models.PinnedMessage{}, &models.AITurn{}, &models.FlowSession{}, &models.AIFormSession{},
		&models.ProductCheckoutSession{}, &models.ChatLabel{}, &models.Label{}, &models.HistorySyncJob{},
	}
}

func init() { gob.Register(time.Time{}) }

// Preserve SQL NULLs, binary media metadata, false/zero values, original primary
// keys, timestamps and fields excluded from the public JSON representation.
// Limit the memory footprint even on a first switch with years of history.
func archiveInboxTable(tx *gorm.DB, id uint, account, table, pk string) error {
	for {
		q := tx.Table(table).Clauses(clause.Locking{Strength: "UPDATE"}).
			Where("agent_id = ?", id).Order(pk).Limit(64)
		rows, err := q.Rows()
		if err != nil {
			return err
		}
		cols, err := rows.Columns()
		if err != nil {
			rows.Close()
			return err
		}
		var batch []map[string]any
		var ids []any
		bytesRead := 0
		for rows.Next() {
			values := make([]any, len(cols))
			dest := make([]any, len(cols))
			for i := range dest {
				dest[i] = &values[i]
			}
			if err := rows.Scan(dest...); err != nil {
				rows.Close()
				return err
			}
			record := make(map[string]any, len(cols))
			for i, name := range cols {
				// Production MySQL derives this unique key from wa_msg_id.
				// Generated columns cannot be written back by INSERT.
				if table == "chat_histories" && name == "wa_msg_key" {
					continue
				}
				record[name] = values[i]
				switch v := values[i].(type) {
				case []byte:
					// MySQL returns character columns as raw bytes. A non-NULL
					// empty slice decodes as nil in gob, which MySQL treats as NULL.
					if len(v) == 0 {
						record[name] = ""
					}
					bytesRead += len(v)
				case string:
					bytesRead += len(v)
				}
			}
			ids = append(ids, record[pk])
			batch = append(batch, record)
			if bytesRead >= 1<<20 {
				break
			}
		}
		if err := rows.Close(); err != nil {
			return err
		}
		if err := rows.Err(); err != nil {
			return err
		}
		if len(batch) == 0 {
			return nil
		}
		var buf bytes.Buffer
		if err := gob.NewEncoder(&buf).Encode(batch); err != nil {
			return err
		}
		archive := models.InboxArchiveBatch{AgentID: id, Account: account, Source: table, Rows: len(batch), Payload: buf.Bytes()}
		if err := tx.Create(&archive).Error; err != nil {
			return err
		}
		removed := tx.Table(table).Where("agent_id = ? AND "+pk+" IN ?", id, ids).Delete(nil)
		if removed.Error != nil {
			return removed.Error
		}
		if removed.RowsAffected != int64(len(batch)) {
			return errors.New("jumlah baris arsip Inbox tidak cocok")
		}
	}
}

func restoreInboxTable(tx *gorm.DB, id uint, account, table string) error {
	for {
		var archive models.InboxArchiveBatch
		q := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("agent_id = ? AND account = ? AND source = ?", id, account, table).Order("id").Limit(1).Find(&archive)
		if q.Error != nil || q.RowsAffected == 0 {
			return q.Error
		}
		var rows []map[string]any
		if err := gob.NewDecoder(bytes.NewReader(archive.Payload)).Decode(&rows); err != nil {
			return err
		}
		if len(rows) == 0 || len(rows) != archive.Rows {
			return errors.New("arsip Inbox tidak lengkap")
		}
		for _, row := range rows {
			row["agent_id"] = id
		}
		inserted := tx.Table(table).Create(&rows)
		if inserted.Error != nil {
			return inserted.Error
		}
		if inserted.RowsAffected != int64(len(rows)) {
			return errors.New("pemulihan Inbox tidak lengkap")
		}
		if err := tx.Delete(&archive).Error; err != nil {
			return err
		}
	}
}

func agentAccount(a models.Agent) string {
	if n := normalizedWhatsAppAccount(a.InboxOwnerNumber); n != "" {
		return n
	}
	if n := normalizedWhatsAppAccount(a.Number); n != "" {
		return n
	}
	return normalizedWhatsAppAccount(a.DeviceJID)
}

const changedAccountReason = "Nomor WhatsApp berubah. Pengiriman lama dihentikan."

// Do not resume stale automatic work if the original number returns later.
func holdPreviousAccount(tx *gorm.DB, a models.Agent) error {
	id := a.ID
	if err := tx.Model(&models.InboxCallRule{}).Where("agent_id = ?", id).Updates(map[string]any{"reject": false, "reply_missed": false, "reply_rejected": false}).Error; err != nil {
		return err
	}
	// Older ledgers predate account binding. Assign them once, while the
	// prior owner is still known, so they cannot leak into a new account.
	for _, model := range []any{&models.GatewayDelivery{}, &models.BroadcastRecipient{}, &models.WebhookDelivery{}} {
		if err := tx.Model(model).Where("agent_id = ? AND (account IS NULL OR account = '')", id).
			UpdateColumn("account", agentAccount(a)).Error; err != nil {
			return err
		}
	}
	for _, item := range []struct {
		model   any
		field   string
		states  []string
		changes map[string]any
	}{
		{&models.ChatHistory{}, "delivery_status", []string{"pending_retry"}, map[string]any{"delivery_status": "failed_send", "send_error": changedAccountReason, "next_retry_at": nil}},
		{&models.InboxJob{}, "status", []string{"paused", "scheduled"}, map[string]any{"status": "cancelled", "reason": changedAccountReason}},
		{&models.InboxJob{}, "status", []string{"sending"}, map[string]any{"status": "uncertain", "reason": changedAccountReason}},
		{&models.FollowUpTask{}, "status", []string{"sending"}, map[string]any{"status": "uncertain", "outcome": "delivery_unconfirmed"}},
		{&models.HandoffNotification{}, "status", []string{"pending", "sending"}, map[string]any{"status": "cancelled", "next_attempt_at": nil, "last_error": changedAccountReason}},
		{&models.HistorySyncJob{}, "state", []string{"running"}, map[string]any{"state": "failed", "last_error": changedAccountReason}},
		{&models.ScheduledMessage{}, "status", []string{"scheduled", "running"}, map[string]any{"status": "interrupted"}},
		{&models.ScheduledStatus{}, "status", []string{"scheduled", "running"}, map[string]any{"status": "interrupted", "error": changedAccountReason}},
		{&models.FollowUpEnrollment{}, "status", []string{"active"}, map[string]any{"status": "stopped", "stopped_reason": "nomor berubah"}},
		{&models.GatewayDelivery{}, "status", []string{"pending"}, map[string]any{"status": "cancelled"}},
		{&models.WebhookDelivery{}, "status", []string{"pending", "sending", "failed"}, map[string]any{"status": "cancelled", "payload": "", "last_error": changedAccountReason, "next_attempt_at": nil}},
	} {
		if err := tx.Model(item.model).Where("agent_id = ? AND "+item.field+" IN ?", id, item.states).Updates(item.changes).Error; err != nil {
			return err
		}
	}
	if err := tx.Where("agent_id = ?", id).Delete(&models.OutboundJob{}).Error; err != nil {
		return err
	}
	if err := tx.Model(&models.OTPCode{}).Where("agent_id = ? AND used = ?", id, false).Update("used", true).Error; err != nil {
		return err
	}
	var campaigns []models.Broadcast
	states := []string{models.BroadcastPending, models.BroadcastRunning, models.BroadcastResuming, models.BroadcastWARestricted, models.BroadcastInterrupted}
	if err := tx.Select("id", "agent_id", "agent_ids").Where("tenant_id = ? AND status IN ?", a.TenantID, states).Find(&campaigns).Error; err != nil {
		return err
	}
	for _, campaign := range campaigns {
		if campaign.AgentID != id && !slices.Contains(parseAgentPool(campaign), id) {
			continue
		}
		if err := tx.Model(&models.Broadcast{}).Where("id = ? AND status IN ?", campaign.ID, states).
			Updates(map[string]any{"status": models.BroadcastInterrupted, "pause_reason": "account_changed", "paused_at": time.Now()}).Error; err != nil {
			return err
		}
	}
	return nil
}

// OnDeviceLinked runs before the client is available to sends, history and
// live events. A failed swap rolls back both accounts and rejects that client.
func OnDeviceLinked(id uint, jid, number string) error {
	current := normalizedWhatsAppAccount(number)
	if current == "" || id == 0 || !strings.Contains(jid, "@") || normalizedWhatsAppAccount(jid) != current {
		return errors.New("identitas WhatsApp tidak sesuai")
	}
	changed := false
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		var a models.Agent
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&a, id).Error; err != nil {
			return err
		}
		previous := agentAccount(a)
		changed = whatsappAccountChanged(previous, current)
		if changed && config.EnvBool("GOODWORKS_UPGRADE", false) {
			return errors.New("nomor berbeda, perpindahan Inbox GoodWorks diblokir")
		}
		if changed {
			if err := holdPreviousAccount(tx, a); err != nil {
				return err
			}
			for _, model := range accountInboxModels() {
				stmt := &gorm.Statement{DB: tx}
				if err := stmt.Parse(model); err != nil {
					return err
				}
				table, pk := stmt.Table, stmt.Schema.PrioritizedPrimaryField.DBName
				if err := archiveInboxTable(tx, id, previous, table, pk); err != nil {
					return fmt.Errorf("arsip %s: %w", table, err)
				}
				if err := restoreInboxTable(tx, id, current, table); err != nil {
					return fmt.Errorf("pemulihan %s: %w", table, err)
				}
			}
		}
		if a.DeviceJID == jid && a.Number == current && a.InboxOwnerNumber == current {
			return nil
		}
		fields := []string{"DeviceJID", "Number", "InboxOwnerNumber"}
		next := models.Agent{DeviceJID: jid, Number: current, InboxOwnerNumber: current}
		if changed {
			// Approval to reply on one WhatsApp account never authorizes a new one.
			// Retain the profile and catalog for the owner to review.
			fields = append(fields, "AIAccountRevision", "AIEnabled", "OnboardingCompleted", "OnboardingStep")
			next.AIAccountRevision = a.AIAccountRevision + 1
			next.OnboardingStep = 3
		}
		return tx.Model(&a).Select(fields).Updates(next).Error
	})
	if err != nil {
		return err
	}
	if changed {
		clearAccountCaches(id)
		publishInboxEvent(id, "", "reset")
		log.Printf("Riwayat Inbox dipisahkan setelah pergantian akun agent %d", id)
	}
	return nil
}

func clearAccountCaches(agentID uint) {
	prefix := fmt.Sprintf("%d|", agentID)
	debounceMu.Lock()
	for k, p := range pending {
		if strings.HasPrefix(k, prefix) {
			if p.timer != nil {
				p.timer.Stop()
			}
			delete(pending, k)
		}
	}
	debounceMu.Unlock()
	earlyReceipts.Lock()
	for i, k := range earlyReceipts.order {
		if k.agentID == agentID {
			delete(earlyReceipts.status, k)
			earlyReceipts.order[i] = receiptKey{}
		}
	}
	earlyReceipts.Unlock()
}
