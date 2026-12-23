// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"log"
	"strings"
	"time"

	waHistorySync "go.mau.fi/whatsmeow/proto/waHistorySync"
	"go.mau.fi/whatsmeow/proto/waWeb"
	"go.mau.fi/whatsmeow/types"
)

// PSA announcements use the literal user 0, not an Indonesian phone number.
func IsWhatsAppServiceSender(sender string) bool {
	sender = NormalizeInboxSender(sender)
	return sender == "0" || sender == types.OfficialBusinessJID.User
}

func WhatsAppServiceName(sender string) string {
	if IsWhatsAppServiceSender(sender) {
		return "WhatsApp Business"
	}
	return ""
}

func historyConversationName(conv *waHistorySync.Conversation, sender string) string {
	if !IsGroupJID(sender) && !IsWhatsAppServiceSender(sender) {
		return ""
	}
	for _, name := range []string{conv.GetName(), conv.GetDisplayName(), WhatsAppServiceName(sender)} {
		if name = strings.TrimSpace(name); name != "" {
			return name
		}
	}
	return ""
}

// Some chats (especially groups containing only system activities) omit
// lastMsgTimestamp. Preserve the newest real WhatsApp activity from the snapshot.
func historyConversationTime(conv *waHistorySync.Conversation) time.Time {
	var latest time.Time
	accept := func(raw uint64) {
		at := time.Unix(int64(raw), 0)
		if at.Year() >= 2020 && !at.After(time.Now().Add(24*time.Hour)) && at.After(latest) {
			latest = at
		}
	}
	accept(conv.GetLastMsgTimestamp())
	accept(conv.GetConversationTimestamp())
	for _, msg := range conv.GetMessages() {
		accept(msg.GetMessage().GetMessageTimestamp())
	}
	return latest
}

func (w *waInstance) rememberInboxGroup(group *types.GroupInfo) {
	w.recordInboxGroup(group, nil)
}

func (w *waInstance) recordInboxGroup(group *types.GroupInfo, addedBy *string) {
	if group == nil || group.JID.Server != types.GroupServer || group.JID.User == "" {
		return
	}
	sender := group.JID.String()
	name := strings.TrimSpace(group.Name)
	w.groupNamesMu.Lock()
	if w.groupNames == nil {
		w.groupNames = make(map[string]string)
	}
	if name != "" {
		w.groupNames[sender] = name
	}
	w.groupNamesMu.Unlock()
	if onHistoryChatState != nil {
		onHistoryChatState(w.agentID, []HistoryChatState{{Sender: sender, Name: name, Timestamp: group.GroupCreated, MetadataOnly: true, GroupAddedBy: addedBy}})
	}
}

func (w *waInstance) refreshInboxGroups() {
	for attempt := 0; attempt < 3; attempt++ {
		if !w.IsConnected() {
			return
		}
		if _, err := w.GetGroups(); err == nil {
			return
		} else {
			log.Printf("WA agent %d: daftar grup belum tersinkron (percobaan %d): %v", w.agentID, attempt+1, err)
		}
		if attempt < 2 {
			time.Sleep(time.Duration(attempt+1) * 3 * time.Second)
		}
	}
}

// Import visible timeline activities; encryption/key distribution and unknown
// protocol stubs remain excluded. These rows never enter the reply pipeline.
func historicalSystemActivity(msg *waWeb.WebMessageInfo, sender string) (HistoricalMessage, bool) {
	if msg == nil || msg.GetKey().GetID() == "" || msg.GetMessageTimestamp() == 0 {
		return HistoricalMessage{}, false
	}
	text := ""
	actor := "Seseorang"
	if msg.GetKey().GetFromMe() {
		actor = "Anda"
	} else if strings.TrimSpace(msg.GetPushName()) != "" {
		actor = strings.TrimSpace(msg.GetPushName())
	}
	params := msg.GetMessageStubParameters()
	switch msg.GetMessageStubType() {
	case waWeb.WebMessageInfo_GROUP_CREATE:
		if !IsGroupJID(sender) {
			return HistoricalMessage{}, false
		}
		text = actor + " membuat grup"
		if len(params) > 0 && strings.TrimSpace(params[0]) != "" {
			text += " \"" + strings.TrimSpace(params[0]) + "\""
		}
	case waWeb.WebMessageInfo_GROUP_CHANGE_SUBJECT:
		if !IsGroupJID(sender) {
			return HistoricalMessage{}, false
		}
		text = actor + " mengubah nama grup"
		if len(params) > 0 && strings.TrimSpace(params[0]) != "" {
			text += " menjadi \"" + strings.TrimSpace(params[0]) + "\""
		}
	case waWeb.WebMessageInfo_BIZ_PRIVACY_MODE_INIT_FB, waWeb.WebMessageInfo_BIZ_PRIVACY_MODE_TO_FB:
		text = "Saat ini, bisnis ini menggunakan layanan Meta untuk mengelola chat ini."
	case waWeb.WebMessageInfo_BIZ_PRIVACY_MODE_INIT_BSP, waWeb.WebMessageInfo_BIZ_PRIVACY_MODE_TO_BSP:
		text = "Saat ini, bisnis ini menggunakan layanan pihak lain untuk mengelola chat ini."
	default:
		return HistoricalMessage{}, false
	}
	return HistoricalMessage{Sender: sender, Text: text, MediaType: "system", WAMsgID: msg.GetKey().GetID(),
		Timestamp: time.Unix(int64(msg.GetMessageTimestamp()), 0), ParticipantJID: msg.GetKey().GetParticipant()}, true
}
