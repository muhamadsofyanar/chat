// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"wa-assistant/backend/config"
	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm/clause"
)

type apiInteractiveReq struct {
	Kind    string                 `json:"kind"`
	Body    string                 `json:"body"`
	Footer  string                 `json:"footer"`
	Label   string                 `json:"label"`
	Value   string                 `json:"value"`
	Buttons []services.ReplyButton `json:"buttons"`
	Choices []services.ListChoice  `json:"choices"`
}

type apiMessageReq struct {
	To            string                  `json:"to" form:"to"`
	Type          string                  `json:"type" form:"type"`
	Text          string                  `json:"text" form:"text"`
	Caption       string                  `json:"caption" form:"caption"`
	MediaURL      string                  `json:"media_url" form:"media_url"`
	Filename      string                  `json:"filename" form:"filename"`
	ReplyTo       string                  `json:"reply_to" form:"reply_to"`
	ContactName   string                  `json:"contact_name" form:"contact_name"`
	ContactNumber string                  `json:"contact_number" form:"contact_number"`
	VoiceNote     bool                    `json:"voice_note" form:"voice_note"`
	AudioSeconds  uint32                  `json:"audio_seconds" form:"audio_seconds"`
	ViewOnce      bool                    `json:"view_once" form:"view_once"`
	LinkPreview   bool                    `json:"link_preview" form:"link_preview"`
	Mentions      []string                `json:"mentions"`
	Location      *services.InboxLocation `json:"location"`
	Poll          *services.InboxPoll     `json:"poll"`
	Interactive   *apiInteractiveReq      `json:"interactive"`
}

func normalizeAPIMentions(raw []string) ([]string, error) {
	if len(raw) > 100 {
		return nil, errors.New("Maksimal 100 mention per pesan.")
	}
	seen := make(map[string]bool, len(raw))
	out := make([]string, 0, len(raw))
	for _, item := range raw {
		v := strings.TrimSpace(item)
		if v == "" {
			return nil, errors.New("Daftar mentions tidak boleh berisi nilai kosong.")
		}
		var jid string
		if strings.Contains(v, "@") {
			user, server, ok := strings.Cut(v, "@")
			if !ok || user == "" || (server != "s.whatsapp.net" && server != "lid") || strings.Trim(user, "0123456789") != "" {
				return nil, errors.New("Format JID pada mentions tidak valid.")
			}
			jid = user + "@" + server
		} else {
			num := services.NormalizePhone(v)
			if ok, _ := services.ValidatePhoneForWA(num); !ok {
				return nil, errors.New("Nomor pada mentions tidak valid.")
			}
			jid = num + "@s.whatsapp.net"
		}
		if !seen[jid] {
			seen[jid] = true
			out = append(out, jid)
		}
	}
	return out, nil
}

func validateAPIInteractive(in *apiInteractiveReq) error {
	if in == nil {
		return errors.New("Field 'interactive' wajib diisi.")
	}
	in.Kind = strings.ToLower(strings.TrimSpace(in.Kind))
	in.Body = strings.TrimSpace(in.Body)
	in.Footer = strings.TrimSpace(in.Footer)
	in.Label = strings.TrimSpace(in.Label)
	in.Value = strings.TrimSpace(in.Value)
	if in.Body == "" {
		return errors.New("Field 'interactive.body' wajib diisi.")
	}
	switch in.Kind {
	case "buttons":
		if len(in.Buttons) < 1 || len(in.Buttons) > 3 {
			return errors.New("interactive.buttons harus berisi 1 sampai 3 tombol.")
		}
		seen := map[string]bool{}
		for i := range in.Buttons {
			in.Buttons[i].ID = strings.TrimSpace(in.Buttons[i].ID)
			in.Buttons[i].Text = strings.TrimSpace(in.Buttons[i].Text)
			if in.Buttons[i].ID == "" || in.Buttons[i].Text == "" || seen[in.Buttons[i].ID] {
				return errors.New("Setiap tombol wajib memiliki id unik dan text.")
			}
			seen[in.Buttons[i].ID] = true
		}
	case "choices":
		if in.Label == "" || len(in.Choices) < 2 || len(in.Choices) > 10 {
			return errors.New("interactive.choices memerlukan label dan 2 sampai 10 pilihan.")
		}
		seen := map[string]bool{}
		for i := range in.Choices {
			in.Choices[i].ID = strings.TrimSpace(in.Choices[i].ID)
			in.Choices[i].Title = strings.TrimSpace(in.Choices[i].Title)
			if in.Choices[i].ID == "" || in.Choices[i].Title == "" || seen[in.Choices[i].ID] {
				return errors.New("Setiap pilihan wajib memiliki id unik dan title.")
			}
			seen[in.Choices[i].ID] = true
		}
	case "url":
		if in.Label == "" || (!strings.HasPrefix(in.Value, "https://") && !strings.HasPrefix(in.Value, "http://")) {
			return errors.New("interactive url memerlukan label dan value URL http/https.")
		}
	case "copy", "call":
		if in.Label == "" || in.Value == "" {
			return errors.New("interactive memerlukan label dan value.")
		}
	case "location":
	default:
		return errors.New("interactive.kind harus buttons, choices, url, copy, call, atau location.")
	}
	return nil
}

