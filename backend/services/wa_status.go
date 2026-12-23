// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"errors"
	"fmt"
	"io"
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

var ErrScheduleExpired = errors.New("batas waktu pengiriman terlewat")

// A send error can occur after WhatsApp has accepted the message. Never retry
// such a status automatically; the operator must inspect WhatsApp first.
type StatusSendUncertainError struct{ Err error }

func (e *StatusSendUncertainError) Error() string {
	reason := "Konfirmasi WhatsApp belum diterima"
	switch {
	case errors.Is(e.Err, whatsmeow.ErrMessageTimedOut), errors.Is(e.Err, context.DeadlineExceeded):
		reason = "Batas waktu konfirmasi WhatsApp habis"
	case errors.Is(e.Err, context.Canceled):
		reason = "Proses berhenti saat menunggu konfirmasi"
	case errors.Is(e.Err, whatsmeow.ErrNotConnected), errors.Is(e.Err, io.EOF):
		reason = "Koneksi WhatsApp terputus saat pengiriman"
	}
	return reason + ". Periksa Status Saya di HP sebelum mengirim ulang."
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
	return w.PostStatusBefore(ctx, text, mimetype, media, time.Time{})
}

func (w *waInstance) PostStatusBefore(ctx context.Context, text, mimetype string, media []byte, deadline time.Time) error {
	w.mu.Lock()
	client := w.client
	w.mu.Unlock()
	if client == nil {
		return fmt.Errorf("WhatsApp belum tersambung")
	}
	ctx, cancel := context.WithTimeout(ctx, 4*time.Minute)
	defer cancel()
	return postStatusBefore(ctx, client, text, mimetype, media, deadline)
}

func postStatusWithClient(ctx context.Context, client statusWAClient, text, mimetype string, media []byte) error {
	return postStatusBefore(ctx, client, text, mimetype, media, time.Time{})
}

func postStatusBefore(ctx context.Context, client statusWAClient, text, mimetype string, media []byte, deadline time.Time) error {
	if !deadline.IsZero() && !time.Now().Before(deadline) {
		return ErrScheduleExpired
	}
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
		up, err := client.Upload(ctx, media, kind)
		if err != nil {
			return fmt.Errorf("unggah media status gagal: %w", err)
		}
		if info.Kind == "video" {
			video := uploadedVideoMessage(up, info.Mimetype, text)
			video.Seconds = proto.Uint32(info.Seconds)
			video.Width = proto.Uint32(info.Width)
			video.Height = proto.Uint32(info.Height)
			msg = &waProto.Message{VideoMessage: video}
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
	// Uploading can outlast the window. Do not cut short an acknowledgement
	// for a request which has already gone to WhatsApp.
	if !deadline.IsZero() && !time.Now().Before(deadline) {
		return ErrScheduleExpired
	}
	// Audience lookup and device encryption happen before the acknowledgement timer.
	_, err := client.SendMessage(ctx, types.StatusBroadcastJID, msg, whatsmeow.SendRequestExtra{Timeout: 120 * time.Second})
	return classifyStoryResult(err)
}

// Only failures confirmed before dispatch or rejected by the server are definite.
// Never retry a send without an acknowledgement or expose raw participant data.
func classifyStoryResult(err error) error {
	if err == nil {
		return nil
	}
	switch {
	case strings.HasPrefix(err.Error(), "failed to get broadcast list members:"):
		if strings.Contains(err.Error(), "failed to get status privacy") {
			return errors.New("Privasi status belum terbaca. Periksa pengaturan privasi Status di HP dan koneksi perangkat.")
		}
		return errors.New("Daftar penerima status belum terbaca. Periksa sinkronisasi kontak WhatsApp.")
	case errors.Is(err, whatsmeow.ErrNotLoggedIn):
		return errors.New("Perangkat belum masuk ke WhatsApp. Periksa koneksi nomor.")
	case errors.Is(err, whatsmeow.ErrServerReturnedError):
		code := regexp.MustCompile("server returned error ([0-9]{3,5})$").FindStringSubmatch(err.Error())
		if len(code) == 2 {
			return fmt.Errorf("WhatsApp menolak status (kode %s). Periksa kesehatan nomor dan privasi Status di HP.", code[1])
		}
		return errors.New("WhatsApp menolak status. Periksa kesehatan nomor di HP.")
	default:
		return &StatusSendUncertainError{Err: err}
	}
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
