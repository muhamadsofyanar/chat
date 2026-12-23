// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	_ "image/png"
	"io"
	"os"
	"path/filepath"
	"strings"

	wa "go.mau.fi/whatsmeow/proto/waE2E"
	"golang.org/x/image/draw"
	"google.golang.org/protobuf/proto"
)

// Only these public catalog fields cross the boundary into a WhatsApp card.
type CatalogItem struct {
	ActionID               string `json:",omitempty"`
	ID                     uint
	Name, Price, ImagePath string
}
type ListChoice struct{ ID, Title string }
type InteractiveReply struct {
	Choices                  []ListChoice
	Kind, Body, Label, Value string
	Items                    []CatalogItem
	images                   []*wa.ImageMessage
}

func flowButton(name string, params any) *wa.InteractiveMessage_NativeFlowMessage_NativeFlowButton {
	data, _ := json.Marshal(params)
	return &wa.InteractiveMessage_NativeFlowMessage_NativeFlowButton{Name: proto.String(name), ButtonParamsJSON: proto.String(string(data))}
}

func singleFlow(body string, button *wa.InteractiveMessage_NativeFlowMessage_NativeFlowButton) *wa.InteractiveMessage {
	return &wa.InteractiveMessage{
		Header: &wa.InteractiveMessage_Header{HasMediaAttachment: proto.Bool(false)},
		Body:   &wa.InteractiveMessage_Body{Text: proto.String(body)},
		InteractiveMessage: &wa.InteractiveMessage_NativeFlowMessage_{NativeFlowMessage: &wa.InteractiveMessage_NativeFlowMessage{
			MessageVersion: proto.Int32(3), Buttons: []*wa.InteractiveMessage_NativeFlowMessage_NativeFlowButton{button},
		}},
	}
}

func (r *InteractiveReply) payload() (*wa.Message, error) {
	if r == nil || strings.TrimSpace(r.Body) == "" {
		return nil, errors.New("balasan kosong")
	}
	msg := &wa.Message{}
	params := map[string]string{"display_text": r.Label}
	switch r.Kind {
	case "copy", "url", "call":
		key := map[string]string{"copy": "copy_code", "url": "url", "call": "phone_number"}[r.Kind]
		params[key] = r.Value
		msg.InteractiveMessage = singleFlow(r.Body, flowButton("cta_"+r.Kind, params))
	case "location":
		msg.InteractiveMessage = singleFlow(r.Body, flowButton("send_location", struct{}{}))
		msg.InteractiveMessage.GetNativeFlowMessage().MessageVersion = nil
		msg.MessageContextInfo = &wa.MessageContextInfo{}
	case "choices":
		if len(r.Choices) < 2 || len(r.Choices) > 10 {
			return nil, errors.New("daftar pilihan tidak valid")
		}
		rows := make([]map[string]string, 0, len(r.Choices))
		for _, choice := range r.Choices {
			rows = append(rows, map[string]string{"id": choice.ID, "title": choice.Title})
		}
		msg.InteractiveMessage = singleFlow(r.Body, flowButton("single_select", map[string]any{"title": r.Label, "sections": []any{map[string]any{"title": "Pilihan", "rows": rows}}}))
	case "list":
		if len(r.Items) < 1 || len(r.Items) > 10 {
			return nil, errors.New("daftar produk tidak valid")
		}
		rows := make([]map[string]string, 0, len(r.Items))
		for _, p := range r.Items {
			action := p.ActionID
			if action == "" {
				action = fmt.Sprintf("catalog:%d", p.ID)
			}
			rows = append(rows, map[string]string{"id": action, "title": p.Name, "description": p.Price})
		}
		msg.InteractiveMessage = singleFlow(r.Body, flowButton("single_select", map[string]any{"title": r.Label, "sections": []any{map[string]any{"title": "Produk", "rows": rows}}}))
	case "catalog":
		if len(r.Items) < 2 || len(r.Items) > 10 || len(r.images) != len(r.Items) {
			return nil, errors.New("foto katalog belum lengkap")
		}
		carousel := &wa.InteractiveMessage_CarouselMessage{MessageVersion: proto.Int32(1), CarouselCardType: wa.InteractiveMessage_CarouselMessage_HSCROLL_CARDS.Enum()}
		for i, p := range r.Items {
			if r.images[i] == nil {
				return nil, errors.New("foto katalog tidak tersedia")
			}
			card := singleFlow(strings.TrimSpace(p.Name+"\n"+p.Price), flowButton("quick_reply", map[string]string{"id": fmt.Sprintf("catalog:%d", p.ID), "display_text": "Lihat detail"}))
			card.Header = &wa.InteractiveMessage_Header{HasMediaAttachment: proto.Bool(true), Media: &wa.InteractiveMessage_Header_ImageMessage{ImageMessage: r.images[i]}}
			carousel.Cards = append(carousel.Cards, card)
		}
		msg.InteractiveMessage = &wa.InteractiveMessage{Body: &wa.InteractiveMessage_Body{Text: proto.String(r.Body)}, InteractiveMessage: &wa.InteractiveMessage_CarouselMessage_{CarouselMessage: carousel}}
	default:
		return nil, errors.New("jenis balasan tidak didukung")
	}
	return msg, nil
}

