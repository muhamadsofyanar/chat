// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"encoding/base64"
	"fmt"
	"strings"

	waProto "go.mau.fi/whatsmeow/proto/waE2E"
)

// IncomingLocation captures structured coordinates from WhatsApp location messages.
type IncomingLocation struct {
	Name      string  `json:"name,omitempty"`
	Address   string  `json:"address,omitempty"`
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
	Live      bool    `json:"live,omitempty"`
}

// IncomingOrder captures structured metadata from WhatsApp Business Catalog orders.
type IncomingOrder struct {
	OrderID         string `json:"order_id,omitempty"`
	Token           string `json:"token,omitempty"`
	Title           string `json:"title,omitempty"`
	Status          string `json:"status,omitempty"`
	Currency        string `json:"currency,omitempty"`
	Message         string `json:"message,omitempty"`
	SellerJID       string `json:"seller_jid,omitempty"`
	ItemCount       int32  `json:"item_count,omitempty"`
	TotalAmount1000 int64  `json:"total_amount_1000,omitempty"`
}

// IncomingConversion captures Click-to-WhatsApp / ad conversion attribution from ContextInfo.
type IncomingConversion struct {
	Source           string `json:"conversion_source,omitempty"`
	Data             string `json:"conversion_data,omitempty"`
	DelaySeconds     uint32 `json:"conversion_delay_seconds,omitempty"`
	EntryPointSource string `json:"entry_point_conversion_source,omitempty"`
	EntryPointApp    string `json:"entry_point_conversion_app,omitempty"`
}

// GroupParticipantChange summarizes one membership/role mutation in a WhatsApp group.
type GroupParticipantChange struct {
	Action       string   `json:"action"` // join | leave | promote | demote
	Participants []string `json:"participants"`
}

func messageContextInfo(m *waProto.Message) *waProto.ContextInfo {
	if m == nil {
		return nil
	}
	for _, ci := range []*waProto.ContextInfo{
		m.GetExtendedTextMessage().GetContextInfo(),
		m.GetImageMessage().GetContextInfo(),
		m.GetVideoMessage().GetContextInfo(),
		m.GetDocumentMessage().GetContextInfo(),
		m.GetAudioMessage().GetContextInfo(),
		m.GetStickerMessage().GetContextInfo(),
		m.GetLocationMessage().GetContextInfo(),
		m.GetLiveLocationMessage().GetContextInfo(),
		m.GetInteractiveResponseMessage().GetContextInfo(),
		m.GetListResponseMessage().GetContextInfo(),
		m.GetButtonsResponseMessage().GetContextInfo(),
		m.GetTemplateButtonReplyMessage().GetContextInfo(),
		m.GetContactMessage().GetContextInfo(),
		m.GetContactsArrayMessage().GetContextInfo(),
		m.GetInteractiveMessage().GetContextInfo(),
		m.GetOrderMessage().GetContextInfo(),
	} {
		if ci != nil {
			return ci
		}
	}
	return nil
}

func extractContextWebhookMeta(ci *waProto.ContextInfo) (forwarded bool, mentionsEveryone bool, conversion *IncomingConversion) {
	if ci == nil {
		return false, false, nil
	}
	forwarded = ci.GetIsForwarded() || ci.GetForwardingScore() > 0
	mentionsEveryone = ci.GetNonJIDMentions() > 0
	src := strings.TrimSpace(ci.GetConversionSource())
	data := ci.GetConversionData()
	epSrc := strings.TrimSpace(ci.GetEntryPointConversionSource())
	epApp := strings.TrimSpace(ci.GetEntryPointConversionApp())
	if src != "" || len(data) > 0 || epSrc != "" || epApp != "" {
		conv := &IncomingConversion{
			Source:           src,
			DelaySeconds:     ci.GetConversionDelaySeconds(),
			EntryPointSource: epSrc,
			EntryPointApp:    epApp,
		}
		if len(data) > 0 {
			conv.Data = base64.StdEncoding.EncodeToString(data)
		}
		conversion = conv
	}
	return forwarded, mentionsEveryone, conversion
}

func extractOrderMessage(m *waProto.Message) (*IncomingOrder, string) {
	ord := m.GetOrderMessage()
	if ord == nil {
		return nil, ""
	}
	info := &IncomingOrder{
		OrderID:         strings.TrimSpace(ord.GetOrderID()),
		Token:           strings.TrimSpace(ord.GetToken()),
		Title:           strings.TrimSpace(ord.GetOrderTitle()),
		Currency:        strings.TrimSpace(ord.GetTotalCurrencyCode()),
		Message:         strings.TrimSpace(ord.GetMessage()),
		SellerJID:       strings.TrimSpace(ord.GetSellerJID()),
		ItemCount:       ord.GetItemCount(),
		TotalAmount1000: ord.GetTotalAmount1000(),
	}
	if ord.Status != nil {
		info.Status = ord.GetStatus().String()
	}
	var parts []string
	header := "Pesanan katalog"
	if info.Title != "" {
		header = "Order: " + info.Title
	}
	if info.ItemCount > 0 {
		header += fmt.Sprintf(" (%d item)", info.ItemCount)
	}
	parts = append(parts, header)
	if info.TotalAmount1000 > 0 {
		amount := info.TotalAmount1000 / 1000
		if info.Currency != "" {
			parts = append(parts, fmt.Sprintf("Total: %s %d", info.Currency, amount))
		} else {
			parts = append(parts, fmt.Sprintf("Total: %d", amount))
		}
	}
	if info.Message != "" {
		parts = append(parts, info.Message)
	}
	return info, strings.Join(parts, "\n")
}
