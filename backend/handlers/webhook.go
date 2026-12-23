// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"strings"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"go.mau.fi/whatsmeow/types"
)

type webhookInteractive struct {
	ActionID string `json:"action_id"`
}

type webhookAdReferral struct {
	SourceApp string `json:"source_app,omitempty"`
	SourceID  string `json:"source_id,omitempty"`
	AdTitle   string `json:"ad_title,omitempty"`
}

type webhookMediaMeta struct {
	Filename     string `json:"filename,omitempty"`
	Mimetype     string `json:"mimetype,omitempty"`
	DownloadPath string `json:"download_path,omitempty"`
}

// webhookPayload = bentuk JSON yang dikirim ke URL webhook tenant saat ada pesan masuk.
type webhookPayload struct {
	Event            string                       `json:"event"` // "message.received" | "group.message"
	AgentID          uint                         `json:"agent_id"`
	Number           string                       `json:"number"` // nomor kita (agent/CS)
	From             string                       `json:"from"`   // nomor pengirim atau JID grup
	ChatJID          string                       `json:"chat_jid,omitempty"`
	IsGroup          bool                         `json:"is_group,omitempty"`
	Participant      string                       `json:"participant,omitempty"`
	ParticipantName  string                       `json:"participant_name,omitempty"`
	Name             string                       `json:"name"`       // nama profil pengirim
	Type             string                       `json:"type"`       // text | image | document | audio | video | sticker | location | poll | order | contact
	Text             string                       `json:"text"`       // teks / caption
	MediaType        string                       `json:"media_type"` // "" untuk teks
	MessageID        string                       `json:"message_id"` // ID pesan WhatsApp
	ReplyTo          string                       `json:"reply_to,omitempty"`
	ReplyText        string                       `json:"reply_text,omitempty"`
	Forwarded        bool                         `json:"forwarded,omitempty"`
	MentionsEveryone bool                         `json:"mentions_everyone,omitempty"`
	InteractiveReply *webhookInteractive          `json:"interactive_reply,omitempty"`
	Location         *services.IncomingLocation   `json:"location,omitempty"`
	Order            *services.IncomingOrder      `json:"order,omitempty"`
	Poll             *services.InboxPoll          `json:"poll,omitempty"`
	AdReferral       *webhookAdReferral           `json:"ad_referral,omitempty"`
	Conversion       *services.IncomingConversion `json:"conversion,omitempty"`
	Media            *webhookMediaMeta            `json:"media,omitempty"`
	Timestamp        int64                        `json:"timestamp"` // unix detik
}

type imageAnalysisWebhookPayload struct {
	Event      string  `json:"event"` // "image.analyzed"
	AgentID    uint    `json:"agent_id"`
	Number     string  `json:"number"`
	From       string  `json:"from"`
	Name       string  `json:"name"`
	MessageID  string  `json:"message_id"`
	Status     string  `json:"status"`
	Analysis   string  `json:"analysis"`
	Answer     string  `json:"answer,omitempty"`
	ProductID  uint    `json:"product_id,omitempty"`
	Confidence float64 `json:"confidence"`
	NeedsHuman bool    `json:"needs_human"`
	Model      string  `json:"model"`
	Timestamp  int64   `json:"timestamp"`
}

var webhookClient = &http.Client{
	Timeout:   10 * time.Second,
	Transport: services.PublicHTTPTransport(10 * time.Second),
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		// A signed event is meant for the configured origin. A GET redirect
		// also cannot be treated as confirmation that the body was accepted.
		if len(via) == 0 || len(via) >= 5 || req.Method != http.MethodPost ||
			req.URL.Host != via[0].URL.Host || req.URL.Scheme != via[0].URL.Scheme || checkRemoteURL(req.URL) != nil {
			return http.ErrUseLastResponse
		}
		return nil
	},
}

func downloadableMediaType(mtype string) bool {
	switch mtype {
	case "image", "video", "audio", "document", "sticker":
		return true
	default:
		return false
	}
}

