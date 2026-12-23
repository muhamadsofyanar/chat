// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"encoding/json"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const aiFormSessionTTL = 24 * time.Hour

type aiFormStepConfig = services.ServiceField

type aiFormRuntimeResult struct {
	handled         bool
	reply           string
	buttons         []services.ReplyButton
	handoff         bool
	context         string
	handoffSummary  string
	requiredHandoff bool
}

func defaultAIFormSteps() []aiFormStepConfig {
	return []aiFormStepConfig{
		{Key: "name", SummaryLabel: "Nama lengkap", Label: "Boleh dibantu nama lengkapnya?", Type: "text", Required: true},
		{Key: "need", SummaryLabel: "Kebutuhan", Label: "Kebutuhan atau kendalanya apa?", Type: "text", Required: true},
		{Key: "schedule", SummaryLabel: "Jadwal", Label: "Kapan waktu yang diinginkan?", Type: "text", Required: false},
		{Key: "note", SummaryLabel: "Catatan", Label: "Ada catatan tambahan? Ketik *lewati* jika tidak ada.", Type: "text", Required: false},
	}
}

func parseAIFormSteps(form models.AIForm) []aiFormStepConfig {
	var steps []aiFormStepConfig
	if json.Unmarshal([]byte(form.StepsJSON), &steps) != nil || len(steps) == 0 {
		return defaultAIFormSteps()
	}
	for i := range steps {
		steps[i].SummaryLabel = aiFormFieldLabel(steps[i], i)
	}
	return steps
}

func aiFormFieldLabel(step aiFormStepConfig, index int) string {
	if label := services.ServiceFieldSummaryLabel(step); label != "" {
		return label
	}
	return fmt.Sprintf("Data %d", index+1)
}

func parseAIFormHints(form models.AIForm) []string {
	var hints []string
	_ = json.Unmarshal([]byte(form.IntentHintsJSON), &hints)
	out := make([]string, 0, len(hints))
	for _, hint := range hints {
		if hint = strings.TrimSpace(hint); hint != "" {
			out = append(out, hint)
		}
	}
	return out
}

func validateAIFormConfig(stepsJSON, hintsJSON string) error {
	var steps []aiFormStepConfig
	if err := json.Unmarshal([]byte(stepsJSON), &steps); err != nil || len(steps) == 0 || len(steps) > 12 {
		return fmt.Errorf("Form AI membutuhkan 1-12 pertanyaan yang valid")
	}
	seen := map[string]bool{}
	for _, step := range steps {
		if !services.ValidConfigKey(step.Key) || strings.HasPrefix(step.Key, "_") || seen[step.Key] || strings.TrimSpace(step.Label) == "" || len([]rune(step.Label)) > 500 {
			return fmt.Errorf("Pertanyaan Form AI tidak valid")
		}
		if len([]rune(step.SummaryLabel)) > 80 || strings.ContainsAny(step.SummaryLabel, "\r\n") {
			return fmt.Errorf("Nama data maksimal 80 karakter dalam satu baris")
		}
		if step.Type != "text" && step.Type != "number" && step.Type != "select" {
			return fmt.Errorf("Jenis jawaban Form AI tidak valid")
		}
		if step.Type == "select" {
			if len(step.Options) < 2 || len(step.Options) > 10 {
				return fmt.Errorf("Pertanyaan pilihan membutuhkan 2-10 opsi")
			}
			options := make(map[string]bool)
			for _, option := range step.Options {
				value := strings.ToLower(strings.TrimSpace(option))
				if value == "" || options[value] {
					return fmt.Errorf("Isi semua opsi dengan pilihan yang berbeda")
				}
				options[value] = true
			}
		}
		seen[step.Key] = true
	}
	if strings.TrimSpace(hintsJSON) == "" {
		return nil
	}
	var hints []string
	if err := json.Unmarshal([]byte(hintsJSON), &hints); err != nil || len(hints) > 20 {
		return fmt.Errorf("Contoh kalimat Form AI tidak valid")
	}
	return nil
}

func ListAIForms(c *gin.Context) {
	agentID, ok := resolveAgent(c)
	if !ok {
		return
	}
	var rows []models.AIForm
	if err := database.DB.Where("agent_id = ?", agentID).Order("id desc").Find(&rows).Error; err != nil {
		c.JSON(500, gin.H{"error": "Daftar layanan belum bisa dimuat."})
		return
	}
	for i := range rows {
		// Present legacy labels consistently in the editor without mutating stored forms.
		encoded, _ := json.Marshal(parseAIFormSteps(rows[i]))
		rows[i].StepsJSON = string(encoded)
	}
	c.JSON(200, gin.H{"data": rows})
}

