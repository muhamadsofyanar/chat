// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

// Package gateway coordinates durable WhatsApp attempts independently of HTTP,
// worker scheduling and the lifecycle of a particular device connection.
package gateway

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"go.mau.fi/whatsmeow"
	"gorm.io/gorm"
)

type Device interface {
	NewOutboundID() (string, error)
	SendOutbound(context.Context, string, services.Outbound) (bool, error)
}

type Sender struct {
	DB      *gorm.DB
	Device  Device
	AgentID uint
	Account string
}

var (
	ErrConflict       = errors.New("Idempotency-Key sudah digunakan untuk permintaan yang berbeda")
	ErrProcessing     = errors.New("pengiriman masih diproses")
	ErrUnknown        = errors.New("hasil pengiriman belum pasti, periksa status sebelum mencoba lagi")
	ErrRejected       = errors.New("pengiriman ini sudah ditolak WhatsApp")
	ErrStore          = errors.New("status pengiriman belum dapat disimpan")
	ErrAlreadyClaimed = errors.New("penerima sudah diproses")
)

type Request struct {
	purpose     string
	KeyHash     *string
	PayloadHash string
}

func Digest(b []byte) string {
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}

// Hash the key itself to keep it out of SQL logs and to preserve case on
// databases with a case-insensitive collation. The scope includes the agent.
func ValidateKey(key string) error {
	if len(key) > 128 {
		return errors.New("Idempotency-Key maksimal 128 karakter")
	}
	for _, c := range key {
		if c < 33 || c > 126 {
			return errors.New("Idempotency-Key harus berupa karakter ASCII tanpa spasi")
		}
	}
	return nil
}

func NewRequest(agentID uint, scope, key string, payload any) (Request, error) {
	if key == "" {
		return Request{purpose: scope}, nil
	}
	if err := ValidateKey(key); err != nil {
		return Request{}, err
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return Request{}, err
	}
	hash := Digest([]byte(fmt.Sprintf("%d/%s/%s", agentID, scope, key)))
	return Request{purpose: scope, KeyHash: &hash, PayloadHash: Digest(raw)}, nil
}

type Result struct {
	MessageID string
	Status    string
	Replayed  bool
	CreatedAt time.Time
}

func result(d models.GatewayDelivery) (Result, error) {
	r := Result{MessageID: d.MessageID, Status: d.Status, CreatedAt: d.CreatedAt}
	switch d.Status {
	case "sent", "delivered", "read", "played":
		return r, nil
	case "failed":
		return r, ErrRejected
	case "pending":
		return r, nil
	case "cancelled", "expired":
		return r, ErrRejected
	case "sending":
		return r, ErrProcessing
	default:
		return r, ErrUnknown
	}
}

func (s Sender) Lookup(req Request) (Result, bool, error) {
	if req.KeyHash == nil {
		return Result{}, false, nil
	}
	var d models.GatewayDelivery
	q := s.DB.Where("agent_id = ? AND key_hash = ?", s.AgentID, *req.KeyHash).Limit(1).Find(&d)
	if q.Error != nil {
		return Result{}, false, fmt.Errorf("%w: %v", ErrStore, q.Error)
	}
	if q.RowsAffected == 0 {
		return Result{}, false, nil
	}
	if d.PayloadHash != req.PayloadHash || (d.Account != "" && s.Account != d.Account) {
		return Result{}, true, ErrConflict
	}
	r, err := result(d)
	r.Replayed = true
	return r, true, err
}

// A transport error could mean the server received the message but the local
// socket was lost. Only an explicit refusal is proof that it was not accepted.
func outcome(submitted bool, err error) string {
	if err == nil && submitted {
		return "sent"
	}
	if !submitted || errors.Is(err, whatsmeow.ErrNoPermissionInGroup) ||
		errors.Is(err, whatsmeow.ErrRecipientNotOnWhatsApp) || errors.Is(err, whatsmeow.ErrServerReturnedError) {
		return "failed"
	}
	return "uncertain"
}

func (s Sender) Send(ctx context.Context, req Request, m services.Outbound) (Result, error) {
	return s.SendWithReservation(ctx, req, m, nil)
}

// SendWithReservation atomically reserves related application data (for
// example an OTP challenge) together with a unique delivery. No callback runs
// on a replay or after an attempt has reached the transport.
func (s Sender) SendWithReservation(ctx context.Context, req Request, m services.Outbound, reserve func(tx *gorm.DB, delivery models.GatewayDelivery) error) (Result, error) {
	if r, found, err := s.Lookup(req); found || err != nil {
		return r, err
	}
	id, err := s.Device.NewOutboundID()
	if err != nil {
		return Result{}, err
	}
	d := models.GatewayDelivery{AgentID: s.AgentID, Account: s.Account, Purpose: req.purpose, Automatic: m.Automatic, KeyHash: req.KeyHash, PayloadHash: req.PayloadHash, MessageID: id, Status: "sending"}
	// The unique key arbitrates concurrent requests even across API processes.
	// Do not hold a transaction open during a WhatsApp network call.
	if reserve == nil {
		err = s.DB.Create(&d).Error
	} else {
		err = s.DB.Transaction(func(tx *gorm.DB) error {
			if err := tx.Create(&d).Error; err != nil {
				return err
			}
			return reserve(tx, d)
		})
	}
	if err != nil {
		if r, found, lookupErr := s.Lookup(req); found || lookupErr != nil {
			return r, lookupErr
		}
		return Result{}, fmt.Errorf("%w: %w", ErrStore, err)
	}
	if s.Account != "" {
		m.Account = s.Account
	}
	submitted, sendErr := s.Device.SendOutbound(ctx, id, m)
	row := s.DB.Model(&models.GatewayDelivery{}).Where("id = ? AND status = ?", d.ID, "sending")
	if !submitted {
		// Upload/validation failure before the send can be retried safely.
		if err := row.Delete(&models.GatewayDelivery{}).Error; err != nil {
			return Result{MessageID: id, Status: "uncertain"}, fmt.Errorf("%w: %w", ErrStore, err)
		}
		if sendErr == nil {
			sendErr = ErrRejected
		}
		return Result{}, sendErr
	}
	d.Status = outcome(submitted, sendErr)
	q := row.Update("status", d.Status)
	if q.Error != nil {
		return Result{MessageID: id, Status: "uncertain"}, fmt.Errorf("%w: %v", ErrStore, q.Error)
	}
	if q.RowsAffected == 0 {
		// A delivery receipt may have arrived before the send returned.
		if err := s.DB.First(&d, d.ID).Error; err != nil {
			return Result{MessageID: id, Status: "uncertain"}, ErrStore
		}
	}
	r, resultErr := result(d)
	if resultErr != nil && sendErr != nil {
		return r, fmt.Errorf("%w: %w", resultErr, sendErr)
	}
	return r, resultErr
}
