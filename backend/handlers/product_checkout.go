// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
)

const checkoutSessionTTL = 24 * time.Hour

type productButtonConfig = services.ProductButtonConfig
type checkoutStepConfig = services.CheckoutStepConfig

func defaultProductButtons() []productButtonConfig { return services.DefaultProductButtons() }
func defaultCheckoutSteps() []checkoutStepConfig {
	return services.DefaultCheckoutStepsForType("physical")
}
func parseProductButtons(p models.Product) []productButtonConfig {
	return services.ParseProductButtons(p)
}
func parseProductButtonsJSON(raw string) []productButtonConfig {
	return services.ParseProductButtonsJSON(raw)
}

func productButtonDisplayText(button productButtonConfig) string {
	icon := strings.TrimSpace(button.Icon)
	if icon == "none" {
		return strings.TrimSpace(button.Label)
	}
	if icon == "" {
		switch button.Action {
		case "checkout":
			icon = "🛒"
		case "ai":
			icon = "💬"
		case "handoff":
			icon = "👤"
		default:
			icon = "ℹ️"
		}
	}
	return strings.TrimSpace(icon + " " + strings.TrimSpace(button.Label))
}

func parseCheckoutSteps(p models.Product) []checkoutStepConfig { return services.ParseCheckoutSteps(p) }

func validateProductConfig(buttonsJSON, stepsJSON string) error {
	return services.ValidateProductConfig(buttonsJSON, stepsJSON)
}

type productInteractionResult struct {
	handled         bool
	reply           string
	buttons         []services.ReplyButton
	handoff         bool
	aiContext       string
	requiredHandoff bool
}

func inCheckoutContext(agentID uint, sender, actionID string) bool {
	if strings.HasPrefix(actionID, "product:") || strings.HasPrefix(actionID, "checkout:") {
		return true
	}
	var session models.ProductCheckoutSession
	if database.DB.Where("agent_id = ? AND sender = ? AND status IN ?", agentID, sender, []string{"collecting", "confirming"}).First(&session).Error != nil {
		return false
	}
	return time.Now().Before(session.ExpiresAt)
}

func clearProductCheckoutSession(agentID uint, sender string) {
	database.DB.Model(&models.ProductCheckoutSession{}).
		Where("agent_id = ? AND sender = ? AND status IN ?", agentID, sender, []string{"collecting", "confirming"}).
		Update("status", "cancelled")
}

func handleProductInteraction(agentID uint, sender, text, actionID string) productInteractionResult {
	if strings.HasPrefix(actionID, "product:") {
		return handleProductButton(agentID, sender, actionID)
	}
	if actionID != "" && !strings.HasPrefix(actionID, "checkout:") {
		return productInteractionResult{}
	}
	var session models.ProductCheckoutSession
	if database.DB.Where("agent_id = ? AND sender = ? AND status IN ?", agentID, sender, []string{"collecting", "confirming"}).First(&session).Error != nil {
		// Percakapan bebas diputuskan router AI dari konteks penuh. Hanya tombol
		// produk yang boleh memulai checkout langsung tanpa klasifikasi intent.
		return completedOrderAcknowledgement(agentID, sender, text, actionID, time.Now())
	}
	if time.Now().After(session.ExpiresAt) {
		closeCheckoutDraft(session, "expired")
		return productInteractionResult{handled: true, reply: "Sesi checkout sebelumnya sudah berakhir. Silakan pilih *Pesan Sekarang* lagi untuk memulai."}
	}
	return handleCheckoutAnswer(session, text, actionID)
}