func CreateAIForm(c *gin.Context) {
	agentID, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Name            string `json:"name"`
		Goal            string `json:"goal"`
		IntentHintsJSON string `json:"intent_hints_json"`
		StepsJSON       string `json:"steps_json"`
		Enabled         *bool  `json:"enabled"`
		Handoff         *bool  `json:"handoff"`
		SuccessMessage  string `json:"success_message"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Payload Form AI tidak valid"})
		return
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		c.JSON(400, gin.H{"error": "Nama Form AI wajib diisi"})
		return
	}
	stepsJSON := strings.TrimSpace(req.StepsJSON)
	if stepsJSON == "" {
		encoded, _ := json.Marshal(defaultAIFormSteps())
		stepsJSON = string(encoded)
	}
	hintsJSON := strings.TrimSpace(req.IntentHintsJSON)
	if hintsJSON == "" {
		hintsJSON = "[]"
	}
	if err := validateAIFormConfig(stepsJSON, hintsJSON); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	enabled, handoff := false, true
	if req.Enabled != nil {
		enabled = *req.Enabled
	}
	if req.Handoff != nil {
		handoff = *req.Handoff
	}
	form := models.AIForm{
		TenantID: currentTenantID(c), AgentID: agentID, Name: name, Goal: strings.TrimSpace(req.Goal),
		IntentHintsJSON: hintsJSON, StepsJSON: stepsJSON, Enabled: enabled, Handoff: handoff,
		SuccessMessage: strings.TrimSpace(req.SuccessMessage),
	}
	if err := database.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&form).Error; err != nil {
			return err
		}
		// GORM fills default:true on zero-valued bools at INSERT. Preserve the
		// administrator's explicit false values in the same transaction.
		if form.Enabled != enabled || form.Handoff != handoff {
			form.Enabled, form.Handoff = enabled, handoff
			return tx.Model(&form).Updates(map[string]any{"enabled": enabled, "handoff": handoff}).Error
		}
		return nil
	}); err != nil {
		c.JSON(500, gin.H{"error": "Form AI belum bisa disimpan"})
		return
	}
	c.JSON(201, gin.H{"data": form})
}

func UpdateAIForm(c *gin.Context) {
	agentID, ok := resolveAgent(c)
	if !ok {
		return
	}
	fid, err := strconv.ParseUint(c.Param("fid"), 10, 64)
	if err != nil || fid == 0 {
		c.JSON(400, gin.H{"error": "ID layanan tidak valid."})
		return
	}
	var req struct {
		Name            string `json:"name"`
		Goal            string `json:"goal"`
		IntentHintsJSON string `json:"intent_hints_json"`
		StepsJSON       string `json:"steps_json"`
		Enabled         *bool  `json:"enabled"`
		Handoff         *bool  `json:"handoff"`
		SuccessMessage  string `json:"success_message"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Payload Form AI tidak valid"})
		return
	}
	if strings.TrimSpace(req.Name) == "" {
		c.JSON(400, gin.H{"error": "Nama Form AI wajib diisi"})
		return
	}
	if err := validateAIFormConfig(req.StepsJSON, req.IntentHintsJSON); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	var form models.AIForm
	err = database.DB.Transaction(func(tx *gorm.DB) error {
		// Read the current switches inside the lock. An update without one of
		// them must not undo a newer choice or re-create a deleted service.
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("agent_id = ? AND id = ?", agentID, fid).First(&form).Error; err != nil {
			return err
		}
		schema := draftFingerprint(form.Name, form.Goal, parseAIFormSteps(form))
		form.Name = strings.TrimSpace(req.Name)
		form.Goal = strings.TrimSpace(req.Goal)
		form.IntentHintsJSON = strings.TrimSpace(req.IntentHintsJSON)
		form.StepsJSON = strings.TrimSpace(req.StepsJSON)
		form.SuccessMessage = strings.TrimSpace(req.SuccessMessage)
		if req.Enabled != nil {
			form.Enabled = *req.Enabled
		}
		if req.Handoff != nil {
			form.Handoff = *req.Handoff
		}
		update := tx.Model(&form).Where("agent_id = ?", agentID).
			Select("Name", "Goal", "IntentHintsJSON", "StepsJSON", "SuccessMessage", "Enabled", "Handoff").Updates(&form)
		if update.Error != nil {
			return update.Error
		}
		if !form.Enabled || schema != draftFingerprint(form.Name, form.Goal, parseAIFormSteps(form)) {
			return cancelAIFormSessions(tx, agentID, form.ID)
		}
		return nil
	})
	if err == gorm.ErrRecordNotFound {
		c.JSON(404, gin.H{"error": "Layanan tidak ditemukan"})
		return
	}
	if err != nil {
		c.JSON(500, gin.H{"error": "Form AI belum bisa diperbarui"})
		return
	}
	c.JSON(200, gin.H{"data": form})
}

func DeleteAIForm(c *gin.Context) {
	agentID, ok := resolveAgent(c)
	if !ok {
		return
	}
	fid, err := strconv.ParseUint(c.Param("fid"), 10, 64)
	if err != nil || fid == 0 {
		c.JSON(400, gin.H{"error": "ID layanan tidak valid."})
		return
	}
	err = database.DB.Transaction(func(tx *gorm.DB) error {
		result := tx.Model(&models.AIForm{}).Where("agent_id = ? AND id = ?", agentID, fid).
			Updates(map[string]any{"enabled": false, "deleted_at": time.Now()})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return gorm.ErrRecordNotFound
		}
		return cancelAIFormSessions(tx, agentID, uint(fid))
	})
	if err == gorm.ErrRecordNotFound {
		c.JSON(404, gin.H{"error": "Form AI tidak ditemukan"})
		return
	}
	if err != nil {
		c.JSON(500, gin.H{"error": "Form AI belum bisa dihapus"})
		return
	}
	c.JSON(200, gin.H{"message": "Form AI dihapus"})
}

func ListAIFormSubmissions(c *gin.Context) {
	agentID, ok := resolveAgent(c)
	if !ok {
		return
	}
	var rows []models.AIFormSubmission
	if err := database.DB.Preload("Form", func(tx *gorm.DB) *gorm.DB {
		// Keep the name on confirmed requests even after service removal.
		return tx.Unscoped().Where("agent_id = ?", agentID)
	}).Where("agent_id = ?", agentID).Order("id desc").Limit(100).Find(&rows).Error; err != nil {
		c.JSON(500, gin.H{"error": "Permintaan layanan belum bisa dimuat."})
		return
	}
	c.JSON(200, gin.H{"data": rows})
}

// A disabled service must not resume a stale collection after reactivation.
// Keep confirmed submissions and other services on the same number intact.
func cancelAIFormSessions(tx *gorm.DB, agentID, formID uint) error {
	sessions := tx.Model(&models.AIFormSession{}).
		Where("agent_id = ? AND status IN ?", agentID, []string{"collecting", "confirming"})
	if formID != 0 {
		sessions = sessions.Where("form_id = ?", formID)
	}
	return sessions.Update("status", "cancelled").Error
}

