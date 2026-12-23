// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/jpeg"
	_ "image/png"
	"net/url"
	"regexp"
	"strings"
	"unicode"

	waE2E "go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
	"wa-assistant/backend/models"
)

// Like GOWA's ExtractExternalAdReply, read only the unwrapped message's
// ContextInfo. Never attribute the quoted message, text, or an ordinary URL.
func incomingAdReferral(event *events.Message) *models.AdReferral {
	if event == nil || event.Info.IsFromMe || event.Info.IsGroup ||
		IsWhatsAppServiceSender(event.Info.Chat.ToNonAD().String()) {
		return nil
	}
	switch event.Info.Chat.Server {
	case types.GroupServer, types.BroadcastServer, types.NewsletterServer:
		return nil
	}
	m := unwrapHistoryMessage(event.Message)
	if m == nil {
		return nil
	}
	for _, ci := range []*waE2E.ContextInfo{
		m.GetExtendedTextMessage().GetContextInfo(), m.GetImageMessage().GetContextInfo(),
		m.GetVideoMessage().GetContextInfo(), m.GetDocumentMessage().GetContextInfo(),
		m.GetAudioMessage().GetContextInfo(), m.GetStickerMessage().GetContextInfo(),
		m.GetLocationMessage().GetContextInfo(), m.GetLiveLocationMessage().GetContextInfo(),
		m.GetInteractiveResponseMessage().GetContextInfo(), m.GetListResponseMessage().GetContextInfo(),
		m.GetButtonsResponseMessage().GetContextInfo(), m.GetTemplateButtonReplyMessage().GetContextInfo(),
		m.GetContactMessage().GetContextInfo(), m.GetContactsArrayMessage().GetContextInfo(),
		m.GetInteractiveMessage().GetContextInfo(),
	} {
		if ci != nil {
			return extractAdReferral(ci)
		}
	}
	return nil
}

var adSourceID = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,96}$`)

func extractAdReferral(ci *waE2E.ContextInfo) *models.AdReferral {
	ad := ci.GetExternalAdReply()
	if ad == nil || ci.GetIsForwarded() || ci.GetForwardingScore() > 0 {
		return nil
	}
	kind := strings.ToLower(strings.TrimSpace(ad.GetSourceType()))
	// The proto default is CTWA even when adType is absent. Rich previews
	// and organic posts can also supply an ExternalAdReply.
	if kind != "" && kind != "ad" || ad.AdType != nil && ad.GetAdType() != waE2E.ContextInfo_ExternalAdReplyInfo_CTWA {
		return nil
	}
	id := strings.TrimSpace(ad.GetSourceID())
	if !adSourceID.MatchString(id) {
		id = ""
	}
	if kind != "ad" && ad.AdType == nil && strings.TrimSpace(ad.GetCtwaClid()) == "" &&
		!(ad.GetShowAdAttribution() && id != "") &&
		!strings.EqualFold(ci.GetEntryPointConversionSource(), "ctwa") {
		return nil
	}
	title := strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.Is(unicode.Bidi_Control, r) {
			return ' '
		}
		return r
	}, ad.GetTitle())
	title = strings.Join(strings.Fields(title), " ")
	if runes := []rune(title); len(runes) > 200 {
		title = string(runes[:199]) + "…"
	}
	return &models.AdReferral{
		SourceApp: adSourceApp(ad.GetSourceApp(), ci.GetEntryPointConversionApp()),
		SourceID:  id, AdTitle: title, Thumbnail: adThumbnail(ad),
	}
}

func adSourceApp(apps ...string) string {
	for _, app := range apps {
		switch strings.ToLower(strings.TrimSpace(app)) {
		case "facebook", "fb":
			return "facebook"
		case "instagram", "ig":
			return "instagram"
		case "whatsapp", "wa":
			return "whatsapp"
		}
	}
	return "unknown"
}

// Prefer a small, re-encoded preview without EXIF or other message
// metadata. Never ask the backend to fetch a URL supplied by a sender.
func adThumbnail(ad *waE2E.ContextInfo_ExternalAdReplyInfo) string {
	if thumb := inlineAdThumbnail(ad.GetThumbnail()); thumb != "" {
		return thumb
	}
	for _, raw := range []string{ad.GetThumbnailURL(), ad.GetOriginalImageURL()} {
		if len(raw) > 2048 || strings.ContainsAny(raw, "\\\r\n\t") {
			continue
		}
		u, err := url.Parse(raw)
		if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" || u.Opaque != "" {
			continue
		}
		host := strings.ToLower(u.Hostname())
		for _, cdn := range []string{"fbcdn.net", "cdninstagram.com", "whatsapp.net"} {
			if host == cdn || strings.HasSuffix(host, "."+cdn) {
				u.Fragment = ""
				return u.String()
			}
		}
	}
	return ""
}

func inlineAdThumbnail(data []byte) string {
	if len(data) == 0 || len(data) > 256<<10 {
		return ""
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || cfg.Width > 2048 || cfg.Height > 2048 ||
		cfg.Width*cfg.Height > 2<<20 || (format != "jpeg" && format != "png" && format != "webp") {
		return ""
	}
	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return ""
	}
	scale := max(160, cfg.Width, cfg.Height)
	dst := image.NewRGBA(image.Rect(0, 0, max(1, cfg.Width*160/scale), max(1, cfg.Height*160/scale)))
	// JPEG has no alpha channel. Use white behind transparent ad artwork.
	draw.Draw(dst, dst.Bounds(), image.White, image.Point{}, draw.Src)
	draw.ApproxBiLinear.Scale(dst, dst.Bounds(), src, src.Bounds(), draw.Over, nil)
	var out bytes.Buffer
	if jpeg.Encode(&out, dst, &jpeg.Options{Quality: 80}) != nil || out.Len() > 32<<10 {
		return ""
	}
	return "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(out.Bytes())
}
