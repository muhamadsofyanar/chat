// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"errors"
	"go.mau.fi/whatsmeow"
	wa "go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm/clause"
	"log"
	"time"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

// A setting and an outgoing stanza are separate in whatsmeow. Mirror the
// setting by chat, then attach its lifetime to new content, never to a quoted
// stanza, a reaction, a revoke, a status, or a view-once wrapper.
func RecordInboxExpiry(agentID uint, sender string, seconds uint32, at int64) error {
	if at >= 1e12 {
		at = time.UnixMilli(at).Unix()
	}
	if agentID == 0 || sender == "" || IsWhatsAppServiceSender(sender) || at <= 0 || at > time.Now().Add(2*time.Minute).Unix() {
		return nil
	}
	if seconds != 0 && seconds != 86400 && seconds != 604800 && seconds != 7776000 {
		return nil
	}
	if database.DB == nil {
		return errors.New("database tidak tersedia")
	}
	db := database.DB
	row := models.InboxReadState{AgentID: agentID, Sender: sender}
	if err := db.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error; err != nil {
		return err
	}
	return db.Model(&models.InboxReadState{}).Where("agent_id=? AND sender=? AND COALESCE(expiry_changed_at,0)<=?", agentID, sender, at).Updates(map[string]any{"expiry_changed_at": at, "expiry_seconds": seconds}).Error
}
func (w *waInstance) observeExpiry(sender string, seconds uint32, at int64) {
	if err := RecordInboxExpiry(w.agentID, sender, seconds, at); err != nil {
		log.Printf("WA agent %d: gagal menyimpan durasi pesan sementara: %v", w.agentID, err)
	}
}

func setMessageLifetime(m *wa.Message, seconds uint32, at int64) {
	if m == nil || seconds == 0 || at <= 0 {
		return
	}
	if m.Conversation != nil {
		m.ExtendedTextMessage = &wa.ExtendedTextMessage{Text: m.Conversation}
		m.Conversation = nil
	}
	var info **wa.ContextInfo
	switch {
	case m.ExtendedTextMessage != nil:
		info = &m.ExtendedTextMessage.ContextInfo
	case m.ImageMessage != nil:
		info = &m.ImageMessage.ContextInfo
	case m.VideoMessage != nil:
		info = &m.VideoMessage.ContextInfo
	case m.AudioMessage != nil:
		info = &m.AudioMessage.ContextInfo
	case m.StickerMessage != nil:
		info = &m.StickerMessage.ContextInfo
	case m.DocumentMessage != nil:
		info = &m.DocumentMessage.ContextInfo
	case m.ContactMessage != nil:
		info = &m.ContactMessage.ContextInfo
	case m.LocationMessage != nil:
		info = &m.LocationMessage.ContextInfo
	case m.PollCreationMessage != nil:
		info = &m.PollCreationMessage.ContextInfo
	case m.PollCreationMessageV2 != nil:
		info = &m.PollCreationMessageV2.ContextInfo
	case m.PollCreationMessageV3 != nil:
		info = &m.PollCreationMessageV3.ContextInfo
	case m.ButtonsMessage != nil:
		info = &m.ButtonsMessage.ContextInfo
	case m.InteractiveMessage != nil:
		info = &m.InteractiveMessage.ContextInfo
	default:
		return
	}
	ci := &wa.ContextInfo{}
	if *info != nil {
		ci = proto.Clone(*info).(*wa.ContextInfo)
	}
	ci.Expiration = proto.Uint32(seconds)
	ci.EphemeralSettingTimestamp = proto.Int64(at)
	*info = ci
}
func (w *waInstance) sendChatPayload(ctx context.Context, client *whatsmeow.Client, to types.JID, m *wa.Message, extra ...whatsmeow.SendRequestExtra) (whatsmeow.SendResponse, error) {
	if database.DB != nil && w.agentID != 0 {
		sender := inboxPresenceSender(client, types.MessageSource{Chat: to})
		var state models.InboxReadState
		if sender != "" {
			err := database.DB.WithContext(ctx).Select("expiry_seconds", "expiry_changed_at").Where("agent_id=? AND sender=?", w.agentID, sender).Limit(1).Find(&state).Error
			if err != nil {
				return whatsmeow.SendResponse{}, errors.New("durasi pesan belum dapat diperiksa")
			}
			setMessageLifetime(m, state.ExpirySeconds, state.ExpiryChangedAt)
		}
	}
	return client.SendMessage(ctx, to, m, extra...)
}