func inAIFormContext(agentID uint, sender, actionID string) bool {
	if strings.HasPrefix(actionID, "ai_form:") {
		return true
	}
	var session models.AIFormSession
	if database.DB.Where("agent_id = ? AND sender = ? AND status IN ?", agentID, sender, []string{"collecting", "confirming"}).First(&session).Error != nil {
		return false
	}
	return time.Now().Before(session.ExpiresAt)
}

func clearAIFormSession(agentID uint, sender string) {
	database.DB.Model(&models.AIFormSession{}).
		Where("agent_id = ? AND sender = ? AND status IN ?", agentID, sender, []string{"collecting", "confirming"}).
		Update("status", "cancelled")
}

func handleAIFormMessage(agentID uint, sender, text, actionID string) aiFormRuntimeResult {
	var session models.AIFormSession
	if database.DB.Where("agent_id = ? AND sender = ? AND status IN ?", agentID, sender, []string{"collecting", "confirming"}).First(&session).Error == nil {
		if time.Now().After(session.ExpiresAt) {
			serviceDraftSnapshot(session).Where("expires_at <= ?", time.Now()).Update("status", "expired")
			return aiFormRuntimeResult{handled: true, reply: "Sesi form sebelumnya sudah berakhir. Silakan kirim ulang kebutuhanmu untuk memulai lagi."}
		}
		return handleAIFormAnswer(session, text, actionID)
	}
	if strings.HasPrefix(actionID, "ai_form:") {
		return handleAIFormAction(agentID, sender, actionID)
	}
	// Form baru dipilih oleh router AI memakai konteks percakapan penuh. Mencocokkan
	// kata pada satu pesan di sini terlalu agresif untuk pertanyaan informasi biasa.
	return aiFormRuntimeResult{}
}

func handleAIFormAction(agentID uint, sender, actionID string) aiFormRuntimeResult {
	parts := strings.Split(actionID, ":")
	if len(parts) != 3 {
		return aiFormRuntimeResult{}
	}
	if parts[1] == "start" {
		formID, err := strconv.ParseUint(parts[2], 10, 64)
		if err != nil {
			return aiFormRuntimeResult{}
		}
		var form models.AIForm
		if formID == 0 || database.DB.Where("agent_id = ? AND enabled = ? AND id = ?", agentID, true, formID).First(&form).Error != nil {
			return aiFormRuntimeResult{handled: true, reply: "Form ini sudah tidak tersedia."}
		}
		return startAIForm(form, sender)
	}
	return aiFormRuntimeResult{handled: true, reply: "Sesi layanan ini sudah berakhir. Silakan sampaikan kebutuhan baru jika ingin melanjutkan."}
}

// Lock the number and service before opening a live session. A reply produced
// before the admin disabled the service cannot reopen it. A fresh session ID
// also prevents an old button from confirming a later request.
func openAIFormSession(form *models.AIForm, session *models.AIFormSession) error {
	return database.DB.Transaction(func(tx *gorm.DB) error {
		var agent models.Agent
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Select("id").
			Where("id = ? AND ai_enabled = ?", form.AgentID, true).First(&agent).Error; err != nil {
			return err
		}
		var current models.AIForm
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
			Where("agent_id = ? AND id = ? AND enabled = ?", form.AgentID, form.ID, true).First(&current).Error; err != nil {
			return err
		}
		if !current.UpdatedAt.Equal(form.UpdatedAt) {
			return gorm.ErrRecordNotFound
		}
		*form = current
		session.AgentID, session.TenantID, session.FormID = form.AgentID, form.TenantID, form.ID
		session.ExpiresAt = time.Now().Add(aiFormSessionTTL)
		// Only the ephemeral session is replaced. Confirmed submissions live separately.
		if err := tx.Where("agent_id = ? AND sender = ?", form.AgentID, session.Sender).Delete(&models.AIFormSession{}).Error; err != nil {
			return err
		}
		return tx.Create(session).Error
	})
}

func startAIForm(form models.AIForm, sender string, initialMessage ...string) aiFormRuntimeResult {
	session := models.AIFormSession{Sender: sender, DataJSON: "{}", Status: "collecting"}
	if err := openAIFormSession(&form, &session); err != nil {
		return aiFormRuntimeResult{handled: true, reply: "Layanan belum bisa dimulai. Silakan periksa kembali layanan yang diinginkan."}
	}
	clearFlowSession(form.AgentID, sender)
	clearProductCheckoutSession(form.AgentID, sender)
	markProductLead(form.AgentID, sender, "hot")
	if len(initialMessage) > 0 && strings.TrimSpace(initialMessage[0]) != "" {
		return collectAIFormConversation(session, form, initialMessage[0], true)
	}
	return aiFormConversationResult(session, form, parseAIFormSteps(form), false)
}

func startAIFormEdit(form models.AIForm, submission models.AIFormSubmission, sender string) aiFormRuntimeResult {
	data := map[string]string{}
	if submission.ID == 0 || submission.Status != "submitted" || submission.AgentID != form.AgentID || submission.TenantID != form.TenantID || submission.Sender != sender || submission.FormID != form.ID || json.Unmarshal([]byte(submission.DataJSON), &data) != nil || data == nil {
		return aiFormRuntimeResult{handled: true, reply: serviceMissingSubmission}
	}
	data["_edit_submission_version"] = serviceSubmissionVersion(submission)
	data["_edit_submission_id"] = strconv.FormatUint(uint64(submission.ID), 10)
	encoded, _ := json.Marshal(data)
	steps := parseAIFormSteps(form)
	session := models.AIFormSession{Sender: sender, StepIndex: len(steps), DataJSON: string(encoded), Status: "confirming"}
	if err := openAIFormSession(&form, &session); err != nil {
		return aiFormRuntimeResult{handled: true, reply: "Data layanan belum bisa dibuka. Silakan periksa kembali layanan yang diinginkan."}
	}
	clearFlowSession(form.AgentID, sender)
	clearProductCheckoutSession(form.AgentID, sender)
	result := aiFormConfirmation(session, form, steps, true)
	result.reply = "Bagian mana dari permintaan *" + submission.Code + "* yang ingin diubah?\n\n" + result.reply
	return result
}

