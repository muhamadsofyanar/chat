// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type followUpStepReq struct {
	DelayHours    int    `json:"delay_hours"`
	Message       string `json:"message"`
	AiGenerated   bool   `json:"ai_generated"`
	AiInstruction string `json:"ai_instruction"`
}

// stepsWithCounts merangkai respons follow-up lengkap dengan langkah & ringkasan pendaftaran.
func followUpResponse(fu models.FollowUp) gin.H {
	var steps []models.FollowUpStep
	database.DB.Where("follow_up_id = ?", fu.ID).Order("step_order asc, id asc").Find(&steps)
	var active, completed, stopped, due int64
	database.DB.Model(&models.FollowUpEnrollment{}).Where("follow_up_id = ? AND status = ?", fu.ID, "active").Count(&active)
	database.DB.Model(&models.FollowUpEnrollment{}).Where("follow_up_id = ? AND status = ?", fu.ID, "completed").Count(&completed)
	database.DB.Model(&models.FollowUpEnrollment{}).Where("follow_up_id = ? AND status = ?", fu.ID, "stopped").Count(&stopped)

	var activeEnrollments []models.FollowUpEnrollment
	database.DB.Select("enrolled_at", "next_step").
		Where("follow_up_id = ? AND status = ?", fu.ID, "active").Find(&activeEnrollments)
	var nextSendAt, lastSentAt *time.Time
	now := time.Now()
	for _, enrollment := range activeEnrollments {
		if enrollment.NextStep < len(steps) {
			dueAt := enrollment.EnrolledAt.Add(time.Duration(steps[enrollment.NextStep].DelayHours) * time.Hour)
			if !dueAt.After(now) {
				due++
			}
			if nextSendAt == nil || dueAt.Before(*nextSendAt) {
				value := dueAt
				nextSendAt = &value
			}
		}
	}
	var latest models.FollowUpEnrollment
	if database.DB.Select("last_sent_at").Where("follow_up_id = ? AND last_sent_at IS NOT NULL", fu.ID).
		Order("last_sent_at desc").First(&latest).Error == nil {
		lastSentAt = latest.LastSentAt
	}
	return gin.H{
		"id": fu.ID, "name": fu.Name, "enabled": fu.Enabled, "stop_on_reply": fu.StopOnReply,
		"steps": steps, "next_send_at": nextSendAt, "last_sent_at": lastSentAt,
		"counts": gin.H{"active": active, "completed": completed, "stopped": stopped, "due": due},
	}
}

func ListFollowUps(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var fus []models.FollowUp
	database.DB.Where("agent_id = ?", id).Order("id desc").Find(&fus)
	out := make([]gin.H, 0, len(fus))
	for _, fu := range fus {
		out = append(out, followUpResponse(fu))
	}
	c.JSON(200, gin.H{"data": out})
}

func normalizeFollowUpSteps(steps []followUpStepReq) ([]followUpStepReq, error) {
	normalized := make([]followUpStepReq, 0, len(steps))
	previousDelay := -1
	for _, raw := range steps {
		step := raw
		step.Message = strings.TrimSpace(step.Message)
		step.AiInstruction = strings.TrimSpace(step.AiInstruction)
		if step.AiGenerated {
			if step.AiInstruction == "" {
				step.AiInstruction = step.Message
			}
			step.Message = step.AiInstruction
		} else {
			step.AiInstruction = ""
		}
		if step.Message == "" {
			continue
		}
		if step.DelayHours < 0 {
			return nil, fmt.Errorf("jeda tidak boleh negatif")
		}
		if previousDelay > step.DelayHours {
			return nil, fmt.Errorf("waktu langkah harus berurutan dari paling awal")
		}
		previousDelay = step.DelayHours
		normalized = append(normalized, step)
	}
	if len(normalized) == 0 {
		return nil, fmt.Errorf("minimal satu langkah dengan pesan")
	}
	return normalized, nil
}

func saveSteps(tx *gorm.DB, followUpID uint, steps []followUpStepReq) error {
	if err := tx.Where("follow_up_id = ?", followUpID).Delete(&models.FollowUpStep{}).Error; err != nil {
		return err
	}
	for i, s := range steps {
		if err := tx.Create(&models.FollowUpStep{
			FollowUpID: followUpID, StepOrder: i, DelayHours: s.DelayHours,
			Message: s.Message, AiGenerated: s.AiGenerated, AiInstruction: s.AiInstruction,
		}).Error; err != nil {
			return err
		}
	}
	return nil
}

