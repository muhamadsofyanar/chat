// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func followUpTaskQuery(agentID uint) *gorm.DB {
	return database.DB.Model(&models.FollowUpTask{}).Where("agent_id = ?", agentID)
}

func ListFollowUpTasks(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	now := time.Now().In(services.FollowUpLocation)
	tomorrow := time.Date(now.Year(), now.Month(), now.Day()+1, 0, 0, 0, 0, services.FollowUpLocation)
	open := "status IN ('pending','sending','uncertain')"
	counts := map[string]int64{}
	for key, where := range map[string]string{"today": open + " AND due_at < ?", "scheduled": open + " AND due_at >= ?", "done": "status IN ('completed','cancelled')"} {
		var count int64
		q := followUpTaskQuery(id)
		if key == "done" {
			q = q.Where(where)
		} else {
			q = q.Where(where, tomorrow)
		}
		if err := q.Count(&count).Error; err != nil {
			c.JSON(500, gin.H{"error": "Daftar tindak lanjut belum bisa dimuat"})
			return
		}
		counts[key] = count
	}
	q := followUpTaskQuery(id)
	switch c.DefaultQuery("view", "today") {
	case "today":
		q = q.Where(open+" AND due_at < ?", tomorrow)
	case "scheduled":
		q = q.Where(open+" AND due_at >= ?", tomorrow)
	case "done":
		q = q.Where("status IN ('completed','cancelled')")
	default:
		c.JSON(400, gin.H{"error": "Pilihan daftar tidak valid"})
		return
	}
	if search := strings.TrimSpace(c.Query("q")); search != "" {
		pattern := "%" + strings.NewReplacer("%", "\\%", "_", "\\_").Replace(search) + "%"
		q = q.Where("name LIKE ? OR number LIKE ? OR reason LIKE ?", pattern, pattern, pattern)
	}
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	if page < 1 {
		page = 1
	}
	if page > 10000 {
		page = 10000
	}
	var total int64
	if err := q.Count(&total).Error; err != nil {
		c.JSON(500, gin.H{"error": "Daftar belum bisa dimuat"})
		return
	}
	rows := []models.FollowUpTask{}
	order := "due_at ASC, id ASC"
	if c.Query("view") == "done" {
		order = "updated_at DESC, id DESC"
	}
	if err := q.Order(order).Offset((page - 1) * 25).Limit(25).Find(&rows).Error; err != nil {
		c.JSON(500, gin.H{"error": "Daftar belum bisa dimuat"})
		return
	}
	c.JSON(200, gin.H{"data": rows, "counts": counts, "total": total, "page": page, "page_size": 25, "timezone": "Asia/Jakarta", "server_now": now})
}

func resolveFollowUpTask(c *gin.Context) (models.FollowUpTask, bool) {
	var task models.FollowUpTask
	id, ok := resolveAgent(c)
	if !ok {
		return task, false
	}
	taskID, err := strconv.ParseUint(c.Param("taskID"), 10, 32)
	if err != nil || followUpTaskQuery(id).Where("id = ?", taskID).First(&task).Error != nil {
		c.JSON(404, gin.H{"error": "Tindak lanjut tidak ditemukan"})
		return task, false
	}
	return task, true
}

func GetFollowUpTask(c *gin.Context) {
	task, ok := resolveFollowUpTask(c)
	if !ok {
		return
	}
	context, err := services.ReadFollowUpContext(c.Request.Context(), task.AgentID, task.Number)
	if err != nil {
		c.JSON(500, gin.H{"error": "Percakapan belum bisa dimuat"})
		return
	}
	c.JSON(200, gin.H{"data": task, "context": context, "opted_out": followUpOptedOut(task.AgentID, task.Number)})
}

type followUpTaskRequest struct {
	Number       string    `json:"number"`
	Name         string    `json:"name"`
	Reason       string    `json:"reason"`
	Draft        string    `json:"draft"`
	DueAt        time.Time `json:"due_at"`
	Version      uint      `json:"version"`
	RequestID    string    `json:"request_id"`
	ContextToken string    `json:"context_token"`
}