func aiFormQuestion(session models.AIFormSession, form models.AIForm, step aiFormStepConfig, index, total int) aiFormRuntimeResult {
	reply := strings.TrimSpace(step.Label)
	buttons := []services.ReplyButton{}
	if step.Type == "select" && len(step.Options) <= 3 {
		for optionIndex, option := range step.Options {
			buttons = append(buttons, services.ReplyButton{ID: serviceOption(session, step, index, optionIndex), Text: option})
		}
	} else if step.Type == "select" {
		lines := []string{}
		for optionIndex, option := range step.Options {
			lines = append(lines, fmt.Sprintf("%d. %s", optionIndex+1, option))
		}
		reply = fmt.Sprintf("%s\n\n%s\n\nBalas nomor atau nama pilihannya.", strings.TrimSpace(step.Label), strings.Join(lines, "\n"))
	}
	return aiFormRuntimeResult{handled: true, reply: reply, buttons: buttons}
}

func handleAIFormAnswer(session models.AIFormSession, text, actionID string) aiFormRuntimeResult {
	prior := session
	var form models.AIForm
	if database.DB.Where("agent_id = ? AND enabled = ?", session.AgentID, true).First(&form, session.FormID).Error != nil {
		pendingAIFormSession(prior).Update("status", "cancelled")
		if actionID == "" {
			return aiFormRuntimeResult{}
		}
		return aiFormRuntimeResult{handled: true, reply: "Layanan ini sudah tidak tersedia."}
	}
	steps := parseAIFormSteps(form)
	normalized := strings.ToLower(strings.TrimSpace(text))
	action := ""
	if actionID != "" {
		var ok bool
		action, text, ok = resolveServiceAction(session, form, steps, actionID)
		if !ok {
			return staleServiceAction()
		}
		normalized = ""
	}
	if session.StepIndex < 0 || session.StepIndex > len(steps) || (session.Status != "confirming" && session.StepIndex == len(steps) && !conversationalAIFormEnabled(session.AgentID)) {
		session.StepIndex = 0
	}
	if action == "cancel" || normalized == "batal" || normalized == "cancel" {
		if result := pendingAIFormSession(prior).Updates(map[string]any{"status": "cancelled", "data_json": "{}"}); result.Error != nil || result.RowsAffected != 1 {
			return staleServiceAction()
		}
		data := map[string]string{}
		_ = json.Unmarshal([]byte(session.DataJSON), &data)
		if data["_edit_submission_id"] != "" {
			return aiFormRuntimeResult{handled: true, reply: "Perubahan dibatalkan. Data sebelumnya tetap tersimpan."}
		}
		return aiFormRuntimeResult{handled: true, reply: "Pengisian *" + form.Name + "* dibatalkan. Permintaan belum diteruskan."}
	}
	if action == "confirm" || (action == "" && session.Status == "confirming" && isAIFormConfirmationMessage(text)) {
		return confirmAIForm(session, form, steps)
	}
	if action == "edit" || normalized == "ubah data" {
		session.StepIndex = 0
		session.Status = "collecting"
		natural := conversationalAIFormEnabled(session.AgentID)
		if natural {
			session.StepIndex = len(steps)
			session.DataJSON = beginConversationEdit(session.DataJSON)
		}
		if result := pendingAIFormSession(prior).Updates(map[string]any{"step_index": session.StepIndex, "data_json": session.DataJSON, "status": "collecting", "expires_at": time.Now().Add(aiFormSessionTTL)}); result.Error != nil || result.RowsAffected == 0 {
			return aiFormRuntimeResult{handled: true, reply: "Perubahan belum bisa disiapkan. Boleh coba lagi sebentar?"}
		}
		if natural {
			return aiFormConversationResult(session, form, steps, false)
		}
		return aiFormQuestion(session, form, steps[0], 0, len(steps))
	}
	if normalized == "kembali" || normalized == "back" {
		if session.StepIndex > 0 {
			session.StepIndex--
			session.Status = "collecting"
			if result := pendingAIFormSession(prior).Updates(map[string]any{"step_index": session.StepIndex, "status": "collecting", "expires_at": time.Now().Add(aiFormSessionTTL)}); result.Error != nil || result.RowsAffected == 0 {
				return aiFormRuntimeResult{handled: true, reply: serviceClarification}
			}
		}
		if conversationalAIFormEnabled(session.AgentID) {
			return aiFormConversationResult(session, form, steps, false)
		}
		return aiFormQuestion(session, form, steps[session.StepIndex], session.StepIndex, len(steps))
	}
	if actionID == "" && conversationalAIFormEnabled(session.AgentID) {
		return collectAIFormConversation(session, form, text, false)
	}
	if action == "" && isGenericGreetingMessage(text) {
		if session.Status == "confirming" {
			return aiFormConfirmation(session, form, steps)
		}
		result := aiFormQuestion(session, form, steps[session.StepIndex], session.StepIndex, len(steps))
		result.reply = "Halo, kita lanjutkan ya. " + result.reply
		return result
	}
	if session.Status == "confirming" {
		return aiFormConfirmation(session, form, steps)
	}
	if session.StepIndex < 0 || session.StepIndex >= len(steps) {
		return aiFormConfirmation(session, form, steps)
	}
	step := steps[session.StepIndex]
	answer, valid := aiFormAnswerValue(step, text)
	if !valid {
		result := aiFormQuestion(session, form, step, session.StepIndex, len(steps))
		result.reply = "Jawaban belum sesuai. " + result.reply
		return result
	}
	if conversationalAIFormEnabled(session.AgentID) {
		return applyAIFormExtraction(session, form, "", services.ServiceExtraction{Fields: map[string]services.ServiceFieldValue{step.Key: {Value: answer, Evidence: text}}})
	}
	data := map[string]string{}
	if json.Unmarshal([]byte(session.DataJSON), &data) != nil || data == nil {
		return staleServiceAction()
	}
	data[step.Key] = answer
	encoded, _ := json.Marshal(data)
	session.StepIndex++
	session.DataJSON = string(encoded)
	session.ExpiresAt = time.Now().Add(aiFormSessionTTL)
	if session.StepIndex >= len(steps) {
		session.Status = "confirming"
	}
	if result := pendingAIFormSession(prior).Updates(map[string]any{"step_index": session.StepIndex, "data_json": session.DataJSON, "status": session.Status, "expires_at": session.ExpiresAt}); result.Error != nil || result.RowsAffected == 0 {
		return aiFormRuntimeResult{handled: true, reply: serviceClarification}
	}
	if session.Status == "confirming" {
		return aiFormConfirmation(session, form, steps)
	}
	return aiFormQuestion(session, form, steps[session.StepIndex], session.StepIndex, len(steps))
}

