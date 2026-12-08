package handlers

import (
	"errors"
	"testing"
	"time"

	"go.mau.fi/whatsmeow/types"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func TestUncertainBubbleReconcilesReceiptWithoutSendingSuffix(t *testing.T) {
	db := workflowTestDB(t)
	old := sendAutomaticReplyPart
	t.Cleanup(func() { sendAutomaticReplyPart = old })
	calls := 0
	sendAutomaticReplyPart = func(_ uint, _ types.JID, _ string, _ time.Duration, before func() error) (string, error) {
		calls++
		if err := before(); err != nil {
			return "", err
		}
		// Emulate delivery with a lost ACK. Receipt beats history persistence.
		rememberReceipt(1, "uncertain-attempt", "read")
		return "uncertain-attempt", services.ErrWASendTimeout
	}
	err := sendChunked(1, types.NewJID("6281234567001", types.DefaultUserServer), "Pertama\n\nKedua\n\nKetiga", 0, func() bool { return true }, func(part, id string, err error) {
		persistAutomaticReplyPart(1, "6281234567001", part, id, 0, err)
	})
	if !errors.Is(err, services.ErrWASendTimeout) || calls != 1 {
		t.Fatal("uncertain send was repeated", calls, err)
	}
	var rows []models.ChatHistory
	if err := db.Order("id").Find(&rows).Error; err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 || rows[0].Reply != "Pertama" || rows[0].DeliveryStatus != "read" || rows[0].WAMsgID != "uncertain-attempt" || rows[0].NextRetryAt != nil {
		t.Fatal("receipt did not reconcile the attempted bubble", rows)
	}
	if rows[1].Reply != "Kedua\n\nKetiga" || rows[1].DeliveryStatus != "failed_send" || rows[1].WAMsgID != "" || rows[1].NextRetryAt != nil {
		t.Fatal("unattempted suffix inherited delivery or retry", rows[1])
	}
	if err := applyDeliveryReceipt(1, []string{"uncertain-attempt"}, "delivered"); err != nil {
		t.Fatal(err)
	}
	db.First(&rows[0], rows[0].ID)
	if rows[0].DeliveryStatus != "read" {
		t.Fatal("late receipt downgraded read status")
	}
}

func TestUncertainTimeoutNeverSchedulesBlindRetry(t *testing.T) {
	status, _, retryAt := deliveryFields(services.ErrWASendTimeout)
	if status != "uncertain" || retryAt != nil {
		t.Fatal(status, retryAt)
	}
	row := models.ChatHistory{AgentID: 1, Sender: "customer", Reply: "Harga Rp75.000", ReplyKind: models.ChatReplyKindAI}
	if retryEvidenceStillCurrent(row) == nil {
		t.Fatal("unversioned AI answer allowed to retry")
	}
	row.ReplyKind = ""
	if retryEvidenceStillCurrent(row) == nil {
		t.Fatal("legacy AI answer allowed to retry without evidence")
	}
	row.ReplyKind = models.ChatReplyKindAutomation
	if err := retryEvidenceStillCurrent(row); err != nil {
		t.Fatal("configured automation lost retries", err)
	}
}

func TestGreetingRecognizesPreloggedFirstBurstOnly(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}); err != nil {
		t.Fatal(err)
	}
	const sender = "6281234500096"
	if !isNewContact(1, sender) {
		t.Fatal("new customer considered known")
	}
	if !persistCustomerMessage(1, sender, pendingPart{Text: "Halo", ID: "first-message", Timestamp: time.Now()}) {
		t.Fatal("incoming not persisted")
	}
	if !isNewContact(1, sender, "first-message", "second-in-burst") {
		t.Fatal("prelogged first message missed greeting")
	}
	if isNewContact(1, sender, "later-message") {
		t.Fatal("later burst repeats greeting")
	}
}

func TestAutomaticButtonReceiptDoesNotCreateHumanTakeover(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}, &models.HandoffNotification{}, &models.FollowUpNotificationDelivery{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&models.Agent{}).Where("id = ?", 1).Update("ai_enabled", true).Error; err != nil {
		t.Fatal(err)
	}
	const sender = "6281234500099"
	contact := models.Contact{AgentID: 1, Number: sender}
	if err := db.Create(&contact).Error; err != nil {
		t.Fatal(err)
	}
	// The automatic button sender now returns its allocated ID even on timeout.
	persistAutomaticReplyPart(1, sender, "Pilih tindak lanjut", "automatic-button-id", 0, services.ErrWASendTimeout)
	OnWAOwnMessage(1, types.NewJID(sender, types.DefaultUserServer), services.IncomingMessage{WAMsgID: "automatic-button-id", Text: "Pilih tindak lanjut", Timestamp: time.Now()})
	if err := db.First(&contact, contact.ID).Error; err != nil {
		t.Fatal(err)
	}
	var humans int64
	if err := db.Model(&models.ChatHistory{}).Where("agent_id = ? AND sender = ? AND from_human = ?", 1, sender, true).Count(&humans).Error; err != nil {
		t.Fatal(err)
	}
	if contact.ManualPauseUntil != nil || humans != 0 {
		t.Fatal("automatic echo caused operator takeover")
	}
}