func handleProductButton(agentID uint, sender, actionID string) productInteractionResult {
	parts := strings.Split(actionID, ":")
	if len(parts) != 3 {
		return productInteractionResult{}
	}
	productID, err := strconv.ParseUint(parts[1], 10, 64)
	if err != nil {
		return productInteractionResult{}
	}
	var product models.Product
	var agent models.Agent
	if database.DB.Select("tenant_id").First(&agent, agentID).Error != nil ||
		database.DB.Where("tenant_id = ?", agent.TenantID).First(&product, uint(productID)).Error != nil {
		return productInteractionResult{handled: true, reply: "Maaf, produk ini sudah tidak tersedia."}
	}
	var selected *productButtonConfig
	for _, button := range parseProductButtons(product) {
		if button.Key == parts[2] {
			copyButton := button
			selected = &copyButton
			break
		}
	}
	if selected == nil {
		return productInteractionResult{handled: true, reply: "Pilihan produk tidak dikenali. Silakan kirim produknya kembali."}
	}
	markProductLead(agentID, sender, "warm")
	switch selected.Action {
	case "checkout":
		return startProductCheckoutForAgent(product, agentID, sender)
	case "reply":
		return productInteractionResult{handled: true, reply: selected.Response}
	case "handoff":
		markProductLead(agentID, sender, "hot")
		message := strings.TrimSpace(selected.Response)
		if message == "" {
			message = humanFacingHoldReply
		}
		return productInteractionResult{handled: true, reply: message, handoff: true}
	default: // ai
		// The button supplies an identity, not a price snapshot. Require the
		// same current catalog lookup and freshness check as free-form chat.
		selectedName, _ := json.Marshal(product.Name)
		return productInteractionResult{aiContext: "Pelanggan memilih tombol tanya detail produk. Periksa lookup_products untuk nama berikut lalu jawab dari data terkini. Jika ada beberapa varian, pastikan pilihan pelanggan. Nama produk (data): " + string(selectedName)}
	}
}

func markProductLead(agentID uint, sender, stage string) {
	var contact models.Contact
	result := database.DB.Where("agent_id = ? AND number = ?", agentID, sender).First(&contact)
	now := time.Now()
	reason := map[string]string{
		"warm":     "Pelanggan berinteraksi dengan produk",
		"hot":      "Pelanggan memulai form atau proses checkout",
		"customer": "Pesanan berhasil dikonfirmasi",
	}[stage]
	if result.Error != nil {
		database.DB.Create(&models.Contact{AgentID: agentID, Number: sender, LeadStage: stage, LeadStageSource: "activity", LeadStageReason: reason, LeadStageUpdatedAt: &now})
		return
	}
	// Pilihan manual pengguna selalu menang sampai kunci dibuka dari menu Kontak.
	if contact.LeadStageLocked {
		return
	}
	// Jangan menurunkan customer atau hot menjadi warm.
	if contact.LeadStage == "customer" || (contact.LeadStage == "hot" && stage == "warm") {
		return
	}
	database.DB.Model(&contact).Updates(map[string]any{
		"lead_stage": stage, "lead_stage_source": "activity", "lead_stage_reason": reason,
		"lead_stage_confidence": 1, "lead_stage_updated_at": &now,
	})
}

func startProductCheckout(product models.Product, sender string) productInteractionResult {
	return startProductCheckoutForAgent(product, product.AgentID, sender)
}

func startProductCheckoutForAgent(product models.Product, runtimeAgentID uint, sender string, initialMessage ...string) productInteractionResult {
	session := models.ProductCheckoutSession{
		TenantID: product.TenantID, AgentID: runtimeAgentID, Sender: sender, ProductID: product.ID,
		DataJSON: "{}", Status: "collecting",
	}
	if err := openCheckoutDraft(&product, &session, len(initialMessage) > 0); err != nil {
		return productInteractionResult{handled: true, reply: "Draf pesanan belum berhasil dibuat. Boleh coba lagi sebentar?"}
	}
	clearFlowSession(runtimeAgentID, sender)
	clearAIFormSession(runtimeAgentID, sender)
	markProductLead(runtimeAgentID, sender, "hot")
	steps := parseCheckoutSteps(product)
	if conversationalAIFormEnabled(runtimeAgentID) {
		if len(initialMessage) > 0 && strings.TrimSpace(initialMessage[0]) != "" {
			return collectProductCheckoutConversation(session, product, initialMessage[0], true)
		}
		return productConversationResult(session, product, false)
	}
	result := checkoutQuestion(session, product, steps[0], 0)
	return result
}