func handleAIFormImageAnswer(agentID uint, sender, answer, messageID string, needsHuman bool) (aiFormRuntimeResult, bool, bool) {
	var session models.AIFormSession
	if database.DB.Where("agent_id = ? AND sender = ? AND status = ?", agentID, sender, "collecting").First(&session).Error != nil || time.Now().After(session.ExpiresAt) {
		return aiFormRuntimeResult{}, false, false
	}
	var form models.AIForm
	if database.DB.Where("agent_id = ? AND enabled = ?", agentID, true).First(&form, session.FormID).Error != nil {
		return aiFormRuntimeResult{}, false, false
	}
	steps := parseAIFormSteps(form)
	if session.StepIndex < 0 || session.StepIndex >= len(steps) {
		return aiFormConfirmation(session, form, steps), true, false
	}
	step := steps[session.StepIndex]
	if _, valid := aiFormAnswerValue(step, answer); !valid {
		result := aiFormQuestion(session, form, step, session.StepIndex, len(steps))
		result.reply = "Isi foto belum dapat dijadikan jawaban yang sesuai. " + result.reply
		return result, true, false
	}
	prior := session
	data := map[string]string{}
	if json.Unmarshal([]byte(session.DataJSON), &data) != nil || data == nil {
		return staleServiceAction(), true, false
	}
	if messageID != "" {
		data["_media_"+step.Key] = messageID
	}
	if needsHuman {
		data["_vision_needs_human"] = "true"
	}
	encoded, _ := json.Marshal(data)
	session.DataJSON = string(encoded)
	if result := pendingAIFormSession(prior).Update("data_json", session.DataJSON); result.Error != nil || result.RowsAffected == 0 {
		return aiFormRuntimeResult{}, false, false
	}
	return handleAIFormAnswer(session, answer, ""), true, true
}

func aiFormAnswerValue(step aiFormStepConfig, text string) (string, bool) {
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
		return value, err == nil && n > 0 && n <= 999999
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

func aiFormSummary(form models.AIForm, steps []aiFormStepConfig, dataJSON string) string {
	data := map[string]string{}
	_ = json.Unmarshal([]byte(dataJSON), &data)
	lines := []string{"*Ringkasan " + form.Name + "*"}
	for index, step := range steps {
		value := strings.TrimSpace(data[step.Key])
		if value == "" {
			continue
		}
		label := aiFormFieldLabel(step, index)
		if data["_media_"+step.Key] != "" {
			value += " (foto terlampir)"
		}
		lines = append(lines, label+": "+value)
	}
	return strings.Join(lines, "\n")
}

func aiFormConfirmation(session models.AIFormSession, form models.AIForm, steps []aiFormStepConfig, natural ...bool) aiFormRuntimeResult {
	result := aiFormRuntimeResult{
		handled: true,
		reply:   aiFormSummary(form, steps, session.DataJSON) + "\n\nSudah benar? Balas *konfirmasi* agar permintaannya saya catat. Jika perlu, sampaikan koreksinya atau lanjutkan nanti.",
		buttons: []services.ReplyButton{
			{ID: serviceAction(session, form, "confirm"), Text: "Data sudah benar"},
			{ID: serviceAction(session, form, "edit"), Text: "Ubah data"},
			{ID: serviceAction(session, form, "cancel"), Text: "Batalkan"},
		},
	}
	if len(natural) > 0 && natural[0] {
		result.buttons = nil // Plain messages work on linked WhatsApp Web clients too.
	}
	return result
}

// Accept an explicit natural confirmation only at the confirmation step. The
// whole message must match: questions, negation and corrections cannot submit.
const confirmationClause = `(?:konfirmasi(?:\s+(?:pesanan|data))?|lanjut(?:kan)?|(?:boleh|silakan)\s+(?:lanjut(?:kan)?|diproses)|(?:data(?:nya)?\s+)?(?:sudah\s+)?(?:benar|betul|sesuai))`

// Only complete affirmative clauses count as consent. Never strip negation,
// conditions, questions, or corrections just because one clause says "benar".
var aiFormConfirmText = regexp.MustCompile(`(?i)^(?:(?:iya|ya|oke|ok|sip)[\s,!.]+)?` + confirmationClause + `(?:[\s,!.]+(?:dan\s+)?` + confirmationClause + `)*(?:[\s,!]+(?:kak|pak|bu|min|ya))?[.!]*$`)

func isAIFormConfirmationMessage(message string) bool {
	return aiFormConfirmText.MatchString(strings.TrimSpace(message))
}

// Free-text recovery needs an identifiable request from the customer. Never
// use the assistant's own questions or an unrelated older reply as intent.
func matchFreeAIForm(agentID uint, latestUser, reply string) (models.AIForm, bool) {
	if workflowDirectiveWords.MatchString(reply) || !replyRequestsStructuredData(reply) || !canStartAIForm(latestUser) {
		return models.AIForm{}, false
	}
	form, ok := matchAIForm(agentID, latestUser)
	if !ok || !replyOverlapsAIFormFields(form, reply) {
		return models.AIForm{}, false
	}
	return form, true
}

func startAIFormFromFreeCollection(agentID uint, sender, latestUser, reply string) (aiFormRuntimeResult, bool) {
	form, matched := matchFreeAIForm(agentID, latestUser, reply)
	if !matched {
		return aiFormRuntimeResult{}, false
	}
	if messageHasEditIntent(latestUser) {
		return formEditResult(form, sender, latestUser), true
	}
	return startAIForm(form, sender, latestUser), true
}

func messageHasEditIntent(text string) bool {
	for _, token := range aiFormTokens(text) {
		switch token {
		case "ubah", "ganti", "koreksi", "revisi", "perbarui", "update", "edit", "salah", "keliru":
			return true
		}
	}
	return false
}

func isGenericGreetingMessage(text string) bool {
	words := strings.FieldsFunc(strings.ToLower(strings.TrimSpace(text)), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsNumber(r)
	})
	if len(words) == 0 || len(words) > 4 {
		return false
	}
	allowed := map[string]bool{
		"halo": true, "hallo": true, "hello": true, "hai": true, "hi": true,
		"selamat": true, "pagi": true, "siang": true, "sore": true, "malam": true,
		"assalamualaikum": true, "salam": true, "kak": true, "min": true, "admin": true,
	}
	hasGreeting := false
	for _, word := range words {
		if !allowed[word] {
			return false
		}
		if word != "kak" && word != "min" && word != "admin" {
			hasGreeting = true
		}
	}
	return hasGreeting
}

