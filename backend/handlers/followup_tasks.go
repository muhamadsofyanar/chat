// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"fmt"
	"io"
	"log"
	"mime/multipart"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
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
	RemoveFile   bool `json:"remove_file"`
	IncludeFile  bool `json:"include_file"`
	upload       *multipart.FileHeader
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
	if !bindFollowUpTask(c, req) {
		return false
	}
	req.Reason, req.Draft, req.Name = strings.TrimSpace(req.Reason), strings.TrimSpace(req.Draft), strings.TrimSpace(req.Name)
	if req.Reason == "" || len([]rune(req.Reason)) > 1000 || len([]rune(req.Draft)) > 4000 || len([]rune(req.Name)) > 160 {
		c.JSON(400, gin.H{"error": "Isi catatan CS hingga 1.000 karakter dan pesan hingga 4.000 karakter."})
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
	file, ok := storeFollowUpFile(c, id, req.upload)
	if !ok {
		return
	}
	task := models.FollowUpTask{FileName: file.FileName, MediaPath: file.MediaPath, FileSize: file.FileSize, Mimetype: file.Mimetype, AgentID: id, Number: number, Name: req.Name, Reason: req.Reason, Draft: req.Draft, DueAt: req.DueAt,
		Status: "pending", Source: "manual", Version: 1, CreatedBy: currentUserID(c), SourceKey: services.FollowUpKey("manual", fmt.Sprint(id), fmt.Sprint(currentUserID(c)), req.RequestID)}
	result := database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&task)
	if (result.Error != nil || result.RowsAffected == 0) && file.MediaPath != "" {
		os.Remove(file.MediaPath)
	}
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
	file, ok := storeFollowUpFile(c, task.AgentID, req.upload)
	if !ok {
		return
	}
	updates := map[string]any{"reason": req.Reason, "draft": req.Draft, "due_at": req.DueAt, "version": gorm.Expr("version + 1")}
	replace := req.upload != nil || req.RemoveFile
	if replace {
		updates["file_name"], updates["file_size"] = file.FileName, file.FileSize
		updates["media_path"], updates["mimetype"] = file.MediaPath, file.Mimetype
	}
	result := followUpTaskQuery(task.AgentID).Where("id = ? AND version = ? AND status = 'pending'", task.ID, req.Version).Updates(updates)
	if (result.Error != nil || result.RowsAffected == 0) && file.MediaPath != "" {
		os.Remove(file.MediaPath)
	}
	if result.Error != nil {
		c.JSON(500, gin.H{"error": "Pengingat belum bisa disimpan"})
		return
	}
	if result.RowsAffected == 0 {
		c.JSON(409, gin.H{"error": "Tindak lanjut berubah. Muat ulang sebelum menyimpan."})
		return
	}
	if replace && task.MediaPath != "" {
		os.Remove(task.MediaPath)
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
	reviewFollowUpDraft(c, task)
}

