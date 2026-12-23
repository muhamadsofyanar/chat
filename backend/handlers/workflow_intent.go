// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"gorm.io/gorm"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

const (
	productClarification = "Produk mana yang ingin dipesan?"
	orderCodeQuestion    = "Boleh kirim satu kode pesanan yang ingin diubah? Kodenya diawali ORD-."
	formCodeQuestion     = "Boleh kirim satu kode layanan yang ingin diubah? Kodenya diawali FORM-."
	orderNotFound        = "Pesanan itu belum ditemukan. Bisa cek kembali kode pesanannya?"
)

var (
	workflowRejection      = regexp.MustCompile(`\b(?:(?:belum|blm|tidak|nggak|ngga|ngak|gak|ga|tak|enggak|bukan|gajadi|gk|jangan|batal|batalkan|urung|ragu|jika|kalau|kalo|seandainya|misal|misalnya|andai|atau|mungkin|nanti saja|nanti aja|lihat lihat|pikir dulu|tunda|tunggu dulu|brp|harganya|biayanya|infonya|kira kira|caranya)|(?:sudah|udah|pernah|selesai|belum tentu) (?:saya |aku )?(?:beli|pesan|order|booking|daftar|checkout)|(?:beli|pesan|order|checkout) (?:kemarin|nanti|duluan|sebelumnya))\b`)
	workflowOffer          = regexp.MustCompile(`\b(?:mau|ingin|boleh|siap|lanjut|bisa|perlu|apakah|yuk|bagaimana jika)\b.{0,65}\b(?:pesan|pemesanan|pesankan|memesan|checkout|order|beli|ambil|booking|reservasi|daftar|pendaftaran|jadwalkan|proses)\b`)
	workflowAccept         = regexp.MustCompile(`^(?:(?:iya|ya|boleh|ok|oke|baik|siap|sip|mau|lanjut|lanjutkan|setuju|silakan|pesan|ambil|beli|jadi|order|proses|checkout|saya|aku|tolong|yang|ini|itu|aja|saja|dong|sekarang|kak|min|pak|bu)\s*){1,9}$`)
	workflowDirectiveWords = regexp.MustCompile(`(?i)(?:START|EDIT)_(?:FORM|PRODUCT)`)
	productDirective       = regexp.MustCompile(`(?i)\[\[\s*(START_PRODUCT|EDIT_PRODUCT)\s*:\s*([1-9][0-9]*)\s*\]\]`)
	workflowCode           = regexp.MustCompile(`(?i)\b(?:ORD|FORM|REF)-[A-Z0-9]+(?:-[A-Z0-9]+)*\b`)
	workflowCodeMarker     = regexp.MustCompile(`(?i)\b(?:ORD\b|(?:FORM|REF)\s*[-:#]|(?:FORM|REF)\s+\d)`)
)

func oneWorkflowDirective(reply string) bool {
	return len(workflowDirectiveWords.FindAllString(reply, 2)) == 1 && strings.Count(reply, "[[") == 1 && strings.Count(reply, "]]") == 1
}

func productDirectiveFor(reply, kind string) (uint, bool, bool) {
	if !strings.Contains(strings.ToUpper(reply), kind) {
		return 0, false, false
	}
	parts := productDirective.FindStringSubmatch(reply)
	if len(parts) != 3 || !strings.EqualFold(parts[1], kind) || !oneWorkflowDirective(reply) {
		return 0, true, false
	}
	value, err := strconv.ParseUint(parts[2], 10, strconv.IntSize)
	return uint(value), true, err == nil && value > 0
}

// WhatsApp and the simulator both store paired or separate message rows.
func previousAssistantTurn(history []models.ChatHistory) (models.ChatHistory, bool) {
	if len(history) == 0 {
		return models.ChatHistory{}, false
	}
	previous := services.DeliveredChatContext(history[len(history)-1])
	if previous.Revoked || previous.FromHuman || previous.Reply == "" || (!previous.CreatedAt.IsZero() && time.Since(previous.CreatedAt) > 30*time.Minute) {
		return models.ChatHistory{}, false
	}
	// WhatsApp debounce and the simulator keep inbound and outbound messages
	// in separate rows. Only pair adjacent messages from this same chat.
	if previous.Message == "" && len(history) > 1 {
		inbound := history[len(history)-2]
		if inbound.Revoked || inbound.FromHuman || inbound.Reply != "" || (!inbound.CreatedAt.IsZero() && time.Since(inbound.CreatedAt) > 30*time.Minute) || inbound.Sender != previous.Sender || inbound.AgentID != previous.AgentID {
			return models.ChatHistory{}, false
		}
		previous.Message = inbound.Message
	}
	return previous, true
}

