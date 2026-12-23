// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package gateway

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"go.mau.fi/whatsmeow"
	"gorm.io/gorm"
)

type queuedPayload struct {
	AgentID   uint
	MessageID string
	Account   string
	Message   services.Outbound
}

// Queueing is explicit. Requests and retries share the same delivery key with
// the synchronous API. Generate the stanza ID independently of a live socket.
func (s Sender) Enqueue(req Request, m services.Outbound, ttl time.Duration) (Result, error) {
	if s.Account == "" || req.purpose != "messages" || req.KeyHash == nil || ttl <= 0 || ttl > time.Hour || m.Media != nil || m.BeforeSend != nil {
		return Result{}, ErrRejected
	}
	if r, found, err := s.Lookup(req); found || err != nil {
		return r, err
	}
	var random [9]byte
	if _, err := rand.Read(random[:]); err != nil {
		return Result{}, ErrStore
	}
	id := whatsmeow.WebMessageIDPrefix + strings.ToUpper(hex.EncodeToString(random[:]))
	raw, err := json.Marshal(queuedPayload{AgentID: s.AgentID, MessageID: id, Account: s.Account, Message: m})
	if err != nil {
		return Result{}, ErrStore
	}
	payload, err := services.EncryptSecret(string(raw))
	if err != nil {
		return Result{}, ErrStore
	}
	d := models.GatewayDelivery{AgentID: s.AgentID, Account: s.Account, MessageID: id, Purpose: req.purpose, KeyHash: req.KeyHash, PayloadHash: req.PayloadHash, Status: "pending"}
	err = s.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&d).Error; err != nil {
			return err
		}
		return tx.Create(&models.OutboundJob{DeliveryID: d.ID, AgentID: s.AgentID, Account: s.Account, Payload: payload, NextAttemptAt: d.CreatedAt, ExpiresAt: d.CreatedAt.Add(ttl)}).Error
	})
	if err != nil {
		if r, found, e := s.Lookup(req); found || e != nil {
			return r, e
		}
		return Result{}, fmt.Errorf("%w: %w", ErrStore, err)
	}
	return result(d)
}

// CancelPending competes for the same state transition as the worker. No
// queued payload survives cancellation, delivery, expiry or an ambiguous send.
func CancelPending(db *gorm.DB, agentID uint, messageID string) error {
	return db.Transaction(func(tx *gorm.DB) error {
		var d models.GatewayDelivery
		if err := tx.Where("agent_id = ? AND message_id = ?", agentID, messageID).First(&d).Error; err != nil {
			return err
		}
		changed := tx.Model(&d).Where("status = ?", "pending").Update("status", "cancelled")
		if changed.Error != nil {
			return changed.Error
		}
		if changed.RowsAffected != 1 {
			return ErrAlreadyClaimed
		}
		return tx.Where("delivery_id = ? AND agent_id = ?", d.ID, agentID).Delete(&models.OutboundJob{}).Error
	})
}