func validFollowUpTaskInput(c *gin.Context, req *followUpTaskRequest) bool {
	if c.ShouldBindJSON(req) != nil {
		c.JSON(400, gin.H{"error": "Data tindak lanjut tidak valid"})
		return false
	}
	req.Reason, req.Draft, req.Name = strings.TrimSpace(req.Reason), strings.TrimSpace(req.Draft), strings.TrimSpace(req.Name)
	if req.Reason == "" || len([]rune(req.Reason)) > 1000 || len([]rune(req.Draft)) > 4000 || len([]rune(req.Name)) > 160 {
		c.JSON(400, gin.H{"error": "Isi tujuan singkat dan pesan maksimal 4.000 karakter"})
		return false
	}
	return true
}

func CreateFollowUpTask(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req followUpTaskRequest
	if !validFollowUpTaskInput(c, &req) {
		return
	}
	number := services.NormalizePhone(req.Number)
	if number == "" || len(req.RequestID) < 16 || len(req.RequestID) > 80 {
		c.JSON(400, gin.H{"error": "Pilih pelanggan dan coba simpan kembali"})
		return
	}
	if err := services.ValidateFollowUpDue(req.DueAt, time.Now()); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}
	if err := services.FollowUpRecipientAllowed(c.Request.Context(), id, number); err != nil {
		c.JSON(409, gin.H{"error": err.Error()})
		return
	}
	task := models.FollowUpTask{AgentID: id, Number: number, Name: req.Name, Reason: req.Reason, Draft: req.Draft, DueAt: req.DueAt,
		Status: "pending", Source: "manual", Version: 1, CreatedBy: currentUserID(c), SourceKey: services.FollowUpKey("manual", fmt.Sprint(id), fmt.Sprint(currentUserID(c)), req.RequestID)}
	result := database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&task)
	if result.Error != nil {
		c.JSON(500, gin.H{"error": "Pengingat belum bisa disimpan"})
		return
	}
	if err := followUpTaskQuery(id).Where("source_key = ?", task.SourceKey).First(&task).Error; err != nil {
		c.JSON(500, gin.H{"error": "Pengingat belum bisa dimuat"})
		return
	}
	if result.RowsAffected > 0 {
		logCSActivity(c, id, number, "follow_up_create", task.Reason)
	}
	c.JSON(201, gin.H{"data": task})
}

func UpdateFollowUpTask(c *gin.Context) {
	task, ok := resolveFollowUpTask(c)
	if !ok {
		return
	}
	var req followUpTaskRequest
	if !validFollowUpTaskInput(c, &req) {
		return
	}
	if !req.DueAt.Equal(task.DueAt) {
		if err := services.ValidateFollowUpDue(req.DueAt, time.Now()); err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
	}
	result := followUpTaskQuery(task.AgentID).Where("id = ? AND version = ? AND status = 'pending'", task.ID, req.Version).
		Updates(map[string]any{"reason": req.Reason, "draft": req.Draft, "due_at": req.DueAt, "version": gorm.Expr("version + 1")})
	if result.Error != nil {
		c.JSON(500, gin.H{"error": "Pengingat belum bisa disimpan"})
		return
	}
	if result.RowsAffected == 0 {
		c.JSON(409, gin.H{"error": "Tindak lanjut berubah. Muat ulang sebelum menyimpan."})
		return
	}
	logCSActivity(c, task.AgentID, task.Number, "follow_up_update", req.Reason)
	c.JSON(200, gin.H{"ok": true})
}

func FinishFollowUpTask(c *gin.Context) {
	task, ok := resolveFollowUpTask(c)
	if !ok {
		return
	}
	var req struct {
		Version uint   `json:"version"`
		Action  string `json:"action"`
	}
	if c.ShouldBindJSON(&req) != nil || (req.Action != "complete" && req.Action != "cancel") {
		c.JSON(400, gin.H{"error": "Pilih selesai atau batalkan"})
		return
	}
	if task.Status == "sending" && time.Since(task.UpdatedAt) < 2*time.Minute {
		c.JSON(409, gin.H{"error": "Tunggu proses pengiriman selesai"})
		return
	}
	status, outcome := "completed", "handled_manually"
	if req.Action == "cancel" {
		status, outcome = "cancelled", "cancelled_by_cs"
	}
	now := time.Now()
	result := followUpTaskQuery(task.AgentID).Where("id = ? AND version = ? AND status IN ('pending','uncertain','sending')", task.ID, req.Version).
		Updates(map[string]any{"status": status, "outcome": outcome, "completed_by": currentUserID(c), "completed_at": now, "version": gorm.Expr("version + 1")})
	if result.Error != nil {
		c.JSON(500, gin.H{"error": "Status belum bisa diperbarui"})
		return
	}
	if result.RowsAffected == 0 {
		c.JSON(409, gin.H{"error": "Tindak lanjut berubah. Muat ulang daftar."})
		return
	}
	logCSActivity(c, task.AgentID, task.Number, "follow_up_"+req.Action, task.Reason)
	c.JSON(200, gin.H{"ok": true})
}

