// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"encoding/json"
	"strings"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

var extractAIFormFields = services.ExtractServiceFields

func conversationalAIFormEnabled(agentID uint) bool {
	var agent models.Agent
	return database.DB.Select("id", "ai_enabled").First(&agent, agentID).Error == nil && agent.AIEnabled
}

func nextMissingAIFormField(steps []aiFormStepConfig, data map[string]string) int {
	for i, step := range steps {
		if step.Required {
			if conversationFieldNeedsAnswer(step, data) {
				return i
			}
		}
	}
	return len(steps)
}

func collectAIFormConversation(session models.AIFormSession, form models.AIForm, message string, initial bool) aiFormRuntimeResult {
	steps := parseAIFormSteps(form)
	data := map[string]string{}
	if json.Unmarshal([]byte(session.DataJSON), &data) != nil || data == nil {
		return staleServiceAction()
	}
	expected := ""
	if !initial && session.Status == "collecting" && session.StepIndex >= 0 && session.StepIndex < len(steps) {
		expected = steps[session.StepIndex].Key
	}
	publicData := map[string]string{}
	for _, step := range steps {
		if data[step.Key] != "" {
			publicData[step.Key] = data[step.Key]
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	history, historyErr := services.LoadRecentChatContext(ctx, database.DB, form.AgentID, session.Sender, nil)
	if historyErr != nil {
		return aiFormRuntimeResult{handled: true, handoff: true, handoffSummary: aiFormSummary(form, steps, session.DataJSON)}
	}
	extraction, err := extractAIFormFields(ctx, form.AgentID, form.Name, steps, publicData, expected, message, services.ServiceConversationFromHistory(history, initial))
	if err != nil {
		return aiFormRuntimeResult{handled: true, handoff: true, handoffSummary: aiFormSummary(form, steps, session.DataJSON)}
	}
	return applyAIFormExtraction(session, form, message, extraction)
}

func applyAIFormExtraction(session models.AIFormSession, form models.AIForm, message string, extraction services.ServiceExtraction) aiFormRuntimeResult {
	prior := session
	steps := parseAIFormSteps(form)
	data := map[string]string{}
	if json.Unmarshal([]byte(session.DataJSON), &data) != nil || data == nil {
		return staleServiceAction()
	}
	updated := map[string]bool{}
	for _, step := range steps {
		if proposal, ok := extraction.Fields[step.Key]; ok {
			if value, valid := aiFormAnswerValue(step, proposal.Value); valid {
				data[step.Key] = value
				data["_source_"+step.Key] = proposal.Evidence
				updated[step.Key] = true
				setConversationFieldCompleteness(data, step.Key, extraction)
			}
		}
	}
	markIncompleteConversationFields(steps, data, extraction)
	session.StepIndex = nextAIFormConversationField(steps, data, extraction.NextField)
	editIndex, editing := conversationEditField(steps, data, extraction, updated)
	if editing {
		session.StepIndex = editIndex
	}
	session.Status = "collecting"
	// Being complete is not consent. If this turn answers a side question or
	// respects a pause, show a fresh summary before accepting a later confirmation.
	if !editing && session.StepIndex == len(steps) && extraction.Question == "" && !extraction.Pause && !extraction.Handoff {
		session.Status = "confirming"
	}
	encoded, _ := json.Marshal(data)
	session.DataJSON = string(encoded)
	session.ExpiresAt = time.Now().Add(aiFormSessionTTL)
	// A delayed model response cannot revive a session cancelled in settings.
	update := pendingAIFormSession(prior).
		Updates(map[string]any{"step_index": session.StepIndex, "status": session.Status, "data_json": session.DataJSON, "expires_at": session.ExpiresAt})
	if update.Error != nil {
		return aiFormRuntimeResult{handled: true, reply: "Data sementara belum berhasil dicatat. Boleh coba lagi sebentar?"}
	}
	if update.RowsAffected == 0 {
		return aiFormRuntimeResult{handled: true}
	}
	summary := aiFormSummary(form, steps, session.DataJSON)
	if extraction.Handoff {
		if extraction.Question != "" {
			result := aiFormConversationResult(session, form, steps, true)
			result.requiredHandoff, result.handoffSummary = true, summary
			return result
		}
		return aiFormRuntimeResult{handled: true, handoff: true, handoffSummary: summary}
	}
	if session.Status == "confirming" && extraction.Question == "" && !extraction.Pause {
		return aiFormConfirmation(session, form, steps, true)
	}
	return aiFormConversationResult(session, form, steps, extraction.Pause || extraction.Question != "")
}

func workflowHandoffNotice(reply, notice string) string {
	reply, notice = strings.TrimSpace(reply), strings.TrimSpace(notice)
	if reply == "" || reply == humanFacingHoldReply || reply == notice {
		return notice
	}
	if notice == "" || strings.HasSuffix(reply, notice) {
		return reply
	}
	return reply + "\n\n" + notice
}