func buildWebhookMedia(mtype, filename, mimetype, msgID string) *webhookMediaMeta {
	if !downloadableMediaType(mtype) {
		return nil
	}
	meta := &webhookMediaMeta{
		Filename: strings.TrimSpace(filename),
		Mimetype: strings.TrimSpace(mimetype),
	}
	if strings.TrimSpace(msgID) != "" {
		meta.DownloadPath = "/api/v1/messages/" + strings.TrimSpace(msgID) + "/media"
	}
	if meta.Filename == "" && meta.Mimetype == "" && meta.DownloadPath == "" {
		return nil
	}
	return meta
}

// Persist the event before returning from the WA callback. Give the media
// pipeline time to publish the downloadable copy without holding WA traffic.
func dispatchIncomingWebhook(agentID uint, sender types.JID, in services.IncomingMessage) {
	from, name, text, mtype, msgID := sender.User, in.PushName, in.Text, in.MediaType, in.WAMsgID
	delay := time.Duration(0)
	if downloadableMediaType(mtype) && msgID != "" {
		delay = 2 * time.Second
	}
	a, ok := webhookTarget(agentID, "message.received")
	if !ok {
		return
	}
	typ := "text"
	if mtype != "" {
		typ = mtype
	}
	payload := webhookPayload{
		Event:            "message.received",
		AgentID:          a.ID,
		Number:           a.Number,
		From:             from,
		ChatJID:          sender.ToNonAD().String(),
		Name:             name,
		Type:             typ,
		Text:             text,
		MediaType:        mtype,
		MessageID:        msgID,
		ReplyTo:          in.ReplyTo,
		ReplyText:        in.ReplyText,
		Forwarded:        in.Forwarded,
		MentionsEveryone: in.MentionsEveryone,
		Location:         in.Location,
		Order:            in.Order,
		Conversion:       in.Conversion,
		Media:            buildWebhookMedia(mtype, in.FileName, in.Mimetype, msgID),
		Timestamp:        time.Now().Unix(),
	}
	if strings.TrimSpace(in.ActionID) != "" {
		payload.InteractiveReply = &webhookInteractive{ActionID: strings.TrimSpace(in.ActionID)}
	}
	if in.AdReferral != nil {
		payload.AdReferral = &webhookAdReferral{
			SourceApp: in.AdReferral.SourceApp,
			SourceID:  in.AdReferral.SourceID,
			AdTitle:   in.AdReferral.AdTitle,
		}
	}
	if in.PollJSON != "" {
		var poll services.InboxPoll
		if json.Unmarshal([]byte(in.PollJSON), &poll) == nil && poll.Question != "" {
			payload.Poll = &poll
		}
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return
	}
	queueWebhook(a, "message.received", body, delay)
}

func dispatchGroupMessageWebhook(agentID uint, m services.GroupMessageMeta) {
	a, ok := webhookTarget(agentID, "group.message")
	if !ok {
		return
	}
	typ := "text"
	if m.MediaType != "" {
		typ = m.MediaType
	}
	participant := strings.TrimSpace(m.SenderPN)
	if participant == "" {
		participant = strings.TrimSpace(m.SenderJID)
	}
	payload := webhookPayload{
		Event:            "group.message",
		AgentID:          a.ID,
		Number:           a.Number,
		From:             m.GroupJID,
		ChatJID:          m.GroupJID,
		IsGroup:          true,
		Participant:      participant,
		ParticipantName:  strings.TrimSpace(m.SenderName),
		Name:             strings.TrimSpace(m.SenderName),
		Type:             typ,
		Text:             strings.TrimSpace(m.Text),
		MediaType:        m.MediaType,
		MessageID:        m.MessageID,
		ReplyTo:          m.ReplyTo,
		ReplyText:        m.ReplyText,
		Forwarded:        m.Forwarded,
		MentionsEveryone: m.MentionsEveryone,
		Location:         m.Location,
		Order:            m.Order,
		Media:            buildWebhookMedia(m.MediaType, m.FileName, m.Mimetype, m.MessageID),
		Timestamp:        time.Now().Unix(),
	}
	if !m.Timestamp.IsZero() {
		payload.Timestamp = m.Timestamp.Unix()
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return
	}
	queueWebhook(a, "group.message", body, 0)
}