// Tests replace the AI boundary so draft handling never needs a live provider.
var generateFollowUpTaskDraftChat = services.ChatWithKnowledge

func GenerateFollowUpTaskDraft(c *gin.Context) {
	task, ok := resolveFollowUpTask(c)
	if !ok {
		return
	}
	if task.Status != "pending" {
		c.JSON(409, gin.H{"error": "Tindak lanjut ini sudah ditangani"})
		return
	}
	context, err := services.ReadFollowUpContext(c.Request.Context(), task.AgentID, task.Number)
	if err != nil {
		c.JSON(500, gin.H{"error": "Percakapan belum bisa dimuat"})
		return
	}
	var agent models.Agent
	if database.DB.First(&agent, task.AgentID).Error != nil {
		c.JSON(404, gin.H{"error": "Asisten tidak ditemukan"})
		return
	}
	result, err := generateFollowUpTaskDraftChat(task.AgentID, agent.SystemPrompt, agent.Tone,
		"Susun draf pesan tindak lanjut untuk pelanggan, siap ditinjau CS. Tujuan: "+task.Reason+". Gunakan percakapan yang disertakan sebagai konteks. Jangan mengarang harga, diskon, stok, pesanan atau janji. Akhiri dengan pertanyaan yang memudahkan pelanggan melanjutkan percakapan.",
		context.Messages, services.ChatOptions{Context: c.Request.Context(), DryRun: true, FollowUpDraft: true})
	if err != nil || result.Escalate || strings.TrimSpace(result.Reply) == "" || strings.Contains(result.Reply, "[[") {
		c.JSON(422, followUpDraftFailure(result, err, c.Request.Context().Err()))
		return
	}
	latest, err := services.ReadFollowUpContext(c.Request.Context(), task.AgentID, task.Number)
	var current models.FollowUpTask
	if err != nil || followUpTaskQuery(task.AgentID).Where("id = ?", task.ID).First(&current).Error != nil || current.Version != task.Version || latest.Token != context.Token {
		c.JSON(409, gin.H{"error": "Percakapan atau pengingat berubah saat AI bekerja. Muat ulang lalu coba kembali."})
		return
	}
	c.JSON(200, gin.H{"draft": result.Reply, "context_token": context.Token, "sources": result.Trace.AnswerSources})
}

// Injected in tests; production always uses the same immediate-send path as Inbox.
var followUpTaskConnected = func(agentID uint) bool { return services.WA(agentID).IsConnected() }
var sendFollowUpTaskText = func(agentID uint, number, message string) (string, error) {
	pauseAIForManualReply(agentID, number)
	return services.WA(agentID).SendImmediateTextAndGetID(number, message)
}