func catalogImage(path string) ([]byte, []byte, error) {
	// Product uploads are always stored under data/products. Do not fetch URLs.
	if filepath.Dir(path) != filepath.Join("data", "products") {
		return nil, nil, errors.New("foto produk tidak valid")
	}
	f, err := os.OpenInRoot(filepath.Join("data", "products"), filepath.Base(path))
	if err != nil {
		return nil, nil, err
	}
	defer f.Close()
	const maxSize = 5 << 20
	data, err := io.ReadAll(io.LimitReader(f, maxSize+1))
	if err != nil || len(data) > maxSize {
		return nil, nil, errors.New("foto melebihi 5 MB")
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > 16000000/cfg.Height {
		return nil, nil, errors.New("ukuran foto tidak didukung")
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, nil, err
	}
	encode := func(limit int) ([]byte, error) {
		d := max(cfg.Width, cfg.Height, limit)
		dest := image.NewRGBA(image.Rect(0, 0, max(1, cfg.Width*limit/d), max(1, cfg.Height*limit/d)))
		draw.Draw(dest, dest.Bounds(), image.White, image.Point{}, draw.Src)
		draw.ApproxBiLinear.Scale(dest, dest.Bounds(), img, img.Bounds(), draw.Over, nil)
		var buf bytes.Buffer
		if err := jpeg.Encode(&buf, dest, &jpeg.Options{Quality: 85}); err != nil {
			return nil, err
		}
		return buf.Bytes(), nil
	}
	photo, err := encode(1280)
	if err != nil {
		return nil, nil, err
	}
	thumb, err := encode(120)
	return photo, thumb, err
}

// Fall back before submitting a message. Never resend after an ambiguous acknowledgement.
func (w *waInstance) prepareCards(ctx context.Context, m *Outbound) error {
	if m.Interactive == nil || m.Interactive.Kind != "catalog" {
		return nil
	}
	r := *m.Interactive
	r.images = nil
	m.Interactive = &r
	if len(r.Items) < 2 || len(r.Items) > 10 {
		return nil
	}
	for _, p := range r.Items {
		if err := ctx.Err(); err != nil {
			return err
		}
		if err := m.allowed(); err != nil {
			return err
		}
		data, thumb, err := catalogImage(p.ImagePath)
		if err != nil {
			return nil
		}
		pm, err := w.PrepareMedia("image", "image/jpeg", "produk.jpg", data)
		if err != nil {
			return nil
		}
		photo := pm.message("").ImageMessage
		photo.JPEGThumbnail = thumb
		r.images = append(r.images, photo)
	}
	return nil
}
