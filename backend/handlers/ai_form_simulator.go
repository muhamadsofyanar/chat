// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"encoding/json"
	"strings"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// Simulation state lives in the test browser, never in customer sessions or
// submissions. Every turn rechecks the service against the authenticated agent.
type aiFormSimulation struct {
	FormID    uint              `json:"form_id"`
	ProductID uint              `json:"product_id,omitempty"`
	Data      map[string]string `json:"data"`
	StepIndex int               `json:"step_index"`
	Status    string            `json:"status"`
	Schema    string            `json:"schema,omitempty"`
	Review    string            `json:"review,omitempty"`
}

func simulateAIForm(ctx context.Context, agent models.Agent, state *aiFormSimulation, message string, initial bool, histories ...[]models.ChatHistory) (aiFormRuntimeResult, *aiFormSimulation) {
	if state == nil {
		return aiFormRuntimeResult{}, nil
	}
	var form models.AIForm
	var product models.Product
	if state.ProductID > 0 {
		if state.FormID != 0 || database.DB.Where("id = ? AND agent_id = ?", state.ProductID, agent.ID).First(&product).Error != nil || !productHasCheckout(product) {
			return aiFormRuntimeResult{handled: true, reply: "Produk ini tidak tersedia. Mulai ulang simulasi untuk mencoba produk lain."}, nil
		}
		form = productConversationForm(product)
	} else if database.DB.Where("id = ? AND agent_id = ? AND enabled = ?", state.FormID, agent.ID, true).First(&form).Error != nil {
		return aiFormRuntimeResult{handled: true, reply: "Layanan ini tidak tersedia. Mulai ulang simulasi untuk mencoba layanan lain."}, nil
	}
	steps := parseAIFormSteps(form)
	schema := draftFingerprint(form.ID, form.Name, form.Goal, steps)
	if state.ProductID > 0 {
		schema = checkoutSchema(product)
	}
	if state.Schema != "" && state.Schema != schema {
		return aiFormRuntimeResult{handled: true, reply: "Data yang diperlukan berubah. Mulai ulang simulasi."}, nil
	}
	state.Schema = schema
	validate := func(step aiFormStepConfig, value string) (string, bool) {
		if state.ProductID > 0 {
			return checkoutAnswerValue(checkoutStepConfig{Key: step.Key, Label: step.Label, Type: step.Type, Required: step.Required, Options: step.Options}, value)
		}
		return aiFormAnswerValue(step, value)
	}
	data := map[string]string{}
	for _, step := range steps {
		if value, valid := validate(step, state.Data[step.Key]); valid && value != "" {
			data[step.Key] = value
			if state.Data["_incomplete_"+step.Key] == "true" {
				data["_incomplete_"+step.Key] = "true"
			}
		}
	}
	if target := state.Data[conversationEditKey]; target != "" {
		if target == "*" {
			data[conversationEditKey] = target
		}
		for _, step := range steps {
			if target == step.Key {
				data[conversationEditKey] = target
			}
		}
	}
	state.Data = data
	productReview := func() aiFormRuntimeResult {
		raw, _ := json.Marshal(data)
		state.Review = checkoutReview(product, string(raw))
		shown := checkoutConfirmation(models.ProductCheckoutSession{DataJSON: string(raw)}, product, parseCheckoutSteps(product), true)
		return aiFormRuntimeResult{handled: true, reply: shown.reply}
	}
	normalized := strings.ToLower(strings.TrimSpace(message))
	if normalized == "batal" {
		return aiFormRuntimeResult{handled: true, reply: "Pengisian dibatalkan. Tidak ada permintaan yang dicatat."}, nil
	}
	missing := nextMissingAIFormField(steps, data)
	if state.Status == "confirming" && missing == len(steps) && isAIFormConfirmationMessage(message) {
		if state.ProductID > 0 {
			previous := state.Review
			result := productReview()
			if previous != state.Review {
				return result, state
			}
		}
		return aiFormRuntimeResult{handled: true, reply: "Simulasi selesai. Data sudah dikonfirmasi. Tidak ada permintaan sungguhan yang dibuat.", handoff: form.Handoff}, nil
	}
	state.Review = ""
	if normalized == "ubah data" {
		state.Status = "collecting"
		state.StepIndex = len(steps)
		data[conversationEditKey] = "*"
		encoded, _ := json.Marshal(data)
		result := aiFormConversationResult(models.AIFormSession{DataJSON: string(encoded), Status: state.Status, StepIndex: state.StepIndex}, form, steps, false)
		return result, state
	}
	if state.StepIndex < 0 || state.StepIndex >= len(steps) {
		state.StepIndex = missing
	}
	expected := ""
	if !initial && state.Status == "collecting" && state.StepIndex < len(steps) {
		expected = steps[state.StepIndex].Key
	}
	history := []models.ChatHistory{}
	if len(histories) > 0 {
		history = histories[0]
	}
	extraction, err := extractAIFormFields(ctx, agent.ID, form.Name, steps, data, expected, message, services.ServiceConversationFromHistory(history, initial))
	if err != nil {
		return aiFormRuntimeResult{handled: true, reply: humanFacingHoldReply, handoff: true}, state
	}
	updated := map[string]bool{}
	for _, step := range steps {
		if proposal, ok := extraction.Fields[step.Key]; ok {
			if value, valid := validate(step, proposal.Value); valid {
				data[step.Key] = value
				updated[step.Key] = true
				setConversationFieldCompleteness(data, step.Key, extraction)
			}
		}
	}
	if extraction.Handoff && extraction.Question == "" {
		return aiFormRuntimeResult{handled: true, reply: humanFacingHoldReply, handoff: true}, state
	}
	markIncompleteConversationFields(steps, data, extraction)
	state.StepIndex = nextAIFormConversationField(steps, data, extraction.NextField)
	editIndex, editing := conversationEditField(steps, data, extraction, updated)
	if editing {
		state.StepIndex = editIndex
	}
	state.Status = "collecting"
	if !editing && state.StepIndex == len(steps) && extraction.Question == "" && !extraction.Pause {
		state.Status = "confirming"
	}
	encoded, _ := json.Marshal(data)
	session := models.AIFormSession{DataJSON: string(encoded), StepIndex: state.StepIndex, Status: state.Status}
	if state.Status == "confirming" && extraction.Question == "" && !extraction.Pause {
		if state.ProductID > 0 {
			return productReview(), state
		}
		return aiFormConfirmation(session, form, steps, true), state
	}
	result := aiFormConversationResult(session, form, steps, extraction.Pause || extraction.Question != "")
	result.requiredHandoff = extraction.Handoff
	return result, state
}
