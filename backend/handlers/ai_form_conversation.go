// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"context"
	"encoding/json"
	"fmt"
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
	_ = json.Unmarshal([]byte(session.DataJSON), &data)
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
	steps := parseAIFormSteps(form)
	data := map[string]string{}
	_ = json.Unmarshal([]byte(session.DataJSON), &data)
	updated := map[string]bool{}
	for _, step := range steps {
		if proposal, ok := extraction.Fields[step.Key]; ok {
			if value, valid := aiFormAnswerValue(step, proposal.Value, "", session.ID); valid {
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
	if err := database.DB.Model(&session).Updates(map[string]any{"step_index": session.StepIndex, "status": session.Status, "data_json": session.DataJSON, "expires_at": session.ExpiresAt}).Error; err != nil {
		return aiFormRuntimeResult{handled: true, reply: "Data sementara belum berhasil dicatat. Boleh coba lagi sebentar?"}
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

func aiFormActionMatchesSession(actionID string, sessionID uint) bool {
	return strings.HasPrefix(actionID, fmt.Sprintf("ai_form:%d:", sessionID))
}

func aiFormHandoffReply(result aiFormRuntimeResult) string {
	if strings.TrimSpace(result.reply) == "" {
		return humanFacingHoldReply
	}
	return result.reply + "\n\n" + humanFacingHoldReply
}