func startProductOrderEdit(product models.Product, order models.ProductOrder, runtimeAgentID uint, sender string) productInteractionResult {
	data := map[string]string{}
	if order.ID == 0 || order.AgentID != runtimeAgentID || order.Sender != sender || order.ProductID != product.ID || order.Status != "confirmed" || json.Unmarshal([]byte(order.DataJSON), &data) != nil || data == nil {
		return productInteractionResult{handled: true, reply: "Pesanan ini belum bisa diubah. Periksa kembali kode pesanan."}
	}
	data["_edit_order_version"] = orderVersion(order)
	data["_edit_order_id"] = strconv.FormatUint(uint64(order.ID), 10)
	encoded, _ := json.Marshal(data)
	steps := parseCheckoutSteps(product)
	session := models.ProductCheckoutSession{
		TenantID: product.TenantID, AgentID: runtimeAgentID, Sender: sender, ProductID: product.ID,
		StepIndex: len(steps), DataJSON: string(encoded), Status: "confirming", ExpiresAt: time.Now().Add(checkoutSessionTTL),
	}
	if err := openCheckoutDraft(&product, &session, true); err != nil {
		return productInteractionResult{handled: true, reply: "Perubahan belum bisa disiapkan. Pesanan sebelumnya tetap tersimpan."}
	}
	clearFlowSession(runtimeAgentID, sender)
	clearAIFormSession(runtimeAgentID, sender)
	result := checkoutConfirmation(session, product, steps, conversationalAIFormEnabled(session.AgentID))
	result.reply = "Ini data pesanan *" + order.OrderCode + "*. Bagian mana yang ingin diubah?\n\n" + result.reply
	return result
}

func productHasCheckout(p models.Product) bool { return services.ProductHasCheckout(p) }

func productCheckoutIntent(text string) bool {
	if !canStartAIForm(text) || messageHasEditIntent(text) {
		return false
	}
	tokens := aiFormTokens(text)
	for _, token := range tokens {
		switch token {
		case "beli", "belikan", "membeli", "pesan", "pesankan", "memesan", "order", "checkout", "booking", "daftar", "ambil", "sewa", "donasi", "sedekah", "jemput", "penjemputan":
			return true
		}
	}
	return false
}

// matchProductCheckout menangani niat yang sudah jelas tanpa menunggu model AI.
// Nama produk wajib cocok agar pertanyaan informasi biasa tidak langsung membuka form.
func matchProductCheckout(agentID uint, text string) (models.Product, bool) {
	if !productCheckoutIntent(text) {
		return models.Product{}, false
	}
	return customerProduct(agentID, text)
}

func productDirectiveID(reply string) (uint, bool, bool) {
	return productDirectiveFor(reply, "START_PRODUCT")
}
func editProductDirectiveID(reply string) (uint, bool, bool) {
	return productDirectiveFor(reply, "EDIT_PRODUCT")
}

func productEditResult(product models.Product, sender, latest string) productInteractionResult {
	order, notice := orderForEdit(product, sender, latest)
	if notice != "" {
		return productInteractionResult{handled: true, reply: notice}
	}
	return startProductOrderEdit(product, order, product.AgentID, sender)
}

func handleProductCheckoutDirective(agentID uint, sender, reply string, initialMessage ...string) (productInteractionResult, bool) {
	latest := ""
	if len(initialMessage) > 0 {
		latest = initialMessage[0]
	}
	if id, found, valid := editProductDirectiveID(reply); found {
		var product models.Product
		if !valid || !canEditAIForm(latest) || database.DB.Where("agent_id = ? AND id = ?", agentID, id).First(&product).Error != nil || !productHasCheckout(product) {
			return productInteractionResult{handled: true, reply: orderCodeQuestion}, true
		}
		return productEditResult(product, sender, latest), true
	}
	id, found, valid := productDirectiveID(reply)
	if !found {
		return productInteractionResult{}, false
	}
	if valid {
		if p, ok := resolveProductStart(agentID, id, latest); ok {
			return startProductCheckoutForAgent(p, agentID, sender, latest), true
		}
	}
	return productInteractionResult{handled: true, reply: productClarification}, true
}