func dispatchReactionWebhook(agentID uint, update services.MessageReactionUpdate) {
	a, ok := webhookTarget(agentID, "message.reaction")
	if !ok {
		return
	}
	at := time.Now().Unix()
	if !update.Timestamp.IsZero() {
		at = update.Timestamp.Unix()
	}
	reactor := strings.TrimSpace(update.Reactor)
	if update.Mine {
		reactor = a.Number
	}
	body, err := json.Marshal(struct {
		Event       string `json:"event"`
		AgentID     uint   `json:"agent_id"`
		Number      string `json:"number"`
		Chat        string `json:"chat"`
		IsGroup     bool   `json:"is_group,omitempty"`
		MessageID   string `json:"message_id"`
		Reactor     string `json:"reactor"`
		ReactorName string `json:"reactor_name,omitempty"`
		Emoji       string `json:"emoji"`
		Removed     bool   `json:"removed,omitempty"`
		FromMe      bool   `json:"from_me,omitempty"`
		Timestamp   int64  `json:"timestamp"`
	}{
		Event:       "message.reaction",
		AgentID:     a.ID,
		Number:      a.Number,
		Chat:        services.NormalizeInboxSender(update.Sender),
		IsGroup:     services.IsGroupJID(update.Sender),
		MessageID:   strings.TrimSpace(update.WAMsgID),
		Reactor:     reactor,
		ReactorName: strings.TrimSpace(update.ReactorName),
		Emoji:       strings.TrimSpace(update.Emoji),
		Removed:     strings.TrimSpace(update.Emoji) == "",
		FromMe:      update.Mine,
		Timestamp:   at,
	})
	if err == nil {
		queueWebhook(a, "message.reaction", body, 0)
	}
}

func dispatchRevokeWebhook(agentID uint, sender, messageID string) {
	a, ok := webhookTarget(agentID, "message.revoked")
	if !ok {
		return
	}
	chat := services.NormalizeInboxSender(sender)
	body, err := json.Marshal(struct {
		Event     string `json:"event"`
		AgentID   uint   `json:"agent_id"`
		Number    string `json:"number"`
		Chat      string `json:"chat"`
		IsGroup   bool   `json:"is_group,omitempty"`
		MessageID string `json:"message_id"`
		Timestamp int64  `json:"timestamp"`
	}{
		Event:     "message.revoked",
		AgentID:   a.ID,
		Number:    a.Number,
		Chat:      chat,
		IsGroup:   services.IsGroupJID(chat),
		MessageID: strings.TrimSpace(messageID),
		Timestamp: time.Now().Unix(),
	})
	if err == nil {
		queueWebhook(a, "message.revoked", body, 0)
	}
}

func dispatchEditWebhook(agentID uint, m services.MessageEdit) {
	a, ok := webhookTarget(agentID, "message.edited")
	if !ok {
		return
	}
	at := time.Now().Unix()
	if !m.At.IsZero() {
		at = m.At.Unix()
	}
	chat := services.NormalizeInboxSender(m.Sender)
	body, err := json.Marshal(struct {
		Event       string `json:"event"`
		AgentID     uint   `json:"agent_id"`
		Number      string `json:"number"`
		Chat        string `json:"chat"`
		IsGroup     bool   `json:"is_group,omitempty"`
		MessageID   string `json:"message_id"`
		Text        string `json:"text"`
		Participant string `json:"participant,omitempty"`
		FromMe      bool   `json:"from_me,omitempty"`
		Timestamp   int64  `json:"timestamp"`
	}{
		Event:       "message.edited",
		AgentID:     a.ID,
		Number:      a.Number,
		Chat:        chat,
		IsGroup:     services.IsGroupJID(chat),
		MessageID:   strings.TrimSpace(m.ID),
		Text:        m.Text,
		Participant: strings.TrimSpace(m.Participant),
		FromMe:      m.FromMe,
		Timestamp:   at,
	})
	if err == nil {
		queueWebhook(a, "message.edited", body, 0)
	}
}