// Share the existing read-only AI draft path. A preview must never create a
// reminder, schedule a send or alter the customer's conversation.
func InboxFollowUpDraft(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Sender string `json:"sender"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Pilih percakapan."})
		return
	}
	if _, ok := directInboxPeer(c, id, req.Sender); !ok {
		return
	}
	if err := services.FollowUpRecipientAllowed(c.Request.Context(), id, req.Sender); err != nil {
		c.JSON(409, gin.H{"error": err.Error()})
		return
	}
	reviewFollowUpDraft(c, models.FollowUpTask{AgentID: id, Number: req.Sender, Reason: "Tindak lanjuti kebutuhan terakhir yang masih terbuka. Jangan menyatakan sudah menjadwalkan sesuatu atau mengasumsikan waktu pengiriman"})
}

func reviewFollowUpDraft(c *gin.Context, task models.FollowUpTask) {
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
	if task.ID == 0 && (!agent.AIEnabled || services.WA(agent.ID).InboxBlocked(task.Number)) {
		c.JSON(409, gin.H{"error": "Draf AI belum tersedia untuk chat ini."})
		return
	}
	var reviewToken string
	if task.ID == 0 {
		reviewToken, err = followUpRevision(c.Request.Context(), agent, task.Number, context.Token)
		if err != nil {
			c.JSON(503, gin.H{"error": "Sumber draf belum dapat diperiksa."})
			return
		}
	}
	// Never use an operator's internal note as customer-facing prompt content.
	goal := "Tindak lanjuti kebutuhan terakhir yang masih terbuka dari percakapan"
	if task.ID == 0 {
		goal = task.Reason
	}
	result, err := generateFollowUpTaskDraftChat(task.AgentID, agent.SystemPrompt, agent.Tone,
		"Susun draf pesan tindak lanjut untuk pelanggan, siap ditinjau CS. Tujuan: "+goal+". Gunakan percakapan yang disertakan sebagai konteks. Jangan mengarang harga, diskon, stok, pesanan atau janji. Akhiri dengan pertanyaan yang memudahkan pelanggan melanjutkan percakapan.",
		context.Messages, services.ChatOptions{Context: c.Request.Context(), DryRun: true, FollowUpDraft: true})
	if err != nil || result.Escalate || strings.TrimSpace(result.Reply) == "" || strings.Contains(result.Reply, "[[") {
		c.JSON(422, followUpDraftFailure(result, err, c.Request.Context().Err()))
		return
	}
	latest, err := services.ReadFollowUpContext(c.Request.Context(), task.AgentID, task.Number)
	var current models.FollowUpTask
	changed := task.ID != 0 && (followUpTaskQuery(task.AgentID).Where("id = ?", task.ID).First(&current).Error != nil || current.Version != task.Version)
	if err != nil || changed || latest.Token != context.Token {
		c.JSON(409, gin.H{"error": "Percakapan atau pengingat berubah saat AI bekerja. Muat ulang lalu coba kembali."})
		return
	}
	if task.ID == 0 {
		var fresh models.Agent
		if database.DB.WithContext(c.Request.Context()).First(&fresh, agent.ID).Error != nil || !fresh.AIEnabled {
			c.JSON(409, gin.H{"error": "Periksa pengaturan AI."})
			return
		}
		revision, revisionErr := followUpRevision(c.Request.Context(), fresh, task.Number, latest.Token)
		if revisionErr != nil || reviewToken != revision {
			c.JSON(409, gin.H{"error": "Informasi bisnis berubah. Buat ulang draf."})
			return
		}
		c.JSON(200, gin.H{"data": gin.H{"draft": result.Reply, "context_token": reviewToken}})
		return
	}
	c.JSON(200, gin.H{"draft": result.Reply, "context_token": context.Token, "sources": result.Trace.AnswerSources})
}

// Injected in tests; production always uses the same immediate-send path as Inbox.
var followUpTaskConnected = func(agentID uint) bool { return services.WA(agentID).IsConnected() }
var sendFollowUpTaskMessage = func(ctx context.Context, task models.FollowUpTask, message services.Outbound) (string, error) {
	pauseAIForManualReply(task.AgentID, task.Number)
	return sendFollowUpTaskUsing(ctx, task, message, senderFor(task.AgentID, services.WA(task.AgentID)))
}

func sendFollowUpTaskUsing(ctx context.Context, task models.FollowUpTask, m services.Outbound, s gateway.Sender) (string, error) {
	key := fmt.Sprintf("%d-%d", task.ID, task.Version)
	payload := []string{task.Number, m.Text}
	if m.Type == "document" {
		payload = append(payload, m.Type, m.Filename, m.MIME, gateway.Digest(m.Bytes))
	}
	request, err := gateway.NewRequest(task.AgentID, "followup_task", key, payload)
	if err != nil {
		return "", err
	}
	m.To, m.Immediate = task.Number, true
	result, err := s.SendWithReservation(ctx, request, m, func(tx *gorm.DB, delivery models.GatewayDelivery) error {
		// Persist the stanza before it can escape over the network. A
		// restart or late acknowledgement can now resolve this exact task.
		q := tx.Model(&models.FollowUpTask{}).Where("id = ? AND agent_id = ? AND status = 'sending' AND version = ?", task.ID, task.AgentID, task.Version+1).
			Update("wa_msg_id", delivery.MessageID)
		if q.Error != nil {
			return q.Error
		}
		if q.RowsAffected != 1 {
			return gateway.ErrAlreadyClaimed
		}
		return nil
	})
	return result.MessageID, err
}

// On startup, never re-enqueue a claimed manual task. A previously confirmed
// send is completed from the ledger, all other claims require evidence.
func RecoverFollowUpTasks(db *gorm.DB) error {
	return db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&models.FollowUpTask{}).Where("status = ?", "sending").
			Updates(map[string]any{"status": "uncertain", "outcome": "delivery_unconfirmed"}).Error; err != nil {
			return err
		}
		return completeConfirmedTasks(tx)
	})
}

func completeConfirmedTasks(db *gorm.DB) error {
	return db.Model(&models.FollowUpTask{}).Where("status = ? AND wa_msg_id <> ''", "uncertain").
		Where("EXISTS (SELECT 1 FROM gateway_deliveries d WHERE d.agent_id = follow_up_tasks.agent_id AND d.message_id = follow_up_tasks.wa_msg_id AND d.purpose = ? AND d.status IN ?)", "followup_task", []string{"sent", "delivered", "read", "played"}).
		Updates(map[string]any{"status": "completed", "outcome": "sent", "completed_at": time.Now(), "version": gorm.Expr("version + 1")}).Error
}

func reconcileFollowUpReceipts(agentID uint, ids []string) {
	if len(ids) == 0 {
		return
	}
	if err := completeConfirmedTasks(database.DB.Where("agent_id = ? AND wa_msg_id IN ?", agentID, ids)); err != nil {
		log.Printf("Status tindak lanjut agent %d belum dapat diperbarui: %v", agentID, err)
	}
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
	if task.Status != "pending" || req.Version != task.Version {
		c.JSON(409, gin.H{"error": "Pengingat berubah. Muat ulang."})
		return
	}
	out := services.Outbound{Type: "text", Text: strings.TrimSpace(req.Draft)}
	if req.IncludeFile {
		file, err := openFollowUpFile(task)
		if err != nil {
			c.JSON(409, gin.H{"error": "File tidak tersedia. Periksa lampiran."})
			return
		}
		data, err := io.ReadAll(io.LimitReader(file, task.FileSize+1))
		file.Close()
		if err != nil || int64(len(data)) != task.FileSize {
			c.JSON(409, gin.H{"error": "File tidak lengkap. Unggah ulang."})
			return
		}
		out.Type, out.Filename, out.MIME, out.Bytes = "document", task.FileName, task.Mimetype, data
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
	waID, sendErr := sendFollowUpTaskMessage(c.Request.Context(), task, out)
	if sendErr != nil {
		// An acknowledgement may have been lost. Never automatically retry an
		// ambiguous send, including after a process restart or client timeout.
		followUpTaskQuery(task.AgentID).Where("id = ? AND status = 'sending'", task.ID).Updates(map[string]any{"status": "uncertain", "outcome": "delivery_unconfirmed", "wa_msg_id": waID})
		if waID != "" {
			reconcileFollowUpReceipts(task.AgentID, []string{waID})
		}
		c.JSON(502, gin.H{"error": "Status kirim belum dapat dipastikan. Periksa Inbox sebelum membuat pesan baru; pengiriman tidak diulang otomatis."})
		return
	}
	now := time.Now().Truncate(time.Second)
	recordConversationResponse(task.AgentID, task.Number, now, true)
	row := models.ChatHistory{AgentID: task.AgentID, Sender: task.Number, Reply: strings.TrimSpace(req.Draft), FromHuman: true, WAMsgID: waID, DeliveryStatus: "sent", CreatedAt: now}
	if req.IncludeFile {
		row.MediaType, row.FileName, row.Mimetype, row.MediaPath = out.Type, out.Filename, out.MIME, task.MediaPath
		row.MediaFetchStatus = "available"
		// A reminder can predate the usual Inbox retention window.
		os.Chtimes(task.MediaPath, now, now)
	}
	recorded := database.DB.Clauses(clause.OnConflict{DoNothing: true}).Create(&row).Error == nil
	reconcileBufferedReceipt(task.AgentID, waID)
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