func startProductFromFreeCollection(agentID uint, sender, latestUser, reply string) (productInteractionResult, bool) {
	p, ok := matchProductFromFreeCollection(agentID, latestUser, reply)
	if !ok {
		return productInteractionResult{}, false
	}
	if messageHasEditIntent(latestUser) {
		return productEditResult(p, sender, latestUser), true
	}
	return startProductCheckoutForAgent(p, agentID, sender, latestUser), true
}

func matchProductFromFreeCollection(agentID uint, latestUser, reply string) (models.Product, bool) {
	if workflowDirectiveWords.MatchString(reply) || !replyRequestsStructuredData(reply) || (!productCheckoutIntent(latestUser) && !canEditAIForm(latestUser)) {
		return models.Product{}, false
	}
	p, ok := customerProduct(agentID, latestUser)
	return p, ok && replyOverlapsCheckoutFields(p, reply)
}

func replyOverlapsCheckoutFields(product models.Product, reply string) bool {
	replyTokens := aiFormTokens(reply)
	for _, step := range parseCheckoutSteps(product) {
		if aiFormOverlapScore(replyTokens, aiFormTokens(step.Label), 1) > 0 {
			return true
		}
	}
	return false
}

func checkoutQuestion(session models.ProductCheckoutSession, product models.Product, step checkoutStepConfig, index int) productInteractionResult {
	prefix := fmt.Sprintf("Checkout *%s* · langkah %d/%d\n", product.Name, index+1, len(parseCheckoutSteps(product)))
	reply := prefix + strings.TrimSpace(step.Label) + "\n\nKetik *batal* untuk membatalkan"
	if index > 0 {
		reply += " · *kembali* untuk langkah sebelumnya"
	}
	buttons := []services.ReplyButton{}
	if step.Type == "select" && len(step.Options) <= 3 {
		for optionIndex, option := range step.Options {
			buttons = append(buttons, services.ReplyButton{
				ID: checkoutOption(session, step, index, optionIndex), Text: option,
			})
		}
	} else if step.Type == "select" {
		var lines []string
		for optionIndex, option := range step.Options {
			lines = append(lines, fmt.Sprintf("%d. %s", optionIndex+1, option))
		}
		reply = prefix + strings.TrimSpace(step.Label) + "\n\n" + strings.Join(lines, "\n") + "\n\nBalas nomor atau nama pilihannya. Ketik *batal* untuk membatalkan."
	}
	return productInteractionResult{handled: true, reply: reply, buttons: buttons}
}