func CreateFollowUp(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	tid := currentTenantID(c)
	var req struct {
		Name        string            `json:"name"`
		StopOnReply *bool             `json:"stop_on_reply"`
		Steps       []followUpStepReq `json:"steps"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Format data tidak valid"})
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" {
		c.JSON(400, gin.H{"error": "Nama urutan wajib diisi"})
		return
	}
	steps, err := normalizeFollowUpSteps(req.Steps)
	if err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	stop := true
	if req.StopOnReply != nil {
		stop = *req.StopOnReply
	}
	fu := models.FollowUp{TenantID: tid, AgentID: id, Name: req.Name, Enabled: true, StopOnReply: stop}
	if err := database.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&fu).Error; err != nil {
			return err
		}
		return saveSteps(tx, fu.ID, steps)
	}); err != nil {
		c.JSON(500, gin.H{"error": "Gagal membuat follow-up"})
		return
	}
	c.JSON(201, gin.H{"data": followUpResponse(fu)})
}

func UpdateFollowUp(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var fu models.FollowUp
	if database.DB.Where("agent_id = ?", id).First(&fu, c.Param("fid")).Error != nil {
		c.JSON(404, gin.H{"error": "Urutan tidak ditemukan"})
		return
	}
	var req struct {
		Name        *string            `json:"name"`
		Enabled     *bool              `json:"enabled"`
		StopOnReply *bool              `json:"stop_on_reply"`
		Steps       *[]followUpStepReq `json:"steps"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Format data tidak valid"})
		return
	}
	if req.Name != nil {
		name := strings.TrimSpace(*req.Name)
		if name == "" {
			c.JSON(400, gin.H{"error": "Nama urutan wajib diisi"})
			return
		}
		fu.Name = name
	}
	if req.Enabled != nil {
		fu.Enabled = *req.Enabled
	}
	if req.StopOnReply != nil {
		fu.StopOnReply = *req.StopOnReply
	}
	var steps []followUpStepReq
	if req.Steps != nil {
		var err error
		steps, err = normalizeFollowUpSteps(*req.Steps)
		if err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
	}
	if err := database.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Save(&fu).Error; err != nil {
			return err
		}
		if req.Steps != nil {
			return saveSteps(tx, fu.ID, steps)
		}
		return nil
	}); err != nil {
		c.JSON(500, gin.H{"error": "Follow-up belum bisa diperbarui"})
		return
	}
	c.JSON(200, gin.H{"data": followUpResponse(fu)})
}

func DeleteFollowUp(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var fu models.FollowUp
	if database.DB.Where("agent_id = ?", id).First(&fu, c.Param("fid")).Error != nil {
		c.JSON(404, gin.H{"error": "Urutan tidak ditemukan"})
		return
	}
	if !fu.Enabled {
		c.JSON(409, gin.H{"error": "Aktifkan urutan sebelum menambahkan kontak"})
		return
	}
	_ = database.DB.Where("follow_up_id = ?", fu.ID).Delete(&models.FollowUpStep{}).Error
	_ = database.DB.Where("follow_up_id = ?", fu.ID).Delete(&models.FollowUpEnrollment{}).Error
	_ = database.DB.Delete(&fu).Error
	c.JSON(200, gin.H{"message": "Deleted"})
}