func mediaBytesLimit() int64 {
	mb := config.EnvInt("WA_MEDIA_MAX_MB", 16)
	if mb <= 0 {
		mb = 16
	}
	return int64(mb) << 20
}

func readAPIMessage(c *gin.Context, group string) (apiMessageReq, []byte, string, error) {
	var req apiMessageReq
	var data []byte
	var header string
	bad := func(message string) (apiMessageReq, []byte, string, error) {
		return apiMessageReq{}, nil, "", errors.New(message)
	}
	if c.ContentType() == "multipart/form-data" {
		form, err := c.MultipartForm()
		if err != nil || c.ShouldBind(&req) != nil {
			return bad("Formulir lampiran tidak valid.")
		}
		defer form.RemoveAll()
		if len(form.File) != 1 || len(form.File["file"]) != 1 || req.MediaURL != "" {
			return bad("Unggah satu file tanpa media_url.")
		}
		attachment := form.File["file"][0]
		if attachment.Size <= 0 || attachment.Size > mediaBytesLimit() {
			return bad("Ukuran file kosong atau melewati batas media.")
		}
		file, err := attachment.Open()
		if err != nil {
			return bad("File tidak dapat dibuka.")
		}
		defer file.Close()
		data, err = io.ReadAll(io.LimitReader(file, mediaBytesLimit()+1))
		if err != nil || len(data) == 0 || int64(len(data)) > mediaBytesLimit() {
			return bad("File tidak dapat dibaca atau terlalu besar.")
		}
		header = attachment.Header.Get("Content-Type")
		if req.Filename == "" {
			req.Filename = attachment.Filename
		}
	} else if c.ShouldBindJSON(&req) != nil {
		return bad("Body JSON tidak valid.")
	}
	if group != "" {
		req.To = services.NormalizeInboxSender(group)
		if !services.IsGroupJID(req.To) || req.To != group {
			return bad("JID grup tidak valid.")
		}
	} else {
		req.To = services.NormalizePhone(req.To)
		if ok, _ := services.ValidatePhoneForWA(req.To); !ok {
			return bad("Field 'to' harus nomor lengkap dengan kode negara.")
		}
	}
	req.Type = strings.ToLower(strings.TrimSpace(req.Type))
	if req.Type == "" {
		req.Type = "text"
	}
	req.ReplyTo = strings.TrimSpace(req.ReplyTo)
	req.MediaURL = strings.TrimSpace(req.MediaURL)
	if len(req.ReplyTo) > 64 {
		return bad("ID pesan balasan terlalu panjang.")
	}
	if req.Type != "audio" && (req.VoiceNote || req.AudioSeconds != 0) {
		return bad("voice_note dan audio_seconds hanya berlaku untuk audio.")
	}
	if req.AudioSeconds > 7200 {
		return bad("Durasi audio maksimal 7200 detik.")
	}
	if req.ViewOnce && req.Type != "image" && req.Type != "video" {
		return bad("view_once hanya berlaku untuk image dan video.")
	}
	if req.LinkPreview && req.Type != "text" {
		return bad("link_preview hanya berlaku untuk pesan teks.")
	}
	if len(req.Mentions) > 0 {
		if group == "" || req.Type != "text" {
			return bad("mentions hanya berlaku untuk pesan teks ke grup.")
		}
		normalized, err := normalizeAPIMentions(req.Mentions)
		if err != nil {
			return bad(err.Error())
		}
		req.Mentions = normalized
	}
	switch req.Type {
	case "text", "contact", "location", "poll", "interactive":
		if data != nil || req.MediaURL != "" {
			return bad("Pilih tipe pesan media untuk mengirim lampiran.")
		}
		switch req.Type {
		case "text":
			if strings.TrimSpace(req.Text) == "" {
				return bad("Field 'text' wajib diisi untuk pesan teks.")
			}
		case "contact":
			if group != "" || req.ReplyTo != "" {
				return bad("Kartu kontak hanya untuk pesan pribadi tanpa kutipan.")
			}
			req.ContactNumber = services.NormalizePhone(req.ContactNumber)
			if ok, _ := services.ValidatePhoneForWA(req.ContactNumber); !ok {
				return bad("Nomor kartu kontak tidak valid.")
			}
		case "location":
			if req.Location == nil {
				return bad("Field 'location' wajib diisi.")
			}
			if err := req.Location.Validate(); err != nil {
				return bad("Data lokasi tidak valid: " + err.Error())
			}
		case "poll":
			if req.Poll == nil {
				return bad("Field 'poll' wajib diisi.")
			}
			if err := req.Poll.Validate(); err != nil {
				return bad("Data polling tidak valid: " + err.Error())
			}
		case "interactive":
			if group != "" || req.ReplyTo != "" {
				return bad("Pesan interaktif hanya untuk pesan pribadi tanpa kutipan.")
			}
			if err := validateAPIInteractive(req.Interactive); err != nil {
				return bad(err.Error())
			}
		}
	case "image", "video", "document", "audio", "sticker":
		if data == nil && req.MediaURL == "" {
			return bad("Sertakan media_url atau unggah file.")
		}
		if req.Type == "audio" && (req.Caption != "" || req.Text != "") {
			return bad("Audio tidak mendukung caption.")
		}
		if req.Type == "sticker" && (req.Caption != "" || req.Text != "") {
			return bad("Stiker tidak mendukung caption.")
		}
		req.Filename = filepath.Base(strings.ReplaceAll(strings.TrimSpace(req.Filename), "\\", "/"))
		if req.Filename == "." || req.Filename == ".." || req.Filename == "/" {
			req.Filename = "file"
		}
		if strings.ContainsAny(req.Filename, "\r\n\x00") || len(req.Filename) > 240 {
			return bad("Nama file tidak valid.")
		}
	default:
		return bad("Tipe pesan tidak didukung.")
	}
	return req, data, header, nil
}