func dispatchPollVoteWebhook(agentID uint, v services.PollVote, question string, selected []string) {
	a, ok := webhookTarget(agentID, "poll.vote")
	if !ok {
		return
	}
	at := time.Now().Unix()
	if v.At > 0 {
		at = v.At / 1000
	}
	chat := services.NormalizeInboxSender(v.Sender)
	if selected == nil {
		selected = []string{}
	}
	body, err := json.Marshal(struct {
		Event           string   `json:"event"`
		AgentID         uint     `json:"agent_id"`
		Number          string   `json:"number"`
		Chat            string   `json:"chat"`
		IsGroup         bool     `json:"is_group,omitempty"`
		PollID          string   `json:"poll_id"`
		Question        string   `json:"question,omitempty"`
		Voter           string   `json:"voter"`
		SelectedOptions []string `json:"selected_options"`
		Timestamp       int64    `json:"timestamp"`
	}{
		Event:           "poll.vote",
		AgentID:         a.ID,
		Number:          a.Number,
		Chat:            chat,
		IsGroup:         services.IsGroupJID(chat),
		PollID:          v.ID,
		Question:        question,
		Voter:           v.Voter,
		SelectedOptions: selected,
		Timestamp:       at,
	})
	if err == nil {
		queueWebhook(a, "poll.vote", body, 0)
	}
}

func dispatchCallOfferWebhook(agentID uint, call services.InboxCall) {
	a, ok := webhookTarget(agentID, "call.offer")
	if !ok {
		return
	}
	at := time.Now().Unix()
	if !call.At.IsZero() {
		at = call.At.Unix()
	}
	media := call.Media
	if media == "" {
		media = "voice"
	}
	body, err := json.Marshal(struct {
		Event     string `json:"event"`
		AgentID   uint   `json:"agent_id"`
		Number    string `json:"number"`
		CallID    string `json:"call_id"`
		From      string `json:"from"`
		Media     string `json:"media"`
		Timestamp int64  `json:"timestamp"`
	}{
		Event:     "call.offer",
		AgentID:   a.ID,
		Number:    a.Number,
		CallID:    call.CallID,
		From:      call.Sender,
		Media:     media,
		Timestamp: at,
	})
	if err == nil {
		queueWebhook(a, "call.offer", body, 0)
	}
}

func dispatchGroupParticipantsWebhook(agentID uint, e services.GroupUpdate) {
	if len(e.ParticipantChanges) == 0 {
		return
	}
	a, ok := webhookTarget(agentID, "group.participants")
	if !ok {
		return
	}
	at := time.Now().Unix()
	if !e.At.IsZero() {
		at = e.At.Unix()
	}
	body, err := json.Marshal(struct {
		Event     string                            `json:"event"`
		AgentID   uint                              `json:"agent_id"`
		Number    string                            `json:"number"`
		GroupJID  string                            `json:"group_jid"`
		Actor     string                            `json:"actor,omitempty"`
		Changes   []services.GroupParticipantChange `json:"changes"`
		Summary   string                            `json:"summary,omitempty"`
		Timestamp int64                             `json:"timestamp"`
	}{
		Event:     "group.participants",
		AgentID:   a.ID,
		Number:    a.Number,
		GroupJID:  e.Group,
		Actor:     e.Actor,
		Changes:   e.ParticipantChanges,
		Summary:   e.Text,
		Timestamp: at,
	})
	if err == nil {
		queueWebhook(a, "group.participants", body, 0)
	}
}

func dispatchImageAnalysisWebhook(agentID uint, sender types.JID, in services.IncomingMessage, analysis, status, model string, confidence float64, needsHuman bool, answer string, productID uint) {
	from, name, messageID := sender.User, in.PushName, in.WAMsgID

	agent, ok := webhookTarget(agentID, "image.analyzed")
	if !ok {
		return
	}
	body, err := json.Marshal(imageAnalysisWebhookPayload{
		Event: "image.analyzed", AgentID: agent.ID, Number: agent.Number,
		From: from, Name: name, MessageID: messageID, Status: status,
		Analysis: analysis, Answer: answer, ProductID: productID,
		Confidence: confidence, NeedsHuman: needsHuman, Model: model, Timestamp: time.Now().Unix(),
	})
	if err == nil {
		queueWebhook(agent, "image.analyzed", body, 0)
	}
}

