// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"image"
	_ "image/gif"
	"image/jpeg"
	_ "image/png"
	"io"
	"math"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
	"unicode"

	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
	"golang.org/x/net/html"
	"golang.org/x/sync/singleflight"
)

// Image is a small re-encoded JPEG, never a remote URL loaded by an operator's browser.
type LinkPreview struct {
	URL         string `json:"url"`
	Title       string `json:"title"`
	Description string `json:"description,omitempty"`
	Image       string `json:"image,omitempty"`
	SiteName    string `json:"site_name,omitempty"`
	Kind        string `json:"kind,omitempty"`
	thumbnail   []byte
}

type linkPreviewEntry struct {
	preview   LinkPreview
	fetchedAt time.Time
}

var previewCache = struct {
	sync.Mutex
	items   map[string]linkPreviewEntry
	pending singleflight.Group
	slots   chan struct{}
}{items: make(map[string]linkPreviewEntry), slots: make(chan struct{}, 6)}

const linkPreviewTTL = 10 * time.Minute

var previewHTTP = &http.Client{
	// The transport resolves and pins public addresses on every new connection,
	// including redirects and image downloads.
	Transport: PublicHTTPTransport(4 * time.Second),
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) >= 5 || !previewAddress(req.URL) {
			return errNoPreview
		}
		return nil
	},
}
var errNoPreview = errors.New("pratinjau tautan tidak tersedia")

func previewAddress(u *url.URL) bool {
	if u == nil || (u.Scheme != "https" && u.Scheme != "http") || u.User != nil || len(u.String()) > 2048 {
		return false
	}
	if port := u.Port(); port != "" && port != "443" && port != "80" {
		return false
	}
	h := strings.ToLower(strings.TrimSuffix(u.Hostname(), "."))
	if ip := net.ParseIP(h); ip != nil {
		return ip.IsGlobalUnicast() && !ip.IsPrivate() && !ip.IsLoopback() && !ip.IsLinkLocalUnicast()
	}
	return strings.Contains(h, ".") && !strings.HasSuffix(h, ".internal") && !strings.HasSuffix(h, ".local") && !strings.HasSuffix(h, ".localhost")
}

func FetchLinkPreview(raw string) (LinkPreview, error) {
	return InboxLinkPreview(context.Background(), 0, raw)
}

func InboxLinkPreview(ctx context.Context, agentID uint, raw string) (LinkPreview, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || !previewAddress(u) {
		return LinkPreview{}, errNoPreview
	}
	// Invite tokens belong to WhatsApp. Resolve group details through the
	// linked account only after an operator requests a preview.
	if strings.EqualFold(u.Hostname(), "chat.whatsapp.com") {
		if u.Scheme != "https" || !inviteCode.MatchString(strings.TrimPrefix(u.Path, "/")) {
			return LinkPreview{}, errNoPreview
		}
		return LinkPreview{URL: u.String(), Title: "Undangan grup WhatsApp", SiteName: "WhatsApp", Kind: "invite"}, nil
	}
	if p, ok := mapsPreview(u); ok {
		return p, nil
	}
	// Only the hostname is case-insensitive. Signed paths and query values are not.
	key := fmt.Sprintf("%d/%s", agentID, u.String())
	previewCache.Lock()
	entry, found := previewCache.items[key]
	previewCache.Unlock()
	if found && time.Since(entry.fetchedAt) < linkPreviewTTL {
		return entry.preview, nil
	}
	pending := previewCache.pending.DoChan(key, func() (any, error) {
		select {
		case previewCache.slots <- struct{}{}:
			defer func() { <-previewCache.slots }()
		default:
			return nil, errNoPreview
		}
		// The composer, the send and a rendered bubble can share this request.
		fetch, cancel := context.WithTimeout(context.Background(), 6*time.Second)
		defer cancel()
		p, err := loadLinkPreview(fetch, previewHTTP, u)
		if err != nil {
			return nil, errNoPreview
		}
		previewCache.Lock()
		defer previewCache.Unlock()
		if len(previewCache.items) >= 200 {
			var oldestKey string
			var oldest time.Time
			for k, e := range previewCache.items {
				if oldest.IsZero() || e.fetchedAt.Before(oldest) {
					oldestKey, oldest = k, e.fetchedAt
				}
			}
			delete(previewCache.items, oldestKey)
		}
		previewCache.items[key] = linkPreviewEntry{p, time.Now()}
		return p, nil
	})
	select {
	case <-ctx.Done():
		return LinkPreview{}, ctx.Err()
	case result := <-pending:
		if result.Err != nil {
			return LinkPreview{}, errNoPreview
		}
		return result.Val.(LinkPreview), nil
	}
}

func mapsPreview(u *url.URL) (LinkPreview, bool) {
	host := strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.")
	if host != "maps.google.com" && host != "maps.google.co.id" &&
		!((host == "google.com" || host == "google.co.id") && (u.Path == "/maps" || strings.HasPrefix(u.Path, "/maps/"))) {
		return LinkPreview{}, false
	}
	place := parseMapsURL(u.String())
	p := LinkPreview{URL: u.String(), Kind: "location", SiteName: "Google Maps", Title: cleanPreviewText(place.PlaceName)}
	if place.HasCoord && math.Abs(place.Latitude) <= 90 && math.Abs(place.Longitude) <= 180 {
		if p.Title == "" {
			p.Title = "Lokasi di Google Maps"
		}
		p.Description = fmt.Sprintf("%.7f, %.7f", place.Latitude, place.Longitude)
	} else if p.Title != "" {
		p.Description = "Lihat lokasi di Google Maps"
	}
	return p, p.Title != ""
}