func (req apiMessageReq) outbound(ctx context.Context, data []byte, header string) (services.Outbound, error) {
	m := services.Outbound{
		To: req.To, Type: req.Type, Text: req.Text, ReplyTo: req.ReplyTo,
		ContactNumber: req.ContactNumber, ContactName: req.ContactName,
		Filename: req.Filename, ViewOnce: req.ViewOnce, Mentions: req.Mentions,
		Location: req.Location, Poll: req.Poll,
		Audio: services.AudioMediaOptions{VoiceNote: req.VoiceNote, Seconds: req.AudioSeconds},
	}
	if req.Type == "text" && req.LinkPreview {
		m.PreviewLink = services.FirstInboxLink(req.Text)
	}
	if req.Type == "interactive" && req.Interactive != nil {
		if req.Interactive.Kind == "buttons" {
			m.Type = "buttons"
			m.Text = req.Interactive.Body
			m.Footer = req.Interactive.Footer
			m.Buttons = req.Interactive.Buttons
		} else {
			m.Text = req.Interactive.Body
			m.Interactive = &services.InteractiveReply{
				Kind:    req.Interactive.Kind,
				Body:    req.Interactive.Body,
				Label:   req.Interactive.Label,
				Value:   req.Interactive.Value,
				Choices: req.Interactive.Choices,
			}
		}
		return m, nil
	}
	if req.MediaURL != "" {
		var err error
		data, header, err = fetchRemoteMedia(ctx, req.MediaURL)
		if err != nil {
			return m, errors.New("Gagal mengambil media. Periksa URL dan ukuran file.")
		}
	}
	if req.Type == "text" || req.Type == "contact" || req.Type == "location" || req.Type == "poll" {
		return m, nil
	}
	if len(data) == 0 {
		return m, errors.New("file kosong")
	}
	m.Bytes = data
	m.MIME = http.DetectContentType(data)
	if req.Caption != "" {
		m.Text = req.Caption
	}
	switch req.Type {
	case "image", "video":
		if !strings.HasPrefix(m.MIME, req.Type+"/") {
			return m, fmt.Errorf("isi file tidak sesuai dengan tipe %s", req.Type)
		}
	case "sticker":
		if err := services.ValidateSticker(data); err != nil {
			return m, err
		}
		m.MIME = "image/webp"
	case "audio":
		mime, valid, err := validateAudioUpload(req.Filename, header, data, req.VoiceNote)
		if err != nil {
			return m, err
		}
		if !valid {
			return m, errors.New("format audio belum didukung")
		}
		m.MIME = mime
	}
	return m, nil
}