func SendFollowUpTask(c *gin.Context) {
	task, ok := resolveFollowUpTask(c)
	if !ok {
		return
	}
	var req followUpTaskRequest
	if c.ShouldBindJSON(&req) != nil || strings.TrimSpace(req.Draft) == "" || len([]rune(req.Draft)) > 4000 || req.ContextToken == "" {
		c.JSON(400, gin.H{"error": "Tinjau percakapan dan isi pesan terlebih dahulu"})
		return
	}
	if task.Status == "completed" && task.Outcome == "sent" {
		c.JSON(200, gin.H{"ok": true, "already_sent": true})
		return
	}
	if err := services.FollowUpRecipientAllowed(c.Request.Context(), task.AgentID, task.Number); err != nil {
		c.JSON(409, gin.H{"error": err.Error()})
		return
	}
	context, err := services.ReadFollowUpContext(c.Request.Context(), task.AgentID, task.Number)
	if err != nil {
		c.JSON(500, gin.H{"error": "Percakapan belum bisa diperiksa"})
		return
	}
	if context.Token != req.ContextToken {
		c.JSON(409, gin.H{"error": "Percakapan berubah. Muat ulang dan tinjau pesan terbaru sebelum mengirim."})
		return
	}
	if !followUpTaskConnected(task.AgentID) {
		c.JSON(409, gin.H{"error": "WhatsApp belum tersambung. Hubungkan nomor sebelum mengirim."})
		return
	}
	if !claimConversationForReply(c, task.AgentID, task.Number) {
		return
	}
	claim := followUpTaskQuery(task.AgentID).Where("id = ? AND version = ? AND status = 'pending'", task.ID, req.Version).
		Updates(map[string]any{"status": "sending", "draft": strings.TrimSpace(req.Draft), "version": gorm.Expr("version + 1")})
	if claim.Error != nil {
		c.JSON(500, gin.H{"error": "Pengiriman belum bisa dimulai"})
		return
	}
	if claim.RowsAffected == 0 {
		c.JSON(409, gin.H{"error": "Tindak lanjut berubah atau sedang dikirim oleh CS lain. Muat ulang daftar."})
		return
	}
	// Claiming may wait for another operator's transaction. Recheck the
	// reviewed context and opt-out immediately before the external send.
	latest, contextErr := services.ReadFollowUpContext(c.Request.Context(), task.AgentID, task.Number)
	recipientErr := services.FollowUpRecipientAllowed(c.Request.Context(), task.AgentID, task.Number)
	if contextErr != nil || latest.Token != req.ContextToken || recipientErr != nil {
		release := followUpTaskQuery(task.AgentID).Where("id = ? AND status = 'sending' AND version = ?", task.ID, req.Version+1).Update("status", "pending")
		message := "Percakapan berubah atau belum bisa diperiksa. Muat ulang dan tinjau kembali sebelum mengirim."
		if recipientErr != nil {
			message = recipientErr.Error()
		}
		if release.Error != nil {
			message = "Pesan belum dikirim, tetapi status pengingat belum bisa diperbarui. Muat ulang daftar."
		}
		c.JSON(409, gin.H{"error": message})
		return
	}
	waID, sendErr := sendFollowUpTaskText(task.AgentID, task.Number, strings.TrimSpace(req.Draft))
	if sendErr != nil {
		// An acknowledgement may have been lost. Never automatically retry an
		// ambiguous send, including after a process restart or client timeout.
		followUpTaskQuery(task.AgentID).Where("id = ? AND status = 'sending'", task.ID).Updates(map[string]any{"status": "uncertain", "outcome": "delivery_unconfirmed"})
		c.JSON(502, gin.H{"error": "Status kirim belum dapat dipastikan. Periksa Inbox sebelum membuat pesan baru; pengiriman tidak diulang otomatis."})
		return
	}
	now := time.Now().Truncate(time.Second)
	recordConversationResponse(task.AgentID, task.Number, now, true)
	row := models.ChatHistory{AgentID: task.AgentID, Sender: task.Number, Reply: strings.TrimSpace(req.Draft), FromHuman: true, WAMsgID: waID, DeliveryStatus: "sent", CreatedAt: now}
	recorded := database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error == nil
	completed := followUpTaskQuery(task.AgentID).Where("id = ? AND status = 'sending'", task.ID).
		Updates(map[string]any{"status": "completed", "outcome": "sent", "wa_msg_id": waID, "completed_at": now, "completed_by": currentUserID(c)})
	touchInboxLastMsg(task.AgentID, task.Number, now)
	logCSActivity(c, task.AgentID, task.Number, "follow_up_send", req.Draft)
	warning := ""
	if !recorded || completed.Error != nil {
		warning = "Pesan terkirim, tetapi pencatatan belum lengkap. Segarkan Inbox; jangan kirim ulang."
	}
	c.JSON(200, gin.H{"ok": true, "recorded": recorded, "warning": warning})
}
