// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"go.mau.fi/whatsmeow"
	waProto "go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/proto/waMmsRetry"
	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
	"google.golang.org/protobuf/proto"
)

const defaultMediaRetryWait = 8 * time.Second

// HistoricalMediaTarget carries the message identity needed to request a phone
// media re-upload via SendMediaRetryReceipt when CDN returns 404/410.
type HistoricalMediaTarget struct {
	Sender         string
	MessageID      string
	ParticipantJID string
	FromMe         bool
	Timestamp      time.Time
}

type mediaRetryBroker struct {
	mu      sync.Mutex
	source  *whatsmeow.Client
	waiters map[types.MessageID][]chan *events.MediaRetry
}

func (b *mediaRetryBroker) clear() {
	b.mu.Lock()
	old := b.waiters
	b.source = nil
	b.waiters = nil
	b.mu.Unlock()
	for _, list := range old {
		for _, ch := range list {
			close(ch)
		}
	}
}

func (b *mediaRetryBroker) register(source *whatsmeow.Client, id types.MessageID) (chan *events.MediaRetry, func()) {
	b.mu.Lock()
	if b.source != source {
		for _, list := range b.waiters {
			for _, ch := range list {
				close(ch)
			}
		}
		b.source = source
		b.waiters = make(map[types.MessageID][]chan *events.MediaRetry)
	}
	if b.waiters == nil {
		b.waiters = make(map[types.MessageID][]chan *events.MediaRetry)
	}
	ch := make(chan *events.MediaRetry, 1)
	b.waiters[id] = append(b.waiters[id], ch)
	b.mu.Unlock()

	var once sync.Once
	cancel := func() {
		once.Do(func() {
			b.mu.Lock()
			defer b.mu.Unlock()
			if b.source != source {
				return
			}
			list := b.waiters[id]
			for i, item := range list {
				if item == ch {
					list = append(list[:i], list[i+1:]...)
					break
				}
			}
			if len(list) == 0 {
				delete(b.waiters, id)
			} else {
				b.waiters[id] = list
			}
		})
	}
	return ch, cancel
}

func (b *mediaRetryBroker) deliver(source *whatsmeow.Client, evt *events.MediaRetry) {
	if evt == nil || evt.MessageID == "" {
		return
	}
	b.mu.Lock()
	if b.source != source || len(b.waiters) == 0 {
		b.mu.Unlock()
		return
	}
	list := b.waiters[evt.MessageID]
	delete(b.waiters, evt.MessageID)
	b.mu.Unlock()
	for _, ch := range list {
		select {
		case ch <- evt:
		default:
		}
	}
}

type mediaRetryDownloader interface {
	Download(context.Context, whatsmeow.DownloadableMessage) ([]byte, error)
	SendMediaRetryReceipt(context.Context, *types.MessageInfo, []byte) error
}

func extractDownloadableMedia(envelope *waProto.Message) (whatsmeow.DownloadableMessage, []byte, func(string), error) {
	if envelope == nil {
		return nil, nil, nil, errors.New("metadata media tidak tersedia")
	}
	if viewOnceLabel(envelope, false) != "" {
		return nil, nil, nil, errors.New("media sekali lihat tidak dapat diunduh")
	}
	msg := unwrapHistoryMessage(envelope)
	switch {
	case msg.GetImageMessage() != nil:
		m := msg.GetImageMessage()
		return m, m.GetMediaKey(), func(path string) { m.DirectPath = proto.String(path); m.URL = nil }, nil
	case msg.GetDocumentMessage() != nil:
		m := msg.GetDocumentMessage()
		return m, m.GetMediaKey(), func(path string) { m.DirectPath = proto.String(path); m.URL = nil }, nil
	case msg.GetVideoMessage() != nil:
		m := msg.GetVideoMessage()
		return m, m.GetMediaKey(), func(path string) { m.DirectPath = proto.String(path); m.URL = nil }, nil
	case msg.GetAudioMessage() != nil:
		m := msg.GetAudioMessage()
		return m, m.GetMediaKey(), func(path string) { m.DirectPath = proto.String(path); m.URL = nil }, nil
	case msg.GetStickerMessage() != nil:
		m := msg.GetStickerMessage()
		return m, m.GetMediaKey(), func(path string) { m.DirectPath = proto.String(path); m.URL = nil }, nil
	default:
		return nil, nil, nil, errors.New("jenis media tidak didukung")
	}
}

