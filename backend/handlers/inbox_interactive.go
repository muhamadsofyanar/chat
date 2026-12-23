// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// Only references travel back from the composer. Never accept a client-supplied
// answer, price or WhatsApp button ID. The revision binds a choice to this number.
type inboxOptionRef struct {
	ID       uint   `json:"id"`
	Revision string `json:"revision"`
}
type inboxOption struct {
	inboxOptionRef
	Title  string `json:"title"`
	Price  string `json:"price,omitempty"`
	answer string
}
type inboxInteractiveRequest struct {
	Kind     string           `json:"kind"`
	Body     string           `json:"body"`
	Options  []inboxOptionRef `json:"options"`
	TextOnly bool             `json:"text_only"`
}

var errMenuChanged = errors.New("Pilihan sudah berubah. Buka kembali daftar dan pilih ulang.")

func inboxOptions(id uint, kind, search string, ids []uint) ([]inboxOption, error) {
	result := make([]inboxOption, 0)
	account := activeOrStoredAccount(id)
	q := database.DB.Where("agent_id = ?", id).Limit(40)
	if len(ids) > 0 {
		q = q.Where("id IN ?", ids)
	}
	add := func(key uint, title, price, answer string) {
		title = strings.Join(strings.Fields(title), " ")
		answer = strings.TrimSpace(answer)
		if title == "" || answer == "" || utf8.RuneCountInString(answer) > 4096 {
			return
		}
		rev := services.FollowUpKey("inbox-option", fmt.Sprint(id), account, kind, fmt.Sprint(key), title, price, answer)[:32]
		result = append(result, inboxOption{inboxOptionRef{key, rev}, truncateChatPreview(title, 100), price, answer})
	}
	switch kind {
	case "buttons":
		// Only reviewed customer-facing FAQs can be used as literal replies.
		now := time.Now()
		var rows []models.Knowledge
		q = q.Select("id, question, answer").Where("active = ? AND review_status = ? AND scope = ? AND verified_at IS NOT NULL", true, "published", "general").
			Where("(effective_from IS NULL OR effective_from <= ?) AND (effective_until IS NULL OR effective_until > ?)", now, now)
		if search != "" {
			q = q.Where("LOWER(question) LIKE ?", "%"+strings.ToLower(search)+"%")
		}
		if err := q.Order("priority DESC, id DESC").Find(&rows).Error; err != nil {
			return nil, err
		}
		for _, k := range rows {
			add(k.ID, k.Question, "", k.Answer)
		}
	case "list":
		var rows []models.Product
		if search != "" {
			q = q.Where("LOWER(name) LIKE ?", "%"+strings.ToLower(search)+"%")
		}
		if err := q.Select("id,name,price,description").Order("name,id").Find(&rows).Error; err != nil {
			return nil, err
		}
		for _, p := range rows {
			add(p.ID, p.Name, p.Price, buildProductCaption(p))
		}
	default:
		return nil, errors.New("Jenis pilihan tidak valid.")
	}
	return result, nil
}

func InboxInteractiveOptions(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	kind, search := c.Query("kind"), strings.TrimSpace(c.Query("q"))
	if kind != "list" && kind != "buttons" || utf8.RuneCountInString(search) > 100 {
		c.JSON(400, gin.H{"error": "Periksa pencarian."})
		return
	}
	options, err := inboxOptions(id, kind, search, nil)
	if err != nil {
		c.JSON(500, gin.H{"error": "Daftar belum tersedia."})
		return
	}
	c.JSON(200, gin.H{"data": options})
}