func replyRequestsStructuredData(reply string) bool {
	lower := strings.ToLower(reply)
	// Deteksi AI yang (salah) mengumpulkan data free-text alih-alih [[START_FORM:ID]].
	// Domain-agnostic: pola form isian, bukan nama produk.
	markers := []string{
		"silakan beri tahu", "silakan kirim", "silakan isi", "boleh dibantu",
		"mohon isi", "lengkapi data", "data berikut", "form pemesanan",
		"form order", "form booking", "isi form", "lengkapi formulir",
		"nama lengkap", "alamat lengkap", "data pesanan", "data pemesanan",
		"kirimkan data", "mohon dilengkapi",
	}
	for _, marker := range markers {
		if strings.Contains(lower, marker) {
			return true
		}
	}
	return hasBlankFormFields(reply)
}

// Filled sections such as "Harga:\nRp100.000\nAlamat:\n..." aren't a form.
func hasBlankFormFields(reply string) bool {
	previousEmpty := false
	for _, line := range strings.Split(reply, "\n") {
		line = strings.Trim(strings.TrimSpace(line), " *\t")
		if line == "" {
			continue
		}
		empty := strings.HasSuffix(line, ":") && len([]rune(line)) <= 40
		if previousEmpty && empty {
			return true
		}
		previousEmpty = empty
	}
	return false
}

// Ignore a model-invented blank form if no configured product or service
// accepted it. A normal answer mentioning a field or giving a price is fine.
func unconfiguredFormRequest(reply string) bool {
	if hasBlankFormFields(reply) {
		return true
	}
	text := serviceWords(reply)
	return serviceDataPrompt.MatchString(text) && servicePersonalField.MatchString(text)
}

var serviceDataPrompt = regexp.MustCompile(`\b(?:(?:silakan|silahkan|mohon|tolong|boleh) (?:kirim|kirimkan|isi|tulis|lengkapi|sebutkan|berikan)|lengkapi data)\b`)
var servicePersonalField = regexp.MustCompile(`\b(?:nama lengkap|alamat lengkap|nomor hp|nomor telepon|no hp|nomor identitas|data diri)\b`)

func replyOverlapsAIFormFields(form models.AIForm, reply string) bool {
	// Compare actual field names, not shared courtesies like "boleh dibantu".
	fieldTokens := func(text string) []string {
		words := aiFormTokens(text)
		out := words[:0]
		for _, word := range words {
			switch word {
			case "dibantu", "bantu", "silakan", "silahkan", "tolong", "mohon", "berapa",
				"kapan", "berikut", "jawab", "isi", "lengkapi", "kirim", "kirimkan", "lengkap", "data":
				continue
			}
			out = append(out, strings.TrimSuffix(word, "nya"))
		}
		return out
	}
	requested := fieldTokens(reply)
	for _, step := range parseAIFormSteps(form) {
		if aiFormOverlapScore(requested, fieldTokens(step.SummaryLabel+" "+step.Label), 1) > 0 {
			return true
		}
	}
	return false
}

var startFormDirectiveRe = regexp.MustCompile(`(?i)\[\[\s*START_FORM\s*:\s*([^\]]+?)\s*\]\]`)

func formEditResult(form models.AIForm, sender, message string) aiFormRuntimeResult {
	submission, notice := submissionForEdit(form, sender, message)
	if notice != "" {
		return aiFormRuntimeResult{handled: true, reply: notice}
	}
	return startAIFormEdit(form, submission, sender)
}