func buildMediaRetryMessageInfo(ownJID types.JID, target HistoricalMediaTarget) (*types.MessageInfo, bool) {
	msgID := strings.TrimSpace(target.MessageID)
	senderRaw := strings.TrimSpace(target.Sender)
	if msgID == "" || senderRaw == "" {
		return nil, false
	}
	chat, err := recipientJID(senderRaw)
	if err != nil {
		return nil, false
	}
	isGroup := chat.Server == types.GroupServer
	sender := chat
	if target.FromMe {
		if ownJID.IsEmpty() {
			return nil, false
		}
		sender = ownJID.ToNonAD()
	} else if isGroup {
		if strings.TrimSpace(target.ParticipantJID) == "" {
			return nil, false
		}
		parsed, err := types.ParseJID(strings.TrimSpace(target.ParticipantJID))
		if err != nil || parsed.IsEmpty() || (parsed.Server != types.DefaultUserServer && parsed.Server != types.HiddenUserServer) {
			return nil, false
		}
		sender = parsed.ToNonAD()
	}
	ts := target.Timestamp
	if ts.IsZero() {
		ts = time.Now()
	}
	return &types.MessageInfo{
		MessageSource: types.MessageSource{
			Chat:     chat,
			Sender:   sender,
			IsFromMe: target.FromMe,
			IsGroup:  isGroup,
		},
		ID:        types.MessageID(msgID),
		Timestamp: ts,
	}, true
}

func isExpiredMediaError(err error) bool {
	return errors.Is(err, whatsmeow.ErrMediaDownloadFailedWith404) || errors.Is(err, whatsmeow.ErrMediaDownloadFailedWith410)
}

func downloadHistoricalMediaWithRetry(
	ctx context.Context,
	source *whatsmeow.Client,
	ownJID types.JID,
	broker *mediaRetryBroker,
	downloader mediaRetryDownloader,
	metadata []byte,
	target HistoricalMediaTarget,
	decrypt func(*events.MediaRetry, []byte) (*waMmsRetry.MediaRetryNotification, error),
	waitTimeout time.Duration,
) ([]byte, []byte, error) {
	if len(metadata) == 0 {
		return nil, nil, errors.New("metadata media tidak tersedia")
	}
	var envelope waProto.Message
	if err := proto.Unmarshal(metadata, &envelope); err != nil {
		return nil, nil, fmt.Errorf("metadata media rusak: %w", err)
	}
	downloadable, mediaKey, applyDirectPath, err := extractDownloadableMedia(&envelope)
	if err != nil {
		return nil, nil, err
	}
	data, err := downloader.Download(ctx, downloadable)
	if err == nil {
		return data, nil, nil
	}
	if !isExpiredMediaError(err) || broker == nil || len(mediaKey) == 0 {
		return nil, nil, err
	}
	info, ok := buildMediaRetryMessageInfo(ownJID, target)
	if !ok {
		return nil, nil, err
	}
	ch, cancelWait := broker.register(source, info.ID)
	defer cancelWait()

	retryCtx := ctx
	var cancelRetry context.CancelFunc
	if waitTimeout > 0 {
		retryCtx, cancelRetry = context.WithTimeout(ctx, waitTimeout)
		defer cancelRetry()
	}
	if sendErr := downloader.SendMediaRetryReceipt(retryCtx, info, mediaKey); sendErr != nil {
		return nil, nil, err
	}
	var evt *events.MediaRetry
	select {
	case received, open := <-ch:
		if !open || received == nil {
			return nil, nil, err
		}
		evt = received
	case <-retryCtx.Done():
		return nil, nil, err
	}
	if evt.Error != nil {
		return nil, nil, err
	}
	retryData, decErr := decrypt(evt, mediaKey)
	if decErr != nil || retryData == nil || retryData.GetResult() != waMmsRetry.MediaRetryNotification_SUCCESS {
		return nil, nil, err
	}
	newPath := strings.TrimSpace(retryData.GetDirectPath())
	if !strings.HasPrefix(newPath, "/") {
		return nil, nil, err
	}
	applyDirectPath(newPath)
	updatedMeta, _ := proto.Marshal(&envelope)
	retryBytes, retryErr := downloader.Download(ctx, downloadable)
	if retryErr != nil {
		return nil, nil, retryErr
	}
	return retryBytes, updatedMeta, nil
}

// DownloadHistoricalMediaWithRetry downloads media from stored protobuf
// metadata and, on 404/410 from WhatsApp CDN, asks the paired phone to
// re-upload the media before retrying once.
func (w *waInstance) DownloadHistoricalMediaWithRetry(ctx context.Context, metadata []byte, target HistoricalMediaTarget) ([]byte, []byte, error) {
	if len(metadata) == 0 {
		return nil, nil, errors.New("metadata media tidak tersedia")
	}
	w.mu.Lock()
	client := w.client
	connected := client != nil && client.IsConnected()
	var ownJID types.JID
	if client != nil && client.Store != nil && client.Store.ID != nil {
		ownJID = *client.Store.ID
	}
	w.mu.Unlock()
	if !connected {
		return nil, nil, errors.New("WhatsApp belum terhubung")
	}
	return downloadHistoricalMediaWithRetry(
		ctx,
		client,
		ownJID,
		&w.mediaRetries,
		client,
		metadata,
		target,
		whatsmeow.DecryptMediaRetryNotification,
		defaultMediaRetryWait,
	)
}
