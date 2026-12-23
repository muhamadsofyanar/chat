// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"net/url"
	"regexp"
	"strings"
	"time"

	wa "go.mau.fi/whatsmeow/proto/waE2E"
	"google.golang.org/protobuf/proto"
)

// Match the first visible link, skipping inline and fenced code and email addresses.
// Only the message itself can supply a destination, never arbitrary preview metadata.
var inboxLinkToken = regexp.MustCompile(`(?i)\x60{3}(?s:.*?)\x60{3}|\x60[^\x60\n]+\x60|` +
	`(?:^|[^\pL\pN_@./-])((?:https?://|www\.)[^\s<>"\x60]+|` +
	`(?:[a-z0-9][a-z0-9-]*\.)+(?:com|id|net|org|co|io|me|ly|be|gl|app|dev|shop|store|online|site|info|my|link|xyz)\b(?:[/?#][^\s<>"\x60]*)?)`)

func previewHref(link string) string {
	lower := strings.ToLower(link)
	if strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://") {
		return link
	}
	return "https://" + link
}

func FirstInboxLink(text string) string {
	for _, m := range inboxLinkToken.FindAllStringSubmatchIndex(text, -1) {
		start, end := m[2], m[3]
		if start < 0 || end-start > 2048 {
			continue
		}
		// Don't match part of a longer hostname with an unrecognised suffix.
		if end+1 < len(text) && (text[end] == '.' || text[end] == '-') && isLinkNameByte(text[end+1]) {
			continue
		}
		link := strings.TrimRight(text[start:end], ".,;:!?）】」』\"')]}")
		if start > 0 && strings.ContainsRune("*_~", rune(text[start-1])) {
			link = strings.TrimSuffix(link, text[start-1:start])
		}
		u, err := url.Parse(previewHref(link))
		if link != "" && !strings.Contains(link, "\\") && err == nil && previewAddress(u) {
			return link
		}
	}
	return ""
}

func isLinkNameByte(b byte) bool {
	return b >= '0' && b <= '9' || b >= 'A' && b <= 'Z' || b >= 'a' && b <= 'z' || b >= 128
}

// Keep reply context and the exact original text, including a bare domain.
// Preview retrieval is optional and must never prevent a normal text send.
func attachInboxLink(ctx context.Context, agentID uint, msg *wa.Message, link string) {
	if link == "" {
		return
	}
	raw := previewHref(link)
	ctx, cancel := context.WithTimeout(ctx, 2200*time.Millisecond)
	defer cancel()
	preview, err := InboxLinkPreview(ctx, agentID, raw)
	if err != nil {
		return
	}
	ext := msg.ExtendedTextMessage
	if ext == nil {
		ext = &wa.ExtendedTextMessage{Text: msg.Conversation}
		msg.ExtendedTextMessage = ext
		msg.Conversation = nil
	}
	ext.MatchedText = proto.String(link)
	ext.Title = proto.String(preview.Title)
	if preview.Description != "" {
		ext.Description = proto.String(preview.Description)
	}
	ext.PreviewType = wa.ExtendedTextMessage_NONE.Enum()
	ext.JPEGThumbnail = preview.thumbnail
}