func dispatchStoredImageAnalysisWebhook(agentID uint, row models.ChatHistory, name, status string, result services.VisionAnalysisResult, needsHuman bool) {
	in := services.IncomingMessage{PushName: name, WAMsgID: row.WAMsgID}
	dispatchImageAnalysisWebhook(agentID, types.NewJID(row.Sender, types.DefaultUserServer), in,
		result.Analysis, status, result.Model, result.Confidence, needsHuman, result.Answer, result.ProductID)
}

// webhookStatusPayload = event "message.status" (delivered/read/played) untuk pesan keluar.
type webhookStatusPayload struct {
	Event      string   `json:"event"` // "message.status"
	AgentID    uint     `json:"agent_id"`
	Number     string   `json:"number"`      // nomor kita (agent/CS)
	To         string   `json:"to"`          // nomor penerima yang menerima/membaca
	Status     string   `json:"status"`      // delivered | read | played
	MessageIDs []string `json:"message_ids"` // ID pesan yang berubah status
	Timestamp  int64    `json:"timestamp"`
}

// OnWAReceipt menyimpan receipt untuk indikator Inbox, lalu mengirim webhook bila diset.
func OnWAReceipt(agentID uint, m services.ReceiptMeta) {
	if receiptRank(m.Status) == 0 {
		return
	}
	if m.Group != "" {
		// Group events never advance the DM, campaign or webhook delivery state.
		if services.IsGroupJID(m.Group) && m.Participant != "" {
			saveReceiptTimes(agentID, m)
		}
		return
	}
	for _, id := range m.MessageIDs {
		rememberReceipt(agentID, id, m.Status)
	}

	if len(m.MessageIDs) > 0 {
		if err := gateway.Receipt(database.DB, agentID, services.WA(agentID).Account(), m.MessageIDs, m.Status); err != nil {
			log.Printf("Gagal memperbarui status gateway agent=%d: %v", agentID, err)
		}
		reconcileFollowUpReceipts(agentID, m.MessageIDs)
		saveReceiptTimes(agentID, m)
		if err := applyDeliveryReceipt(agentID, m.MessageIDs, m.Status); err != nil {
			log.Printf("Gagal menyimpan receipt WhatsApp agent=%d status=%s: %v", agentID, m.Status, err)
		} else {
			// Sertakan ID agar frontend dapat mengenali receipt untuk pesan yang
			// baru saja dimasukkan langsung ke cache. Recipient receipt dapat berupa
			// LID yang berbeda dari nomor chat, sehingga sender saja tidak cukup.
			var rows []models.ChatHistory
			database.DB.Select("wa_msg_id", "sender").Where("agent_id = ? AND wa_msg_id IN ?", agentID, m.MessageIDs).Find(&rows)
			senders := make(map[string]string, len(rows))
			for _, row := range rows {
				senders[row.WAMsgID] = row.Sender
			}
			for _, messageID := range m.MessageIDs {
				// An empty sender refreshes the selected thread if its row has not arrived yet.
				inboxEvents.publish(agentID, senders[messageID], "receipt", messageID)
			}
		}
	}

	a, ok := webhookTarget(agentID, "message.status")
	if !ok {
		return
	}
	body, err := json.Marshal(webhookStatusPayload{
		Event:      "message.status",
		AgentID:    a.ID,
		Number:     a.Number,
		To:         m.Recipient,
		Status:     m.Status,
		MessageIDs: m.MessageIDs,
		Timestamp:  m.Timestamp,
	})
	if err != nil {
		return
	}
	queueWebhook(a, "message.status", body, 0)
}

func newSignedWebhookRequest(url, secret string, body io.Reader) (*http.Request, error) {
	payload, err := io.ReadAll(body)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequest("POST", url, bytes.NewReader(payload))
	if err != nil {
		return nil, err
	}
	if err := checkRemoteURL(req.URL); err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "ChatLoop-Webhook/1")
	if secret != "" {
		mac := hmac.New(sha256.New, []byte(secret))
		mac.Write(payload)
		req.Header.Set("X-Signature", "sha256="+hex.EncodeToString(mac.Sum(nil)))
	}
	return req, nil
}