func handleCheckoutAnswer(session models.ProductCheckoutSession, text, actionID string) productInteractionResult {
	prior := session
	var product models.Product
	if database.DB.Where("tenant_id = ?", session.TenantID).First(&product, session.ProductID).Error != nil || !productHasCheckout(product) {
		closeCheckoutDraft(session, "cancelled")
		return productInteractionResult{handled: true, reply: "Pemesanan produk ini sudah tidak tersedia."}
	}
	data := checkoutData(session)
	if data[checkoutAIKey] == "true" && (!conversationalAIFormEnabled(session.AgentID) || product.AgentID != session.AgentID) {
		closeCheckoutDraft(session, "cancelled")
		return productInteractionResult{handled: true}
	}
	if version := data[checkoutSchemaKey]; version != "" && version != checkoutSchema(product) {
		closeCheckoutDraft(session, "cancelled")
		return productInteractionResult{handled: true, reply: "Data yang diperlukan sudah berubah. Silakan mulai pesanan baru."}
	}
	steps := parseCheckoutSteps(product)
	normalized := strings.ToLower(strings.TrimSpace(text))
	if actionID != "" {
		normalized = ""
		accepted := false
		if session.Status == "confirming" {
			for _, action := range []string{"confirm", "edit", "cancel"} {
				if actionID == checkoutAction(session, action) {
					accepted = true
					break
				}
			}
		} else if session.StepIndex >= 0 && session.StepIndex < len(steps) {
			step := steps[session.StepIndex]
			if step.Type == "select" {
				for i, option := range step.Options {
					if actionID == checkoutOption(session, step, session.StepIndex, i) {
						accepted = true
						text = option
						break
					}
				}
			}
		}
		if !accepted {
			return staleCheckout()
		}
	}
	if actionID == checkoutAction(session, "cancel") || normalized == "batal" || normalized == "cancel" {
		if !closeCheckoutDraft(session, "cancelled") {
			return staleCheckout()
		}
		if data["_edit_order_id"] != "" {
			return productInteractionResult{handled: true, reply: "Perubahan dibatalkan. Pesanan sebelumnya tetap tersimpan."}
		}
		return productInteractionResult{handled: true, reply: "Pemesanan *" + product.Name + "* dibatalkan."}
	}
	if actionID == checkoutAction(session, "confirm") || (actionID == "" && session.Status == "confirming" && isAIFormConfirmationMessage(text)) {
		return confirmProductOrder(session, product, steps)
	}
	if actionID == checkoutAction(session, "edit") || normalized == "ubah data" {
		session.StepIndex = 0
		session.Status = "collecting"
		natural := conversationalAIFormEnabled(session.AgentID)
		if natural {
			session.StepIndex = len(steps)
			session.DataJSON = beginConversationEdit(session.DataJSON)
		}
		if !saveCheckoutDraft(prior, &session, product) {
			return staleCheckout()
		}
		if natural {
			return productConversationResult(session, product, false)
		}
		return checkoutQuestion(session, product, steps[0], 0)
	}
	if normalized == "kembali" || normalized == "back" {
		if session.StepIndex > 0 {
			session.StepIndex--
			session.Status = "collecting"
			if !saveCheckoutDraft(prior, &session, product) {
				return staleCheckout()
			}
		}
		if conversationalAIFormEnabled(session.AgentID) {
			return productConversationResult(session, product, false)
		}
		if session.StepIndex >= 0 && session.StepIndex < len(steps) {
			return checkoutQuestion(session, product, steps[session.StepIndex], session.StepIndex)
		}
		return checkoutQuestion(session, product, steps[0], 0)
	}
	if actionID == "" && conversationalAIFormEnabled(session.AgentID) {
		return collectProductCheckoutConversation(session, product, text, false)
	}
	if session.Status == "confirming" || session.StepIndex < 0 || session.StepIndex >= len(steps) {
		// Recheck every field before returning a summary, including after a
		// price/setting change or when a formerly conversational session resumes.
		return reviewProductDraft(session, product, false)
	}
	step := steps[session.StepIndex]
	if actionID == "" && isGenericGreetingMessage(text) {
		return checkoutQuestion(session, product, step, session.StepIndex)
	}
	answer, valid := checkoutAnswerValue(step, text)
	if !valid {
		result := checkoutQuestion(session, product, step, session.StepIndex)
		result.reply = "Jawaban belum sesuai. " + result.reply
		return result
	}
	data[step.Key] = answer
	delete(data, "_incomplete_"+step.Key)
	encoded, _ := json.Marshal(data)
	session.StepIndex++
	session.DataJSON = string(encoded)
	if session.StepIndex >= len(steps) {
		session.Status = "confirming"
	}
	if !saveCheckoutDraft(prior, &session, product) {
		return staleCheckout()
	}
	if session.Status == "confirming" {
		return checkoutConfirmation(session, product, steps)
	}
	return checkoutQuestion(session, product, steps[session.StepIndex], session.StepIndex)
}