// Only the immediately preceding delivered turn can supply a missing topic.
// Never convert a casual "oke" after a price or a closing into an order.
func workflowCustomerText(latest string, history []models.ChatHistory) string {
	previous, ok := previousAssistantTurn(history)
	if !ok || strings.ContainsAny(latest, "?？") || strings.TrimSpace(previous.Message) == "" {
		return latest
	}
	code := strings.TrimSpace(latest)
	if workflowCode.FindString(code) == code && code != "" && messageHasEditIntent(previous.Message) {
		switch strings.TrimSpace(previous.Reply) {
		case orderCodeQuestion, orderNotFound:
			return "Ubah pesanan " + code
		case formCodeQuestion, serviceMissingSubmission:
			return "Ubah data layanan " + code
		}
	}
	text := serviceWords(latest)
	parts := strings.FieldsFunc(previous.Reply, func(r rune) bool { return r == '!' || r == '?' || r == '？' || r == '.' || r == '\n' })
	if len(parts) == 0 || !workflowAccept.MatchString(text) || !strings.ContainsAny(previous.Reply, "?？") {
		return latest
	}
	question := serviceWords(parts[len(parts)-1])
	if !workflowOffer.MatchString(question) || workflowRejection.MatchString(question) {
		return latest
	}
	if !regexpWorkflowConsent.MatchString(text) {
		return latest
	}
	// Use words from the customer's own prior message that are repeated in
	// the offer. The assistant cannot substitute a different product.
	offer := " " + question + " "
	var topic []string
	for _, word := range strings.Fields(serviceWords(previous.Message)) {
		if !aiFormStopwords[word] && !serviceQuestion.MatchString(word) && !serviceInformationOnly.MatchString(word) && strings.Contains(offer, " "+word+" ") {
			topic = append(topic, word)
		}
	}
	if len(topic) == 0 {
		return latest
	}
	return "Saya mau pesan " + strings.Join(topic, " ")
}

var regexpWorkflowConsent = regexp.MustCompile(`\b(?:iya|ya|boleh|ok|oke|siap|sip|mau|lanjut|lanjutkan|setuju|silakan|pesan|ambil|beli|order|proses|checkout)\b`)

// A transaction code can narrow a selection, never broaden it. A typo or two
// codes must not silently select the latest transaction for that contact.
func requestedWorkflowCode(message string) (string, bool) {
	markers := workflowCodeMarker.FindAllString(message, 2)
	if len(markers) == 0 {
		return "", true
	}
	codes := workflowCode.FindAllStringIndex(message, 2)
	if len(markers) != 1 || len(codes) != 1 {
		return "", false
	}
	code := strings.ToUpper(message[codes[0][0]:codes[0][1]])
	if strings.HasPrefix(message[codes[0][1]:], "-") {
		return "", false
	}
	return code, true
}

func orderForEdit(p models.Product, sender, message string) (models.ProductOrder, string) {
	code, valid := requestedWorkflowCode(message)
	if !valid || (code != "" && !strings.HasPrefix(code, "ORD-")) {
		return models.ProductOrder{}, orderCodeQuestion
	}
	q := database.DB.Where("tenant_id = ? AND agent_id = ? AND sender = ? AND status = ?", p.TenantID, p.AgentID, sender, "confirmed")
	if code != "" {
		q = q.Where("order_code = ?", code)
	}
	if code == "" && productNameMentioned(p.Name, message) {
		q = q.Where("product_id = ?", p.ID)
	}
	var rows []models.ProductOrder
	if err := q.Limit(2).Find(&rows).Error; err != nil || len(rows) == 0 {
		return models.ProductOrder{}, orderNotFound
	}
	if len(rows) != 1 || rows[0].ProductID != p.ID {
		return models.ProductOrder{}, orderCodeQuestion
	}
	return rows[0], ""
}

func submissionForEdit(f models.AIForm, sender, message string) (models.AIFormSubmission, string) {
	code, valid := requestedWorkflowCode(message)
	if !valid || strings.HasPrefix(code, "ORD-") {
		return models.AIFormSubmission{}, formCodeQuestion
	}
	q := database.DB.Where("tenant_id = ? AND agent_id = ? AND sender = ? AND status = ?", f.TenantID, f.AgentID, sender, "submitted")
	if code != "" {
		q = q.Where("code = ?", code)
	}
	if code == "" && mentionsServiceTopic(f, message) {
		q = q.Where("form_id = ?", f.ID)
	}
	var rows []models.AIFormSubmission
	if err := q.Limit(2).Find(&rows).Error; err != nil || len(rows) == 0 {
		return models.AIFormSubmission{}, serviceMissingSubmission
	}
	if len(rows) != 1 || rows[0].FormID != f.ID {
		return models.AIFormSubmission{}, formCodeQuestion
	}
	return rows[0], ""
}

func productNameMentioned(name, text string) bool {
	key := serviceWords(name)
	return key != "" && strings.Contains(" "+serviceWords(text)+" ", " "+key+" ")
}