func (r inboxOptionRef) action(sender string) string {
	return "clpick:" + services.FollowUpKey(sender, r.Revision)[:32]
}
func buildInboxMenu(id uint, sender string, req inboxInteractiveRequest) (services.Outbound, error) {
	body := strings.TrimSpace(req.Body)
	out := services.Outbound{To: sender, Type: "interactive"}
	if services.IsGroupJID(sender) || body == "" || utf8.RuneCountInString(body) > 500 {
		return out, errors.New("Isi pesan pribadi maksimal 500 karakter.")
	}
	spec := &services.InteractiveReply{Kind: req.Kind, Label: "Lihat produk"}
	switch req.Kind {
	case "location":
		if len(req.Options) != 0 {
			return out, errMenuChanged
		}
		body += "\n\nAnda juga bisa membagikan titik lewat menu Lokasi."
	case "list", "buttons":
		count := len(req.Options)
		if count < 1 || count > 10 || req.Kind == "buttons" && count > 3 {
			return out, errMenuChanged
		}
		ids := make([]uint, 0, count)
		for _, r := range req.Options {
			ids = append(ids, r.ID)
		}
		rows, err := inboxOptions(id, req.Kind, "", ids)
		if err != nil || len(rows) != count {
			return out, errMenuChanged
		}
		byID := make(map[uint]inboxOption, count)
		for _, o := range rows {
			byID[o.ID] = o
		}
		for i, r := range req.Options {
			o, ok := byID[r.ID]
			if !ok || o.Revision != r.Revision {
				return out, errMenuChanged
			}
			delete(byID, r.ID)
			body += fmt.Sprintf("\n%d. %s", i+1, strings.TrimSpace(o.Title+" "+o.Price))
			action := r.action(sender)
			if req.Kind == "buttons" {
				out.Type = "buttons"
				label := fmt.Sprintf("%d. %s", i+1, truncateChatPreview(o.Title, 16))
				out.Buttons = append(out.Buttons, services.ReplyButton{ID: action, Text: label})
			} else {
				spec.Items = append(spec.Items, services.CatalogItem{ID: r.ID, ActionID: action, Name: truncateChatPreview(o.Title, 23), Price: truncateChatPreview(o.Price, 71)})
			}
		}
		body += "\n\nBalas *Pilihan 1* untuk pilihan pertama, atau ganti angkanya."
	default:
		return out, errMenuChanged
	}
	if utf8.RuneCountInString(body) > 1024 {
		return out, errors.New("Pesan terlalu panjang. Ringkas teks atau kurangi pilihan.")
	}
	spec.Body, out.Text = body, body
	if req.TextOnly {
		out.Type = "text"
		out.Buttons = nil
	} else if out.Type == "interactive" {
		out.Interactive = spec
	}
	return out, nil
}

func inboxPickIndex(text string) int {
	fields := strings.Fields(text)
	if len(fields) != 2 || !strings.EqualFold(fields[0], "pilihan") {
		return 0
	}
	n, err := strconv.Atoi(fields[1])
	if err != nil || n < 1 || n > 10 || fields[1] != strconv.Itoa(n) {
		return 0
	}
	return n
}

// A pick is scoped to a sent, unedited menu in this chat. An unquoted
// numeric fallback applies only to the last outgoing message.
func resolveInboxPick(id uint, sender string, in services.IncomingMessage) (string, bool) {
	native := strings.HasPrefix(in.ActionID, "clpick:")
	index := inboxPickIndex(in.Text)
	if !native && (in.ActionID != "" || index == 0 || in.MediaType != "") {
		return "", false
	}
	const changed = "Pilihan ini sudah berubah. Minta daftar terbaru, ya."
	var row models.ChatHistory
	q := database.DB.Select("interactive_json, created_at, revoked, edited_at, wa_msg_id, delivery_status").
		Where("agent_id = ? AND sender = ? AND reply <> ''", id, sender)
	if in.ReplyTo != "" {
		q = q.Where("wa_msg_id = ?", in.ReplyTo)
	}
	if q.Order("created_at DESC,id DESC").Limit(1).Find(&row).Error != nil || row.InteractiveJSON == "" {
		if native {
			return changed, true
		}
		return "", false
	}
	var menu inboxInteractiveRequest
	if row.Revoked || row.EditedAt != nil || !inboxMessageSent(row) || time.Since(row.CreatedAt) > 24*time.Hour ||
		json.Unmarshal([]byte(row.InteractiveJSON), &menu) != nil {
		return changed, true
	}
	for i, ref := range menu.Options {
		if native && (menu.TextOnly || ref.action(sender) != in.ActionID) || !native && i+1 != index {
			continue
		}
		rows, err := inboxOptions(id, menu.Kind, "", []uint{ref.ID})
		if err == nil && len(rows) == 1 && rows[0].Revision == ref.Revision {
			return rows[0].answer, true
		}
		break
	}
	return changed, true
}