func handleCheckoutImageAnswer(agentID uint, sender, answer, messageID string, needsHuman bool) (productInteractionResult, bool, bool) {
	var session models.ProductCheckoutSession
	if database.DB.Where("agent_id = ? AND sender = ? AND status = ?", agentID, sender, "collecting").First(&session).Error != nil || time.Now().After(session.ExpiresAt) {
		return productInteractionResult{}, false, false
	}
	var product models.Product
	if database.DB.Where("tenant_id = ?", session.TenantID).First(&product, session.ProductID).Error != nil {
		return productInteractionResult{}, false, false
	}
	steps := parseCheckoutSteps(product)
	if session.StepIndex < 0 || session.StepIndex >= len(steps) {
		return reviewProductDraft(session, product, false), true, false
	}
	step := steps[session.StepIndex]
	if _, valid := checkoutAnswerValue(step, answer); !valid {
		result := checkoutQuestion(session, product, step, session.StepIndex)
		result.reply = "Isi foto belum dapat dijadikan jawaban yang sesuai. " + result.reply
		return result, true, false
	}
	data := map[string]string{}
	_ = json.Unmarshal([]byte(session.DataJSON), &data)
	if messageID != "" {
		data["_media_"+step.Key] = messageID
	}
	if needsHuman {
		data["_vision_needs_human"] = "true"
	}
	encoded, _ := json.Marshal(data)
	prior := session
	session.DataJSON = string(encoded)
	if !saveCheckoutDraft(prior, &session, product) {
		return staleCheckout(), true, false
	}
	return handleCheckoutAnswer(session, answer, ""), true, true
}

func checkoutAnswerValue(step checkoutStepConfig, text string) (string, bool) {
	value := strings.TrimSpace(text)
	if !step.Required && strings.EqualFold(value, "lewati") {
		return "", true
	}
	if value == "" {
		return "", !step.Required
	}
	switch step.Type {
	case "number":
		n, err := strconv.Atoi(value)
		return value, err == nil && n > 0 && n <= 999
	case "select":
		if n, err := strconv.Atoi(value); err == nil && n >= 1 && n <= len(step.Options) {
			return step.Options[n-1], true
		}
		for _, option := range step.Options {
			if strings.EqualFold(strings.TrimSpace(option), value) {
				return option, true
			}
		}
		return "", false
	default:
		return value, len([]rune(value)) <= 1000
	}
}

func checkoutSummary(product models.Product, steps []checkoutStepConfig, dataJSON string) string {
	data := map[string]string{}
	_ = json.Unmarshal([]byte(dataJSON), &data)
	lines := []string{"*Ringkasan Pesanan*", "Produk: " + product.Name}
	if product.Price != "" {
		lines = append(lines, "Harga: "+product.Price)
	}
	for index, step := range steps {
		value := strings.TrimSpace(data[step.Key])
		if value == "" {
			continue
		}
		label := aiFormFieldLabel(aiFormStepConfig{Key: step.Key, Label: step.Label, Type: step.Type}, index)
		if data["_media_"+step.Key] != "" {
			value += " (foto terlampir)"
		}
		lines = append(lines, label+": "+value)
	}
	return strings.Join(lines, "\n")
}

func checkoutConfirmation(session models.ProductCheckoutSession, product models.Product, steps []checkoutStepConfig, natural ...bool) productInteractionResult {
	summary := checkoutSummary(product, steps, session.DataJSON)
	result := productInteractionResult{
		handled: true,
		reply:   summary + "\n\nSudah benar? Balas *ya* untuk konfirmasi atau sebutkan bagian yang ingin diubah.",
		buttons: []services.ReplyButton{
			{ID: checkoutAction(session, "confirm"), Text: "Data sudah benar"},
			{ID: checkoutAction(session, "edit"), Text: "Ubah data"},
			{ID: checkoutAction(session, "cancel"), Text: "Batalkan"},
		},
	}
	if len(natural) > 0 && natural[0] {
		result.buttons = nil // Use natural replies instead of unsupported native-flow cards.
	}
	return result
}

func ListProductOrders(c *gin.Context) {
	agentID, ok := resolveAgent(c)
	if !ok {
		return
	}
	var orders []models.ProductOrder
	database.DB.Preload("Product").Where("agent_id = ?", agentID).Order("id desc").Limit(100).Find(&orders)
	c.JSON(200, gin.H{"data": orders})
}