// Only a customer-supplied name can select a product. Rank full names before
// distinctive topics. Include disabled entries in disambiguation so that an
// unavailable variant never selects another active checkout by accident.
func matchedCatalogItem(agentID uint, message string) (models.Product, bool) {
	var batch []models.Product
	var best models.Product
	score, tie := 0, false
	text := " " + serviceWords(message) + " "
	err := database.DB.Select("id", "name").Where("agent_id = ?", agentID).FindInBatches(&batch, 256, func(_ *gorm.DB, _ int) error {
		for _, p := range batch {
			name := serviceWords(p.Name)
			if name == "" {
				continue
			}
			rank := 0
			if strings.Contains(text, " "+name+" ") {
				rank = 2
			} else {
				// Only omit an introductory action. Variant suffixes such as "A"
				// and "2" are part of the name and must never be discarded.
				for _, prefix := range []string{"penjemputan ", "pemesanan ", "reservasi ", "pendaftaran ", "booking "} {
					if remaining, ok := strings.CutPrefix(name, prefix); ok && strings.Contains(text, " "+remaining+" ") {
						rank = 1
						break
					}
				}
			}
			if rank == 0 {
				continue
			}
			if rank > score {
				best, score, tie = p, rank, false
				continue
			}
			if rank < score {
				continue
			}
			if rank == 2 && name != serviceWords(best.Name) {
				if productNameMentioned(name, best.Name) {
					continue
				}
				if productNameMentioned(best.Name, name) {
					best = p
					continue
				}
			}
			tie = true
		}
		return nil
	}).Error
	if err != nil || score == 0 || tie {
		return models.Product{}, false
	}
	var current models.Product
	if database.DB.Where("agent_id = ? AND id = ? AND name = ?", agentID, best.ID, best.Name).First(&current).Error != nil {
		return models.Product{}, false
	}
	return current, true
}

func customerProduct(agentID uint, message string) (models.Product, bool) {
	p, ok := matchedCatalogItem(agentID, message)
	return p, ok && productHasCheckout(p)
}

func resolveProductStart(agentID, id uint, message string) (models.Product, bool) {
	p, ok := matchProductCheckout(agentID, message)
	return p, ok && p.ID == id
}

func resolveServiceStart(agentID uint, reply, message string) (models.AIForm, bool) {
	form, ok := resolveStartFormTarget(agentID, reply)
	if !ok || !allowServiceStart(form, message) {
		return models.AIForm{}, false
	}
	match, unique := matchAIForm(agentID, message)
	return form, unique && match.ID == form.ID
}

// Only one server-selected transaction can be proposed to the planner. This
// is separate from persona, catalog facts, approvals and customer history.
func suggestedWorkflow(agentID uint, message string) services.WorkflowOption {
	if !canStartAIForm(message) {
		return services.WorkflowOption{}
	}
	edit := canEditAIForm(message)
	action := "START"
	if edit {
		action = "EDIT"
	}
	if productCheckoutIntent(message) || edit {
		if p, found := matchedCatalogItem(agentID, message); found {
			if !productHasCheckout(p) {
				return services.WorkflowOption{}
			}
			return services.WorkflowOption{Directive: fmt.Sprintf("[[%s_PRODUCT:%d]]", action, p.ID), Name: p.Name}
		}
	}
	if f, ok := matchAIForm(agentID, message); ok {
		return services.WorkflowOption{Directive: fmt.Sprintf("[[%s_FORM:%d]]", action, f.ID), Name: f.Name}
	}
	return services.WorkflowOption{}
}

// A customer explicitly asking to edit a particular code needs no model to
// guess the item or read past orders. Return a directive only after matching
// the authenticated number and sender. Opening the draft checks them again.
func explicitCodeEdit(agent models.Agent, sender, message string, dryRun bool) string {
	if !canEditAIForm(message) || !workflowCodeMarker.MatchString(message) {
		return ""
	}
	code, valid := requestedWorkflowCode(message)
	if strings.HasPrefix(code, "ORD-") || strings.Contains(strings.ToUpper(message), "ORD-") {
		if !valid || code == "" {
			return orderCodeQuestion
		}
		if dryRun {
			return orderNotFound
		}
		var order models.ProductOrder
		if database.DB.Select("product_id").Where("tenant_id = ? AND agent_id = ? AND sender = ? AND order_code = ? AND status = ?", agent.TenantID, agent.ID, sender, code, "confirmed").First(&order).Error != nil {
			return orderNotFound
		}
		if named, ok := matchedCatalogItem(agent.ID, message); ok && named.ID != order.ProductID {
			return orderCodeQuestion
		}
		return fmt.Sprintf("[[EDIT_PRODUCT:%d]]", order.ProductID)
	}
	if !valid || code == "" {
		return formCodeQuestion
	}
	if dryRun {
		return serviceMissingSubmission
	}
	var row models.AIFormSubmission
	if database.DB.Select("form_id").Where("tenant_id = ? AND agent_id = ? AND sender = ? AND code = ? AND status = ?", agent.TenantID, agent.ID, sender, code, "submitted").First(&row).Error != nil {
		return serviceMissingSubmission
	}
	if named, ok := matchAIForm(agent.ID, message); ok && named.ID != row.FormID {
		return formCodeQuestion
	}
	return fmt.Sprintf("[[EDIT_FORM:%d]]", row.FormID)
}