func previewGet(ctx context.Context, client *http.Client, u *url.URL, accept string) (*http.Response, error) {
	if !previewAddress(u) {
		return nil, errNoPreview
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "ChatLoopBot/1.0 (+link-preview)")
	req.Header.Set("Accept", accept)
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		resp.Body.Close()
		return nil, errNoPreview
	}
	return resp, nil
}

func loadLinkPreview(ctx context.Context, client *http.Client, u *url.URL) (LinkPreview, error) {
	resp, err := previewGet(ctx, client, u, "text/html,application/xhtml+xml")
	if err != nil {
		return LinkPreview{}, err
	}
	defer resp.Body.Close()
	base := resp.Request.URL
	if p, ok := mapsPreview(base); ok {
		p.URL = u.String()
		return p, nil
	}
	ct := strings.ToLower(strings.Split(resp.Header.Get("Content-Type"), ";")[0])
	if ct != "" && ct != "text/html" && ct != "application/xhtml+xml" && ct != "text/plain" {
		return LinkPreview{}, errNoPreview
	}
	p, cover := previewMetadata(io.LimitReader(resp.Body, 256<<10))
	p.URL = u.String()
	if p.SiteName == "" {
		p.SiteName = strings.TrimPrefix(base.Hostname(), "www.")
	}
	if cover != "" {
		if img, err := base.Parse(cover); err == nil {
			p.thumbnail = previewThumbnail(ctx, client, img)
			if len(p.thumbnail) > 0 {
				p.Image = "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(p.thumbnail)
			}
		}
	}
	if p.Title == "" && p.Image == "" && p.Description == "" {
		return LinkPreview{}, errNoPreview
	}
	if p.Title == "" {
		p.Title = p.SiteName
	}
	return p, nil
}

func cleanPreviewText(raw string) string {
	text := strings.Join(strings.Fields(raw), " ")
	text = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.Is(unicode.Bidi_Control, r) {
			return -1
		}
		return r
	}, text)
	chars := []rune(text)
	if len(chars) > 200 {
		return string(chars[:200]) + "…"
	}
	return text
}

func previewMetadata(r io.Reader) (LinkPreview, string) {
	tags := map[string]string{}
	z := html.NewTokenizer(r)
scan:
	for {
		switch z.Next() {
		case html.ErrorToken:
			break scan
		case html.EndTagToken:
			if token := z.Token(); token.Data == "head" {
				break scan
			}
		case html.StartTagToken, html.SelfClosingTagToken:
			token := z.Token()
			switch token.Data {
			case "body":
				break scan
			case "title":
				if z.Next() == html.TextToken && tags["title"] == "" {
					tags["title"] = string(z.Text())
				}
			case "meta":
				var key, value string
				for _, attr := range token.Attr {
					switch attr.Key {
					case "name", "property":
						key = strings.ToLower(strings.TrimSpace(attr.Val))
					case "content":
						value = strings.TrimSpace(attr.Val)
					}
				}
				if key != "" && tags[key] == "" {
					tags[key] = value
				}
			}
		}
	}
	first := func(keys ...string) string {
		for _, key := range keys {
			if value := strings.TrimSpace(tags[key]); value != "" {
				return value
			}
		}
		return ""
	}
	return LinkPreview{
		Title:       cleanPreviewText(first("og:title", "twitter:title", "title")),
		Description: cleanPreviewText(first("og:description", "twitter:description", "description")),
		SiteName:    cleanPreviewText(first("og:site_name", "application-name")),
	}, first("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src")
}

func previewThumbnail(parent context.Context, client *http.Client, u *url.URL) []byte {
	ctx, cancel := context.WithTimeout(parent, 2*time.Second)
	defer cancel()
	resp, err := previewGet(ctx, client, u, "image/jpeg,image/png,image/webp,image/gif")
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	const limit = 3 << 20
	if resp.ContentLength > limit {
		return nil
	}
	b, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil || len(b) > limit {
		return nil
	}
	c, _, err := image.DecodeConfig(bytes.NewReader(b))
	if err != nil || c.Width < 1 || c.Height < 1 || c.Width > 8000000/c.Height || c.Width > 8192 || c.Height > 8192 {
		return nil
	}
	img, _, err := image.Decode(bytes.NewReader(b))
	if err != nil {
		return nil
	}
	const edge = 320
	d := max(c.Width, c.Height, edge)
	dest := image.NewRGBA(image.Rect(0, 0, max(1, c.Width*edge/d), max(1, c.Height*edge/d)))
	draw.Draw(dest, dest.Bounds(), image.White, image.Point{}, draw.Src)
	draw.ApproxBiLinear.Scale(dest, dest.Bounds(), img, img.Bounds(), draw.Over, nil)
	var buf bytes.Buffer
	if jpeg.Encode(&buf, dest, &jpeg.Options{Quality: 77}) != nil || buf.Len() > 64<<10 {
		return nil
	}
	return buf.Bytes()
}

func ClearLinkPreviewCacheForTest() {
	previewCache.Lock()
	previewCache.items = make(map[string]linkPreviewEntry)
	previewCache.Unlock()
}