func handleAIFormDirective(agentID uint, sender, reply string, initialMessage ...string) (aiFormRuntimeResult, bool) {
	latest := ""
	if len(initialMessage) > 0 {
		latest = initialMessage[0]
	}
	if formID, found, valid := parseEditAIFormDirective(reply); found {
		var form models.AIForm
		if !valid || !canEditAIForm(latest) || database.DB.Where("agent_id = ? AND enabled = ?", agentID, true).First(&form, formID).Error != nil {
			return aiFormRuntimeResult{handled: true, reply: serviceClarification}, true
		}
		return formEditResult(form, sender, latest), true
	}
	if !strings.Contains(strings.ToUpper(reply), "START_FORM") {
		return aiFormRuntimeResult{}, false
	}
	if form, ok := resolveServiceStart(agentID, reply, latest); ok {
		return startAIForm(form, sender, latest), true
	}
	return aiFormRuntimeResult{handled: true, reply: serviceClarification}, true
}

// A question about a service or an explicit refusal is not permission to
// start collecting customer information, even if the model suggests a form.
const serviceClarification = "Boleh jelaskan layanan dan informasi yang Anda butuhkan?"

const serviceMissingSubmission = "Data layanan itu belum ditemukan. Bisa cek kembali kode layanannya?"

var serviceInformationOnly = regexp.MustCompile(`\b(?:(?:belum|tidak|nggak|gak|ga|ngga|tak|enggak) (?:mau|ingin|jadi|perlu|dulu|berminat|daftar|booking|pesan|lanjut)|(?:cuma|hanya|sekadar|sekedar) (?:mau |ingin )?(?:tanya|nanya|bertanya|cek|lihat|info)|jangan|batal|batalkan|berapa|berapakah|bagaimana|gimana|apa itu|apa (?:saja )?(?:syarat|ketentuan)|(?:minta|mau|ingin|butuh|boleh) (?:info|informasi|tanya|nanya|lihat|cek))\b`)
var serviceQuestion = regexp.MustCompile(`\b(?:apa|apakah|cara|kapan|dimana|di mana|syarat|biaya|harga|tarif|tersedia|ada slot|jam buka|buka jam|info|informasi|jelaskan|tanya|nanya)\b`)

func serviceWords(message string) string {
	return strings.Join(strings.FieldsFunc(strings.ToLower(message), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsNumber(r)
	}), " ")
}

func canStartAIForm(message string) bool {
	text := serviceWords(message)
	return text != "" && !strings.ContainsAny(message, "?？") && !workflowRejection.MatchString(text) && !isGenericGreetingMessage(text) && !serviceInformationOnly.MatchString(text) && !serviceQuestion.MatchString(text)
}

func canEditAIForm(message string) bool {
	return canStartAIForm(message) && messageHasEditIntent(message)
}

func matchesAIFormHint(form models.AIForm, message string) bool {
	text := " " + serviceWords(message) + " "
	for _, hint := range parseAIFormHints(form) {
		if h := serviceWords(hint); h != "" && strings.Contains(text, " "+h+" ") {
			return true
		}
	}
	return false
}

// Shared verbs are not evidence of a specific service. For example, booking
// a repair must not match a consultation just because both use "booking".
func serviceTopicTokens(text string) []string {
	tokens := aiFormTokens(text)
	topics := tokens[:0]
	for _, token := range tokens {
		switch token {
		case "tolong", "minat", "butuh", "proses", "buat", "buatkan", "mulai",
			"pesan", "pesankan", "pesanan", "pemesanan", "order", "booking", "reservasi",
			"daftar", "daftarkan", "mendaftar", "pendaftaran", "jadwal", "jadwalkan",
			"layanan", "form", "permintaan", "catat", "mencatat", "pelanggan",
			"ubah", "ganti", "koreksi", "revisi", "perbarui", "edit", "data":
			continue
		}
		topics = append(topics, token)
	}
	return topics
}

func mentionsServiceTopic(form models.AIForm, message string) bool {
	if matchesAIFormHint(form, message) {
		return true
	}
	topics := serviceTopicTokens(form.Name)
	if len(topics) == 0 {
		// A service may itself be named "Booking" or "Pendaftaran".
		return aiFormOverlapScore(aiFormTokens(message), aiFormTokens(form.Name), 1) > 0
	}
	q := serviceTopicTokens(message)
	if aiFormOverlapScore(q, topics, 1) > 0 {
		return true
	}
	for _, hint := range parseAIFormHints(form) {
		if aiFormOverlapScore(q, serviceTopicTokens(hint), 1) > 0 {
			return true
		}
	}
	return aiFormOverlapScore(q, serviceTopicTokens(form.Goal), 1) > 0
}

// Only an explicit directive can use a short confirmation from an ongoing
// conversation. Free-text recovery needs the topic in the current message.
var serviceRequest = regexp.MustCompile(`\b(?:tolong|mau|ingin|minat|pesankan|daftarkan|jadwalkan|buatkan|proses|lanjut|lanjutkan|setuju)\b`)

func allowServiceStart(form models.AIForm, message string) bool {
	if !canStartAIForm(message) || messageHasEditIntent(message) {
		return false
	}
	if matchesAIFormHint(form, message) {
		return true
	}
	return mentionsServiceTopic(form, message) && (hasAIFormStartIntent(aiFormTokens(message)) ||
		serviceRequest.MatchString(serviceWords(message)))
}

// Resolve only the requested enabled service. Invalid IDs, a disabled service,
// placeholders and ambiguous names cannot silently choose another service.
func resolveStartFormTarget(agentID uint, reply string) (models.AIForm, bool) {
	matches := startFormDirectiveRe.FindAllStringSubmatch(reply, 2)
	upper := strings.ToUpper(reply)
	if !oneWorkflowDirective(reply) || len(matches) != 1 || strings.Count(upper, "START_FORM") != 1 || strings.Contains(upper, "EDIT_FORM") {
		return models.AIForm{}, false
	}
	raw := strings.TrimSpace(matches[0][1])
	if raw == "" || strings.EqualFold(raw, "ID") {
		return models.AIForm{}, false
	}
	query := database.DB.Where("agent_id = ? AND enabled = ?", agentID, true)
	if id, err := strconv.ParseUint(raw, 10, 64); err == nil {
		var form models.AIForm
		if id == 0 || query.Where("id = ?", id).First(&form).Error != nil {
			return models.AIForm{}, false
		}
		return form, true
	}
	var forms []models.AIForm
	if err := query.Where("LOWER(name) = ?", strings.ToLower(raw)).Limit(2).Find(&forms).Error; err != nil || len(forms) != 1 {
		return models.AIForm{}, false
	}
	return forms[0], true
}