// EnrollFollowUp mendaftarkan kontak ke sebuah urutan. Lewati nomor yang sudah opt-out
// atau sudah aktif di urutan ini. Kontak yang dulu pernah ikut & sudah selesai bisa diikutkan lagi.
func EnrollFollowUp(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	tid := currentTenantID(c)
	var fu models.FollowUp
	if database.DB.Where("agent_id = ?", id).First(&fu, c.Param("fid")).Error != nil {
		c.JSON(404, gin.H{"error": "Urutan tidak ditemukan"})
		return
	}
	var req struct {
		Recipients []scheduleRecipient `json:"recipients"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || len(req.Recipients) == 0 {
		c.JSON(400, gin.H{"error": "Penerima wajib diisi"})
		return
	}
	optedOut := optedOutSet(id)
	now := time.Now()
	var added, skipped, invalid, duplicate, optedOutCount, alreadyActive, failed int
	seen := map[string]bool{}
	for _, r := range req.Recipients {
		num := services.NormalizePhone(r.Number)
		if valid, _ := services.ValidatePhoneForWA(num); !valid {
			invalid++
			skipped++
			continue
		}
		if seen[num] {
			duplicate++
			skipped++
			continue
		}
		seen[num] = true
		if optedOut[num] {
			optedOutCount++
			skipped++
			continue
		}
		// Sudah aktif di urutan ini? lewati.
		var existing models.FollowUpEnrollment
		if database.DB.Where("follow_up_id = ? AND number = ?", fu.ID, num).First(&existing).Error == nil {
			if existing.Status == "active" {
				alreadyActive++
				skipped++
				continue
			}
			// daftar ulang: reset enrollment lama.
			updates := map[string]any{
				"enrolled_at": now, "next_step": 0,
				"status": "active", "stopped_reason": "", "last_sent_at": nil,
			}
			if strings.TrimSpace(r.Name) != "" {
				updates["name"] = strings.TrimSpace(r.Name)
			}
			if err := database.DB.Model(&existing).Updates(updates).Error; err != nil {
				failed++
				skipped++
				continue
			}
			added++
			continue
		}
		if err := database.DB.Create(&models.FollowUpEnrollment{
			FollowUpID: fu.ID, Number: num, TenantID: tid, AgentID: id,
			Name: strings.TrimSpace(r.Name), EnrolledAt: now, NextStep: 0, Status: "active",
		}).Error; err != nil {
			failed++
			skipped++
			continue
		}
		added++
	}
	c.JSON(200, gin.H{
		"added": added, "skipped": skipped,
		"details": gin.H{
			"invalid": invalid, "duplicate": duplicate, "opted_out": optedOutCount,
			"already_active": alreadyActive, "failed": failed,
		},
	})
}

// ---- Worker ----

var followUpSweeping sync.Mutex

// processDueFollowUps mengirim langkah follow-up yang jatuh tempo. Dipanggil tiap menit
// dari scheduler. Dijaga mutex agar tidak ada dua sweep berbarengan (cegah dobel kirim).
func processDueFollowUps() {
	if !followUpSweeping.TryLock() {
		return
	}
	defer followUpSweeping.Unlock()

	var enrolls []models.FollowUpEnrollment
	database.DB.Where("status = ?", "active").Order("id asc").Find(&enrolls)

	const maxPerSweep = 40
	sent := 0
	for _, e := range enrolls {
		if sent >= maxPerSweep {
			break
		}
		if !processFollowUpStep(e, services.WA(e.AgentID)) {
			continue
		}
		sent++
		// Jeda kecil antar kirim agar lembut (anti-banned).
		time.Sleep(6 * time.Second)
	}
}

func followUpOptedOut(agentID uint, number string) bool {
	var n int64
	database.DB.Model(&models.OptOut{}).Where("agent_id = ? AND sender = ?", agentID, number).Count(&n)
	return n > 0
}

// stopActiveFollowUps menghentikan enrollment segera ketika pesan masuk diterima,
// sehingga status dashboard akurat tanpa menunggu langkah berikutnya jatuh tempo.
func stopActiveFollowUps(agentID uint, number, reason string) {
	number = services.NormalizePhone(number)
	if agentID == 0 || number == "" {
		return
	}
	followUps := database.DB.Model(&models.FollowUp{}).Select("id").Where("agent_id = ?", agentID)
	if reason != "opt-out" && reason != "pesanan dikonfirmasi" {
		followUps = followUps.Where("stop_on_reply = ?", true)
	}
	if err := database.DB.Model(&models.FollowUpEnrollment{}).
		Where("agent_id = ? AND number = ? AND status = ? AND follow_up_id IN (?)", agentID, number, "active", followUps).
		Updates(map[string]any{"status": "stopped", "stopped_reason": reason}).Error; err != nil {
		log.Printf("FollowUp gagal menghentikan enrollment %s agent %d: %v", number, agentID, err)
	}
}

func fallbackAIFollowUpMessage(name string) string {
	greeting := "Halo Kak"
	if cleanName := strings.TrimSpace(name); cleanName != "" {
		greeting = "Halo " + cleanName
	}
	return greeting + ", kami ingin menindaklanjuti percakapan sebelumnya. Apakah masih ada yang bisa kami bantu?"
}

// generateAIFollowUpMsg membuat pesan follow-up personal pakai AI.
// Menggabungkan instruksi user, riwayat chat, dan persona agent.
func generateAIFollowUpMsg(agent models.Agent, recent services.FollowUpChatContext, step models.FollowUpStep) (string, bool) {
	instruction := strings.TrimSpace(step.AiInstruction)
	if instruction == "" {
		instruction = strings.TrimSpace(step.Message)
	}
	if instruction == "" || !agent.AIEnabled {
		return "", false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	reply, err := generateFollowUpTaskDraftChat(agent.ID, agent.SystemPrompt, agent.Tone,
		"Tulis satu pesan tindak lanjut singkat untuk pelanggan berdasarkan percakapan. Jangan mengarang transaksi, promo atau stok. Tujuan: "+instruction,
		recent.Messages, services.ChatOptions{Context: ctx, DryRun: true, FollowUpDraft: true})
	body := strings.TrimSpace(reply.Reply)
	if err != nil || reply.Escalate || body == "" || strings.Contains(body, "[[") {
		return "", false
	}
	return body, true
}

// An order is evidence of checkout, not a claim that a payment has cleared.
// Earlier orders cannot suppress a deliberately started new sequence.
func orderedSince(db *gorm.DB, tenant, agent uint, number string, since time.Time) (bool, error) {
	var row models.ProductOrder
	err := db.Select("id").Where("tenant_id=? AND agent_id=? AND sender=? AND status=? AND created_at >= ?", tenant, agent, number, "confirmed", since).Limit(1).Find(&row).Error
	return row.ID != 0, err
}

func processFollowUpStep(e models.FollowUpEnrollment, device apiSendDevice) bool {
	defer services.WA(e.AgentID).HoldAccount()()
	db := database.DB
	var fu models.FollowUp
	if db.Where("id = ? AND agent_id = ? AND tenant_id = ? AND enabled = ?", e.FollowUpID, e.AgentID, e.TenantID, true).First(&fu).Error != nil {
		return false
	}
	var steps []models.FollowUpStep
	if db.Where("follow_up_id = ?", fu.ID).Order("step_order, id").Find(&steps).Error != nil || e.NextStep < 0 {
		return false
	}
	current := func() *gorm.DB {
		return db.Model(&models.FollowUpEnrollment{}).
			Where("id = ? AND agent_id = ? AND enrolled_at = ? AND next_step = ? AND status = 'active'", e.ID, e.AgentID, e.EnrolledAt, e.NextStep)
	}
	if e.NextStep >= len(steps) {
		current().Update("status", "completed")
		return false
	}
	step := steps[e.NextStep]
	if time.Now().Before(e.EnrolledAt.Add(time.Duration(step.DelayHours) * time.Hour)) {
		return false
	}

	stop := func(reason string) { current().Updates(map[string]any{"status": "stopped", "stopped_reason": reason}) }
	var reviewed string
	guard := func() error {
		var n int64
		if err := current().Count(&n).Error; err != nil {
			return err
		}
		if n != 1 {
			return errAutomaticReplyPaused
		}
		var latest models.FollowUp
		if err := db.Where("agent_id = ? AND enabled = ?", e.AgentID, true).First(&latest, fu.ID).Error; err != nil {
			return err
		}
		if db.Model(&models.FollowUpStep{}).Where("id = ? AND follow_up_id = ? AND updated_at = ?", step.ID, fu.ID, step.UpdatedAt).Count(&n).Error != nil || n != 1 {
			return errAutomaticReplyPaused
		}
		if err := db.Model(&models.OptOut{}).Where("agent_id = ? AND sender = ?", e.AgentID, e.Number).Count(&n).Error; err != nil {
			return err
		}
		if n > 0 {
			stop("opt-out")
			return errAutomaticReplyPaused
		}
		ordered, err := orderedSince(db, e.TenantID, e.AgentID, e.Number, e.EnrolledAt)
		if err != nil {
			return err
		}
		if ordered {
			stop("pesanan dikonfirmasi")
			return errAutomaticReplyPaused
		}
		if activeConversation(e.AgentID, e.Number) {
			return errAutomaticReplyPaused
		}
		if step.AiGenerated && reviewed != "" {
			var fresh models.Agent
			if err := db.First(&fresh, e.AgentID).Error; err != nil {
				return err
			}
			recent, err := services.ReadFollowUpContext(context.Background(), e.AgentID, e.Number)
			if err != nil {
				return err
			}
			revision, err := followUpRevision(context.Background(), fresh, e.Number, recent.Token)
			if err != nil {
				return err
			}
			if !fresh.AIEnabled || revision != reviewed || !automaticReplyStillAllowed(e.AgentID, e.Number) {
				stop("konteks berubah")
				return errAutomaticReplyPaused
			}
		}
		if latest.StopOnReply || step.AiGenerated {
			if err := db.Model(&models.ChatHistory{}).Where("agent_id = ? AND sender = ? AND COALESCE(revoked,false)=false AND COALESCE(media_type,'') NOT IN ('call','system','deleted_for_me') AND (message <> '' OR (media_type <> '' AND COALESCE(reply,'') = '' AND from_human = ?)) AND created_at > ?", e.AgentID, e.Number, false, e.EnrolledAt).Count(&n).Error; err != nil {
				return err
			}
			if n > 0 {
				stop("dibalas")
				return errAutomaticReplyPaused
			}
		}
		return nil
	}
	key := fmt.Sprintf("%d-%d-%d", e.ID, e.EnrolledAt.UnixNano(), e.NextStep)
	req, err := gateway.NewRequest(e.AgentID, "followup", key, e.Number)
	if err != nil {
		return false
	}
	sender := senderFor(e.AgentID, device)
	result, found, err := sender.Lookup(req)
	if !found && err == nil {
		if guard() != nil || !device.IsConnected() || device.CheckOutbound(e.Number, true) != nil {
			return false
		}
		msg := personalize(spinText(step.Message), e.Name)
		if step.AiGenerated {
			var agent models.Agent
			if db.Where("tenant_id=?", e.TenantID).First(&agent, e.AgentID).Error != nil || !agent.AIEnabled || !automaticReplyStillAllowed(e.AgentID, e.Number) {
				return false
			}
			recent, err := services.ReadFollowUpContext(context.Background(), e.AgentID, e.Number)
			if err != nil {
				return false
			}
			reviewed, err = followUpRevision(context.Background(), agent, e.Number, recent.Token)
			if err != nil {
				return false
			}
			if text, ok := generateAIFollowUpMsg(agent, recent, step); ok {
				msg = text
			} else {
				msg = fallbackAIFollowUpMessage(e.Name)
			}
		}
		msg = strings.TrimSpace(msg)
		if msg == "" || guard() != nil {
			return false
		}
		result, err = sender.Send(context.Background(), req, services.Outbound{To: e.Number, Type: "text", Text: msg, Campaign: true, Automatic: true, Delay: services.AdaptiveAIReplyDelay(msg), BeforeSend: guard})
		recordOutboundHistory(e.AgentID, apiMessageReq{To: e.Number, Type: "text", Text: msg}, result, false)
	}
	if err != nil {
		switch {
		case result.Status == "uncertain", errors.Is(err, gateway.ErrUnknown):
			stop("belum terkonfirmasi")
		case errors.Is(err, gateway.ErrRejected), errors.Is(err, gateway.ErrConflict):
			stop("ditolak")
		}
		return false
	}
	if result.MessageID == "" || (result.Status != "sent" && receiptRank(result.Status) == 0) {
		return false
	}
	state := "active"
	if e.NextStep+1 >= len(steps) {
		state = "completed"
	}
	if err := current().Updates(map[string]any{"next_step": e.NextStep + 1, "status": state, "last_sent_at": result.CreatedAt}).Error; err != nil {
		log.Printf("FollowUp gagal memperbarui enrollment %d: %v", e.ID, err)
	}
	return !result.Replayed
}