type apiSendDevice interface {
	gateway.Device
	IsConnected() bool
	CheckOutbound(string, bool) error
}

func handleAPIMessage(c *gin.Context, group string) {
	handleAPIMessageUsing(c, group, services.WA(apiAgent(c).ID))
}

func handleAPIMessageUsing(c *gin.Context, group string, device apiSendDevice) {
	agent := apiAgent(c)
	req, data, header, err := readAPIMessage(c, group)
	if err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	key := strings.TrimSpace(c.GetHeader("Idempotency-Key"))
	var attachmentHash string
	if key != "" && data != nil {
		attachmentHash = gateway.Digest(data)
	}
	request, err := gateway.NewRequest(agent.ID, "messages", key,
		struct {
			Message  apiMessageReq
			FileHash string
		}{req, attachmentHash})
	if err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	s := gateway.Sender{DB: database.DB, Account: agentAccount(agent), AgentID: agent.ID, Device: device}
	// A replay does not depend on a live device or a still-valid download URL.
	if r, found, err := s.Lookup(request); found || err != nil {
		writeAPIResult(c, agent.ID, req, r, err)
		return
	}
	queued := strings.EqualFold(strings.TrimSpace(c.GetHeader("Prefer")), "respond-async")
	ttl := 900
	if queued {
		if key == "" {
			c.JSON(400, gin.H{"error": "Idempotency-Key diperlukan untuk antrean."})
			return
		}
		if agent.Number == "" || s.Account == "" || s.Account != normalizedWhatsAppAccount(agent.Number) {
			c.JSON(409, gin.H{"error": "Tautkan akun WhatsApp sebelum membuat antrean."})
			return
		}
		if raw := c.GetHeader("X-Queue-TTL-Seconds"); raw != "" {
			ttl, err = strconv.Atoi(raw)
			if err != nil || ttl < 1 || ttl > 3600 {
				c.JSON(400, gin.H{"error": "Masa antrean harus antara 1 dan 3600 detik."})
				return
			}
		}
	}
	if !queued && !device.IsConnected() {
		writeAPIResult(c, agent.ID, req, gateway.Result{}, services.ErrWAOffline)
		return
	}
	if err := device.CheckOutbound(req.To, false); err != nil {
		writeAPIResult(c, agent.ID, req, gateway.Result{}, err)
		return
	}
	m, err := req.outbound(c.Request.Context(), data, header)
	if err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	if queued {
		r, err := s.Enqueue(request, m, time.Duration(ttl)*time.Second)
		writeAPIResult(c, agent.ID, req, r, err)
		return
	}
	r, err := s.Send(c.Request.Context(), request, m)
	writeAPIResult(c, agent.ID, req, r, err)
}