var editFormDirectiveRe = regexp.MustCompile(`(?i)\[\[\s*EDIT_FORM\s*:\s*([0-9]+)\s*\]\]`)

func parseEditAIFormDirective(reply string) (uint, bool, bool) {
	upper := strings.ToUpper(reply)
	if !strings.Contains(upper, "EDIT_FORM") {
		return 0, false, false
	}
	match := editFormDirectiveRe.FindStringSubmatch(reply)
	if !oneWorkflowDirective(reply) || match == nil || strings.Count(upper, "EDIT_FORM") != 1 || strings.Contains(upper, "START_FORM") {
		return 0, true, false
	}
	formID, err := strconv.ParseUint(match[1], 10, 64)
	return uint(formID), true, err == nil && formID > 0
}

type aiFormCandidate struct {
	form  models.AIForm
	score int
}

func matchAIForm(agentID uint, text string) (models.AIForm, bool) {
	qTokens := aiFormTokens(text)
	if len(qTokens) == 0 {
		return models.AIForm{}, false
	}
	var forms []models.AIForm
	database.DB.Where("agent_id = ? AND enabled = ?", agentID, true).Order("id desc").Limit(50).Find(&forms)
	if len(forms) == 0 {
		return models.AIForm{}, false
	}
	ranked := []aiFormCandidate{}
	for _, form := range forms {
		if !mentionsServiceTopic(form, text) || (!messageHasEditIntent(text) && !allowServiceStart(form, text)) {
			continue
		}
		score := aiFormIntentScore(form, text, qTokens)
		if score >= 5 {
			ranked = append(ranked, aiFormCandidate{form: form, score: score})
		}
	}
	if len(ranked) == 0 {
		return models.AIForm{}, false
	}
	sort.Slice(ranked, func(i, j int) bool { return ranked[i].score > ranked[j].score })
	if len(ranked) > 1 && ranked[0].score == ranked[1].score {
		return models.AIForm{}, false
	}
	return ranked[0].form, true
}

func aiFormIntentScore(form models.AIForm, raw string, qTokens []string) int {
	score := 0
	if matchesAIFormHint(form, raw) {
		score += 10
	}
	for _, hint := range parseAIFormHints(form) {
		score += aiFormOverlapScore(qTokens, aiFormTokens(hint), 3)
	}
	score += aiFormOverlapScore(qTokens, aiFormTokens(form.Name), 4)
	score += aiFormOverlapScore(qTokens, serviceTopicTokens(form.Goal), 3)
	if hasAIFormStartIntent(qTokens) {
		score += 2
	}
	return score
}

func aiFormOverlapScore(qTokens, targetTokens []string, weight int) int {
	if len(qTokens) == 0 || len(targetTokens) == 0 {
		return 0
	}
	set := map[string]bool{}
	for _, token := range targetTokens {
		set[token] = true
	}
	score := 0
	for _, token := range qTokens {
		if set[token] {
			score += weight
			continue
		}
		// Typo satu karakter pada kata bermakna (mis. "sedkah" -> "sedekah")
		// tetap dianggap cocok agar pelanggan tidak jatuh kembali ke chat AI bebas.
		for target := range set {
			if oneEditApart(token, target) {
				score += weight
				break
			}
		}
	}
	return score
}

func oneEditApart(a, b string) bool {
	ar, br := []rune(a), []rune(b)
	if len(ar) < 5 || len(br) < 5 || len(ar)-len(br) > 1 || len(br)-len(ar) > 1 {
		return false
	}
	i, j, edits := 0, 0, 0
	for i < len(ar) && j < len(br) {
		if ar[i] == br[j] {
			i++
			j++
			continue
		}
		edits++
		if edits > 1 {
			return false
		}
		switch {
		case len(ar) > len(br):
			i++
		case len(br) > len(ar):
			j++
		default:
			i++
			j++
		}
	}
	if i < len(ar) || j < len(br) {
		edits++
	}
	return edits == 1
}

func hasAIFormStartIntent(tokens []string) bool {
	for _, token := range tokens {
		switch token {
		case "daftar", "booking", "pesan", "pesanan", "pemesanan", "order", "checkout",
			"konsultasi", "jadwal", "mulai", "minat", "mendaftar", "reservasi",
			"donasi", "sedekah", "jemput", "penjemputan", "form", "beli", "ambil":
			return true
		}
	}
	return false
}

var aiFormStopwords = map[string]bool{
	"yang": true, "dan": true, "atau": true, "dengan": true, "untuk": true, "dari": true,
	"ini": true, "itu": true, "saya": true, "aku": true, "kamu": true, "kak": true,
	"mau": true, "ingin": true, "bisa": true, "boleh": true, "dong": true, "ya": true,
	"apa": true, "apakah": true, "gimana": true, "bagaimana": true,
}

func aiFormTokens(value string) []string {
	fields := strings.FieldsFunc(strings.ToLower(value), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsNumber(r)
	})
	out := []string{}
	seen := map[string]bool{}
	for _, token := range fields {
		token = strings.TrimSpace(token)
		if len([]rune(token)) < 3 || aiFormStopwords[token] || seen[token] {
			continue
		}
		seen[token] = true
		out = append(out, token)
	}
	return out
}