// DrainJob durably takes ownership before touching WhatsApp. A crash while
// sending is recovered as uncertain. Only pre-transport failures may go back
// to pending. Competing workers must still see the original attempt number.
func (s Sender) DrainJob(ctx context.Context, job models.OutboundJob, connected bool, now time.Time) (services.Outbound, Result, error) {
	var m services.Outbound
	var d models.GatewayDelivery
	if job.AgentID != s.AgentID || job.DeliveryID == 0 {
		return m, Result{}, ErrAlreadyClaimed
	}
	state := "sending"
	switch {
	case !job.ExpiresAt.After(now):
		state = "expired"
	case s.Account != "" && job.Account != s.Account:
		state = "cancelled"
	case !connected || s.Account == "":
		// Waiting for a connection is not a failed attempt.
		next := now.Add(10 * time.Second)
		if next.After(job.ExpiresAt) {
			next = job.ExpiresAt
		}
		return m, Result{}, s.DB.Model(&models.OutboundJob{}).
			Where("delivery_id = ? AND agent_id = ? AND next_attempt_at <= ?", job.DeliveryID, s.AgentID, now).Update("next_attempt_at", next).Error
	}
	err := s.DB.Transaction(func(tx *gorm.DB) error {
		claim := tx.Model(&models.GatewayDelivery{}).Where("id = ? AND agent_id = ? AND account = ? AND status = ?", job.DeliveryID, s.AgentID, job.Account, "pending").Update("status", state)
		if claim.Error != nil {
			return claim.Error
		}
		if claim.RowsAffected != 1 {
			return ErrAlreadyClaimed
		}
		var stored models.OutboundJob
		q := tx.Where("delivery_id = ? AND agent_id = ? AND attempts = ? AND next_attempt_at <= ?", job.DeliveryID, s.AgentID, job.Attempts, now).Limit(1).Find(&stored)
		if q.Error != nil {
			return q.Error
		}
		if q.RowsAffected != 1 {
			return ErrAlreadyClaimed
		}
		job = stored
		if state != "sending" {
			return tx.Delete(&job).Error
		}
		return tx.First(&d, job.DeliveryID).Error
	})
	if err != nil || state != "sending" {
		return m, Result{}, err
	}

	submitted := false
	var payload queuedPayload
	raw, decodeErr := services.DecryptSecret(job.Payload)
	if decodeErr != nil || !strings.HasPrefix(job.Payload, "v1:") || json.Unmarshal([]byte(raw), &payload) != nil ||
		payload.AgentID != s.AgentID || payload.Account != s.Account || payload.MessageID != d.MessageID {
		state = "failed"
	} else if !job.ExpiresAt.After(time.Now()) {
		state = "expired"
	} else {
		m = payload.Message
		m.Account = s.Account
		m.BeforeSend = func() error {
			if !job.ExpiresAt.After(time.Now()) {
				return context.DeadlineExceeded
			}
			return ctx.Err()
		}
		submitted, err = s.Device.SendOutbound(ctx, d.MessageID, m)
		state = outcome(submitted, err)
		if !submitted {
			switch {
			case !job.ExpiresAt.After(time.Now()):
				state = "expired"
			case errors.Is(err, services.ErrWAAccountChanged):
				state = "cancelled"
			case errors.Is(err, services.ErrWARestricted):
				state = "failed"
			case job.Attempts < 3:
				state = "pending"
			}
		}
	}

	err = s.DB.Transaction(func(tx *gorm.DB) error {
		q := tx.Model(&models.GatewayDelivery{}).Where("id = ? AND status = ?", d.ID, "sending").Update("status", state)
		if q.Error != nil {
			return q.Error
		}
		if q.RowsAffected == 0 {
			// A real receipt may have arrived during SendMessage.
			if e := tx.First(&d, d.ID).Error; e != nil {
				return e
			}
		} else {
			d.Status = state
		}
		if d.Status == "pending" {
			next := time.Now().Add((5 * time.Second) << job.Attempts)
			if job.ExpiresAt.Before(next) {
				next = job.ExpiresAt
			}
			return tx.Model(&job).Updates(map[string]any{"attempts": job.Attempts + 1, "next_attempt_at": next}).Error
		}
		return tx.Delete(&job).Error
	})
	if err != nil {
		return m, Result{MessageID: d.MessageID, Status: "uncertain"}, ErrStore
	}
	return m, Result{MessageID: d.MessageID, Status: d.Status}, nil
}

// Call after Recover converted interrupted sends to uncertain. A pending
// job is the only kind allowed to retain plaintext-recoverable content.
func CleanupJobs(db *gorm.DB) error {
	return db.Where("delivery_id NOT IN (?)", db.Model(&models.GatewayDelivery{}).Select("id").Where("status = ?", "pending")).Delete(&models.OutboundJob{}).Error
}
