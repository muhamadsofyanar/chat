// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"go.mau.fi/whatsmeow"
	waProto "go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"
)

// A send error can occur after WhatsApp has accepted the message. Never retry
// such a status automatically; the operator must inspect WhatsApp first.
type StatusSendUncertainError struct{ Err error }

func (e *StatusSendUncertainError) Error() string {
	return "hasil pengiriman belum dapat dipastikan; periksa Status WhatsApp sebelum mengirim ulang"
}
func (e *StatusSendUncertainError) Unwrap() error { return e.Err }

type statusWAClient interface {
	IsConnected() bool
	Upload(context.Context, []byte, whatsmeow.MediaType) (whatsmeow.UploadResponse, error)
	SendMessage(context.Context, types.JID, *waProto.Message, ...whatsmeow.SendRequestExtra) (whatsmeow.SendResponse, error)
}

func (w *waInstance) PostStatus(text, mimetype string, media []byte) error {
	return w.PostStatusContext(context.Background(), text, mimetype, media)
}

func (w *waInstance) PostStatusContext(ctx context.Context, text, mimetype string, media []byte) error {
	w.mu.Lock()
	client := w.client
	w.mu.Unlock()
	if client == nil || !client.IsLoggedIn() {
		return fmt.Errorf("WhatsApp belum tersambung")
	}
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	return postStatusWithClient(ctx, client, text, mimetype, media)
}

func postStatusWithClient(ctx context.Context, client statusWAClient, text, mimetype string, media []byte) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if !client.IsConnected() {
		return fmt.Errorf("WhatsApp belum tersambung")
	}
	limit := StatusTextMaxChars
	if len(media) > 0 {
		limit = StatusCaptionMaxChars
	}
	if utf8.RuneCountInString(text) > limit {
		return fmt.Errorf("teks maksimal %d karakter", limit)
	}
	var msg *waProto.Message
	if len(media) == 0 {
		if mimetype != "" {
			return fmt.Errorf("lampiran status tidak tersedia; unggah ulang media")
		}
		if strings.TrimSpace(text) == "" {
			return fmt.Errorf("status tidak boleh kosong")
		}
		msg = &waProto.Message{ExtendedTextMessage: &waProto.ExtendedTextMessage{
			Text: proto.String(text), TextArgb: proto.Uint32(0xFFFFFFFF), BackgroundArgb: proto.Uint32(0xFF128C7E),
			Font: waProto.ExtendedTextMessage_SYSTEM.Enum(),
		}}
		if link := firstStatusLink(text); link != "" {
			msg.ExtendedTextMessage.MatchedText = proto.String(link)
		}
	} else {
		info, err := InspectStatusMedia(media)
		if err != nil {
			return err
		}
		if mimetype != "" && mimetype != info.Mimetype {
			return fmt.Errorf("jenis lampiran tidak sesuai isinya; unggah ulang media")
		}
		kind := whatsmeow.MediaImage
		if info.Kind == "video" {
			kind = whatsmeow.MediaVideo
		}
		uploadStarted := time.Now()
		up, err := client.Upload(ctx, media, kind)
		log.Printf("[status-story] tahap=upload durasi_ms=%d berhasil=%t error_type=%T", time.Since(uploadStarted).Milliseconds(), err == nil, err)
		if err != nil {
			if ctx.Err() != nil {
				return fmt.Errorf("unggah media status melewati batas waktu atau dibatalkan; belum dikirim: %w", ctx.Err())
			}
			return fmt.Errorf("unggah media status gagal; belum dikirim: %w", err)
		}
		if info.Kind == "video" {
			msg = &waProto.Message{VideoMessage: &waProto.VideoMessage{
				Caption: proto.String(text), Mimetype: proto.String(info.Mimetype), Seconds: proto.Uint32(info.Seconds),
				Width: proto.Uint32(info.Width), Height: proto.Uint32(info.Height),
				URL: proto.String(up.URL), DirectPath: proto.String(up.DirectPath), MediaKey: up.MediaKey,
				FileEncSHA256: up.FileEncSHA256, FileSHA256: up.FileSHA256, FileLength: proto.Uint64(up.FileLength),
			}}
		} else {
			msg = &waProto.Message{ImageMessage: &waProto.ImageMessage{
				Caption: proto.String(text), Mimetype: proto.String(info.Mimetype), JPEGThumbnail: info.Thumbnail,
				Width: proto.Uint32(info.Width), Height: proto.Uint32(info.Height),
				URL: proto.String(up.URL), DirectPath: proto.String(up.DirectPath), MediaKey: up.MediaKey,
				FileEncSHA256: up.FileEncSHA256, FileSHA256: up.FileSHA256, FileLength: proto.Uint64(up.FileLength),
			}}
		}
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if !client.IsConnected() {
		return fmt.Errorf("WhatsApp terputus sebelum pengiriman status; belum dikirim")
	}
	started := time.Now()
	_, err := client.SendMessage(ctx, types.StatusBroadcastJID, msg)
	if err != nil {
		log.Printf("[status-story] tahap=send_ack durasi_ms=%d error_type=%T timeout=%t cancelled=%t", time.Since(started).Milliseconds(), err, errors.Is(err, context.DeadlineExceeded), errors.Is(err, context.Canceled))
		return &StatusSendUncertainError{Err: err}
	}
	log.Printf("[status-story] tahap=send_ack durasi_ms=%d diterima=true", time.Since(started).Milliseconds())
	return nil
}

var statusLinkPattern = regexp.MustCompile(`(?i)https?://[^\s<>]+`)

func firstStatusLink(text string) string {
	for _, raw := range statusLinkPattern.FindAllString(text, -1) {
		link := strings.TrimRight(raw, ".,;!?)\"'")
		u, err := url.Parse(link)
		if err == nil && u.Hostname() != "" && u.User == nil && (strings.EqualFold(u.Scheme, "https") || strings.EqualFold(u.Scheme, "http")) {
			return link
		}
	}
	return ""
}