func writeAPIResult(c *gin.Context, agentID uint, req apiMessageReq, r gateway.Result, err error) {
	if r.Status == "pending" && err == nil {
		if r.Replayed {
			c.Header("Idempotency-Replayed", "true")
		}
		c.Header("Preference-Applied", "respond-async")
		c.JSON(202, gin.H{"status": "pending", "message_id": r.MessageID, "type": req.Type, "to": req.To})
		return
	}
	recordAPIHistory(agentID, req, r)
	if writeGatewayError(c, agentID, r, err) {
		return
	}
	c.JSON(200, gin.H{"status": "sent", "to": req.To, "type": req.Type, "message_id": r.MessageID})
}

func writeGatewayError(c *gin.Context, agentID uint, r gateway.Result, err error) bool {
	if r.Replayed {
		c.Header("Idempotency-Replayed", "true")
	}
	if err == nil {
		return false
	}
	code, message := 502, "Pesan belum berhasil dikirim."
	switch {
	case r.Status == "cancelled":
		code, message = 409, "Pesan dalam antrean sudah dibatalkan."
	case r.Status == "expired":
		code, message = 409, "Masa tunggu pesan dalam antrean sudah habis."
	case errors.Is(err, gateway.ErrStore):
		log.Printf("Pencatatan pengiriman API agent=%d: %v", agentID, err)
		code, message = 503, gateway.ErrStore.Error()
	case errors.Is(err, gateway.ErrUnknown), errors.Is(err, gateway.ErrProcessing), errors.Is(err, gateway.ErrConflict), errors.Is(err, services.ErrWARestricted), errors.Is(err, services.ErrWAOffline):
		code, message = 409, err.Error()
		if errors.Is(err, gateway.ErrUnknown) {
			message = gateway.ErrUnknown.Error()
		}
	case errors.Is(err, gateway.ErrRejected):
		message = gateway.ErrRejected.Error()
	}
	body := gin.H{"error": message}
	if r.MessageID != "" {
		body["message_id"], body["status"] = r.MessageID, r.Status
	}
	c.JSON(code, body)
	return true
}

func recordAPIHistory(agentID uint, req apiMessageReq, r gateway.Result) {
	recordOutboundHistory(agentID, req, r, true)
}

func recordOutboundHistory(agentID uint, req apiMessageReq, r gateway.Result, fromHuman bool) {
	if !r.Replayed && r.MessageID != "" && (r.Status == "sent" || r.Status == "uncertain" || receiptRank(r.Status) > 0) {
		text := req.Text
		mediaType := ""
		pollJSON := ""
		switch req.Type {
		case "location":
			mediaType = "location"
			if req.Location != nil {
				text = req.Location.Text()
			}
		case "poll":
			mediaType = "poll"
			if req.Poll != nil {
				text = req.Poll.Text()
				pollJSON = req.Poll.JSON()
			}
		case "interactive":
			if req.Interactive != nil {
				text = req.Interactive.Body
			}
		case "image", "video", "document", "audio", "sticker":
			mediaType = req.Type
			if req.Caption != "" {
				text = req.Caption
			}
		}
		if strings.TrimSpace(text) == "" {
			text = "[" + req.Type + "]"
		}
		row := models.ChatHistory{
			AgentID: agentID, Sender: req.To, Reply: text, FromHuman: fromHuman,
			MediaType: mediaType, PollJSON: pollJSON,
			ReplyTo: req.ReplyTo, WAMsgID: r.MessageID, DeliveryStatus: r.Status,
		}
		if e := database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error; e != nil {
			log.Printf("Riwayat API agent=%d gagal disimpan: %v", agentID, e)
		} else {
			reconcileBufferedReceipt(agentID, r.MessageID)
			inboxEvents.publish(agentID, req.To, "message", r.MessageID)
		}
	}
}
