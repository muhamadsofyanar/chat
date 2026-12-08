// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

// Confirmation is a server-validated, atomic operation. Model output never
// invokes it. Repeated clicks cannot create a second submission.
func confirmAIForm(session models.AIFormSession, form models.AIForm, steps []aiFormStepConfig) aiFormRuntimeResult {
	result := aiFormRuntimeResult{handled: true}
	natural := conversationalAIFormEnabled(session.AgentID)
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		var fresh models.AIFormSession
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND agent_id = ? AND sender = ? AND form_id = ?", session.ID, form.AgentID, session.Sender, form.ID).First(&fresh).Error; err != nil {
			return err
		}
		data := map[string]string{}
		if err := json.Unmarshal([]byte(fresh.DataJSON), &data); err != nil {
			return err
		}
		if fresh.Status == "completed" {
			result.reply = "Data sudah dikonfirmasi sebelumnya. Tidak ada permintaan baru yang dibuat."
			return nil
		}
		if time.Now().After(fresh.ExpiresAt) || (fresh.Status != "confirming" && fresh.Status != "collecting") {
			return fmt.Errorf("sesi layanan tidak aktif")
		}
		if err := tx.Where("id = ? AND agent_id = ? AND enabled = ?", form.ID, form.AgentID, true).First(&form).Error; err != nil {
			return err
		}
		steps = parseAIFormSteps(form)
		missing := nextMissingAIFormField(steps, data)
		if missing < len(steps) {
			result = aiFormQuestion(fresh, form, steps[missing], missing, len(steps))
			result.reply = "Sebelum dikonfirmasi, lengkapi informasi ini dulu ya.\n\n" + result.reply
			if natural {
				fresh.StepIndex, fresh.Status = missing, "collecting"
				result = aiFormConversationResult(fresh, form, steps, false)
			}
			return tx.Model(&fresh).Updates(map[string]any{"step_index": missing, "status": "collecting"}).Error
		}
		if fresh.Status != "confirming" {
			result = aiFormConfirmation(fresh, form, steps, natural)
			return tx.Model(&fresh).Update("status", "confirming").Error
		}
		clean := map[string]string{}
		for key, value := range data {
			if key != "_edit_submission_id" && key != conversationEditKey {
				clean[key] = value
			}
		}
		encoded, _ := json.Marshal(clean)
		summary := aiFormSummary(form, steps, string(encoded))
		code := ""
		if editID, err := strconv.ParseUint(data["_edit_submission_id"], 10, 64); err == nil && editID > 0 {
			var existing models.AIFormSubmission
			if err := tx.Where("id = ? AND agent_id = ? AND sender = ? AND form_id = ?", editID, form.AgentID, fresh.Sender, form.ID).First(&existing).Error; err != nil {
				return err
			}
			code = existing.Code
			if err := tx.Model(&existing).Updates(map[string]any{"data_json": string(encoded), "summary": summary, "status": "submitted"}).Error; err != nil {
				return err
			}
			result.reply = "Data *" + code + "* sudah diperbarui sesuai informasi terbaru."
		} else {
			suffix := make([]byte, 6)
			if _, err := rand.Read(suffix); err != nil {
				return err
			}
			code = "FORM-" + time.Now().Format("060102") + "-" + strings.ToUpper(hex.EncodeToString(suffix))
			submission := models.AIFormSubmission{TenantID: form.TenantID, AgentID: form.AgentID, FormID: form.ID, Sender: fresh.Sender, Code: code, Status: "submitted", DataJSON: string(encoded), Summary: summary}
			if err := tx.Create(&submission).Error; err != nil {
				return err
			}
			message := strings.TrimSpace(form.SuccessMessage)
			if message == "" {
				message = "Terima kasih, kak. Permintaannya sudah saya catat dengan kode *{code}*."
			} else if !strings.Contains(message, "{code}") {
				message += "\n\nKode data: *{code}*"
			}
			result.reply = strings.ReplaceAll(strings.ReplaceAll(message, "{code}", code), "{form}", form.Name)
		}
		result.handoff = form.Handoff || data["_vision_needs_human"] == "true"
		result.handoffSummary = "Kode data: " + code + "\n" + summary
		return tx.Model(&fresh).Updates(map[string]any{"status": "completed", "data_json": string(encoded)}).Error
	})
	if err != nil {
		return aiFormRuntimeResult{handled: true, reply: "Data belum berhasil dikonfirmasi. Silakan coba lagi atau minta bantuan CS."}
	}
	return result
}
