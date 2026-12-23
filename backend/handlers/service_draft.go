// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"fmt"
	"time"

	"gorm.io/gorm"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

func serviceSubmissionVersion(row models.AIFormSubmission) string {
	return draftFingerprint(row.ID, row.Code, row.Status, row.DataJSON, row.Summary)
}

func serviceDraftSnapshot(s models.AIFormSession) *gorm.DB {
	q := database.DB.Model(&models.AIFormSession{}).Where("id = ? AND tenant_id = ? AND agent_id = ? AND sender = ? AND form_id = ? AND status = ? AND step_index = ?", s.ID, s.TenantID, s.AgentID, s.Sender, s.FormID, s.Status, s.StepIndex)
	return matchingDraftData(q, s.DataJSON)
}

func pendingAIFormSession(s models.AIFormSession) *gorm.DB {
	return serviceDraftSnapshot(s).Where("status IN ? AND expires_at > ?", []string{"collecting", "confirming"}, time.Now())
}

func serviceAction(s models.AIFormSession, form models.AIForm, action string) string {
	return fmt.Sprintf("ai_form:%d:%s:%s", s.ID, action, draftFingerprint(s.FormID, form.Name, form.StepsJSON, s.Status, s.StepIndex, s.DataJSON))
}

func serviceOption(s models.AIFormSession, step aiFormStepConfig, index, option int) string {
	return fmt.Sprintf("ai_form:%d:option:%d:%d:%s", s.ID, index, option, draftFingerprint(s.FormID, step, s.DataJSON))
}

// An action ID is authoritative only for the currently displayed option or
// summary. Never reinterpret its human-readable label as a typed instruction.
func resolveServiceAction(s models.AIFormSession, f models.AIForm, steps []aiFormStepConfig, id string) (string, string, bool) {
	if s.Status == "confirming" {
		for _, action := range []string{"confirm", "edit", "cancel"} {
			if id == serviceAction(s, f, action) {
				return action, "", true
			}
		}
	} else if s.Status == "collecting" && s.StepIndex >= 0 && s.StepIndex < len(steps) {
		step := steps[s.StepIndex]
		if step.Type == "select" {
			for i, option := range step.Options {
				if id == serviceOption(s, step, s.StepIndex, i) {
					return "option", option, true
				}
			}
		}
	}
	return "", "", false
}

func staleServiceAction() aiFormRuntimeResult {
	return aiFormRuntimeResult{handled: true, reply: "Tombol ini berasal dari sesi sebelumnya. Silakan lanjutkan dari pesan terbaru."}
}
