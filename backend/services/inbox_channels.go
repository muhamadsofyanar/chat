// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
)

// Isolate the versioned directory operation until whatsmeow exposes it.
// Existing invite links and subscriptions do not depend on this operation.
func searchChannels(ctx context.Context, c *whatsmeow.Client, term string) (ChannelPage, error) {
	term = strings.TrimSpace(term)
	if utf8.RuneCountInString(term) < 2 || utf8.RuneCountInString(term) > 80 {
		return ChannelPage{}, ErrChannel
	}
	variables := map[string]any{"input": map[string]any{"search_text": term, "limit": 25, "categories": []string{}}, "fetch_status_metadata": false}
	raw, err := c.DangerousInternals().SendMexIQ(ctx, "26301059626252132", variables)
	if err != nil {
		return ChannelPage{}, err
	}
	return channelDirectory(raw)
}

func channelDirectory(raw []byte) (ChannelPage, error) {
	var fields map[string]struct {
		Result []types.NewsletterMetadata `json:"result"`
	}
	var page ChannelPage
	if json.Unmarshal(raw, &fields) != nil || len(fields) != 1 {
		return page, ErrChannel
	}
	seen := make(map[string]bool)
	for _, field := range fields {
		if field.Result == nil {
			return page, ErrChannel
		}
		for i := range field.Result {
			entry := channelView(&field.Result[i])
			if !channelID.MatchString(entry.ID) || strings.TrimSpace(entry.Name) == "" || seen[entry.ID] {
				continue
			}
			seen[entry.ID] = true
			page.List = append(page.List, entry)
			if len(page.List) >= 25 {
				break
			}
		}
	}
	return page, nil
}

func followedChannel(ctx context.Context, c *whatsmeow.Client, id string) (types.JID, *InboxChannel, error) {
	if !channelID.MatchString(id) {
		return types.EmptyJID, nil, ErrChannel
	}
	subs, err := c.GetSubscribedNewsletters(ctx)
	if err != nil {
		return types.EmptyJID, nil, err
	}
	for _, n := range subs {
		if n != nil && n.ID.String() == id {
			ch := channelView(n)
			ch.Following = true
			return n.ID, &ch, nil
		}
	}
	return types.EmptyJID, nil, ErrChannel
}

var onChannelUpdate func(uint, string)

func SetChannelUpdateHandler(fn func(uint, string)) { onChannelUpdate = fn }

// Updates contain no customer data. Keep an expiring registration per open
// channel and coalesce bursts of views/reactions before invalidating its feed.
type channelWatch struct {
	sync.Mutex
	client *whatsmeow.Client
	until  map[types.JID]time.Time
	last   map[types.JID]time.Time
}

func (watch *channelWatch) clear() {
	watch.Lock()
	defer watch.Unlock()
	watch.client = nil
	watch.until = nil
	watch.last = nil
}
func (watch *channelWatch) renew(ctx context.Context, c *whatsmeow.Client, jid types.JID) bool {
	watch.Lock()
	now := time.Now()
	if c != watch.client {
		watch.client = c
		watch.until = make(map[types.JID]time.Time)
		watch.last = make(map[types.JID]time.Time)
	}
	if now.Before(watch.until[jid]) {
		watch.Unlock()
		return true
	}
	for key, expiry := range watch.until {
		if !now.Before(expiry) {
			delete(watch.until, key)
			delete(watch.last, key)
		}
	}
	if len(watch.until) >= 64 {
		watch.Unlock()
		return false
	}
	watch.Unlock()
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	ttl, err := c.NewsletterSubscribeLiveUpdates(ctx, jid)
	if err != nil || ttl <= 0 {
		return false
	}
	watch.Lock()
	defer watch.Unlock()
	if watch.client != c {
		return false
	}
	watch.until[jid] = now.Add(ttl)
	return true
}
func (w *waInstance) channelUpdate(source *whatsmeow.Client, jid types.JID) {
	if onChannelUpdate == nil {
		return
	}
	watch := &w.channels
	watch.Lock()
	now := time.Now()
	active := source == watch.client && now.Before(watch.until[jid]) && now.Sub(watch.last[jid]) >= 2*time.Second
	if active {
		watch.last[jid] = now
	}
	watch.Unlock()
	if active {
		onChannelUpdate(w.agentID, jid.String())
	}
}

const maxChannelBytes = 64 << 20

type channelAttachment interface {
	whatsmeow.DownloadableMessage
	GetFileLength() uint64
	GetMimetype() string
}

func channelFile(msg *waE2E.Message) (channelAttachment, string) {
	if msg == nil || viewOnceLabel(msg, false) != "" {
		return nil, ""
	}
	var m channelAttachment
	switch {
	case msg.ImageMessage != nil:
		m = msg.ImageMessage
	case msg.VideoMessage != nil:
		m = msg.VideoMessage
	case msg.AudioMessage != nil:
		m = msg.AudioMessage
	case msg.DocumentMessage != nil:
		m = msg.DocumentMessage
	default:
		return nil, ""
	}
	if m.GetFileLength() == 0 || m.GetFileLength() > maxChannelBytes || len(m.GetFileSHA256()) != 32 || !strings.HasPrefix(m.GetDirectPath(), "/") {
		return nil, ""
	}
	ext := map[string]string{"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/webm": "webm", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/ogg": "ogg", "application/pdf": "pdf", "text/plain": "txt", "application/zip": "zip", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx"}[strings.ToLower(strings.Split(m.GetMimetype(), ";")[0])]
	if ext == "" {
		ext = "bin"
	}
	return m, ext
}

// Limit the actual transfer as well as WhatsApp's declared size. Allow for
// padding and MAC. The underlying library verifies the digest before return.
type channelTemp struct{ *os.File }

func (f channelTemp) Write(b []byte) (int, error) {
	pos, err := f.Seek(0, io.SeekCurrent)
	if err != nil || pos+int64(len(b)) > maxChannelBytes+64 {
		return 0, ErrChannel
	}
	return f.File.Write(b)
}
func (f channelTemp) ReadFrom(r io.Reader) (int64, error) {
	return io.Copy(struct{ io.Writer }{f}, r)
}

// Re-read the post after checking membership. No URL, media key or path is
// ever supplied by the dashboard.
func (w *waInstance) DownloadChannelPost(ctx context.Context, id string, post int, dest *os.File) (string, error) {
	c, err := w.blockClient()
	if err != nil {
		return "", err
	}
	jid, _, err := followedChannel(ctx, c, id)
	if err != nil || post <= 0 {
		return "", ErrChannel
	}
	posts, err := c.GetNewsletterMessages(ctx, jid, &whatsmeow.GetNewsletterMessagesParams{Count: 30})
	if err != nil {
		return "", err
	}
	for _, p := range posts {
		if p == nil || int(p.MessageServerID) != post {
			continue
		}
		file, ext := channelFile(p.Message)
		if file == nil {
			return "", ErrChannel
		}
		if err = c.DownloadToFile(ctx, file, channelTemp{dest}); err != nil {
			return "", err
		}
		stat, err := dest.Stat()
		if err != nil || uint64(stat.Size()) != file.GetFileLength() {
			return "", ErrChannel
		}
		if _, err = dest.Seek(0, io.SeekStart); err != nil {
			return "", err
		}
		return fmt.Sprintf("saluran-%d.%s", post, ext), nil
	}
	return "", ErrChannel
}
