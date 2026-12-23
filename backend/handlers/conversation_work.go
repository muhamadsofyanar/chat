// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// Only check the signed-in user and owners of existing work on this number.
func conversationUsers(tx *gorm.DB, agent models.Agent) *gorm.DB {
	return tx.Model(&models.User{}).
		Where("users.active = ?", true).
		Where("(users.tenant_id = ? AND (users.role IN ? OR EXISTS (SELECT 1 FROM user_agent_assignments uaa WHERE uaa.user_id = users.id AND uaa.tenant_id = ? AND uaa.agent_id = ?))) OR (users.is_super_admin = ? AND users.tenant_id IS NULL)", agent.TenantID, []string{"admin", "owner"}, agent.TenantID, agent.ID, true)
}

func effectiveConversationOwner(tx *gorm.DB, agent models.Agent, work models.ConversationWork) uint {
	if work.AssignedUserID == 0 {
		return 0
	}
	var count int64
	err := conversationUsers(tx, agent).Where("users.id=?", work.AssignedUserID).Count(&count).Error
	// Fail closed if access cannot be verified. A database error must not release an active conversation.
	if err != nil || count > 0 {
		return work.AssignedUserID
	}
	return 0
}

func ListConversationWork(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var agent models.Agent
	if database.DB.First(&agent, id).Error != nil {
		c.JSON(404, gin.H{"error": "Nomor tidak ditemukan"})
		return
	}
	rows := []models.ConversationWork{}
	if err := database.DB.Where("agent_id = ?", id).Find(&rows).Error; err != nil {
		c.JSON(500, gin.H{"error": "Penugasan chat belum bisa dimuat"})
		return
	}
	// Existing handoffs remain visible without inventing a deadline for
	// conversations received before response tracking was introduced.
	known := make(map[string]bool, len(rows))
	for _, row := range rows {
		known[row.Sender] = true
	}
	var handoffs []models.Handoff
	if err := database.DB.Where("agent_id = ?", id).Find(&handoffs).Error; err != nil {
		c.JSON(500, gin.H{"error": "Penugasan chat belum bisa dimuat"})
		return
	}
	for _, handoff := range handoffs {
		if !known[handoff.Sender] {
			rows = append(rows, models.ConversationWork{AgentID: id, Sender: handoff.Sender, AssignedUserID: handoff.AssignedUserID, Status: "open", WaitingSince: &handoff.CreatedAt})
		}
	}
	ownerIDs := map[uint]bool{}
	for _, row := range rows {
		if row.AssignedUserID != 0 {
			ownerIDs[row.AssignedUserID] = true
		}
	}
	names := map[uint]string{}
	if len(ownerIDs) > 0 {
		ids := make([]uint, 0, len(ownerIDs))
		for uid := range ownerIDs {
			ids = append(ids, uid)
		}
		var owners []struct {
			ID   uint
			Name string
		}
		if err := conversationUsers(database.DB, agent).Select("users.id", "users.name").Where("users.id IN ?", ids).Find(&owners).Error; err != nil {
			c.JSON(500, gin.H{"error": "Penanggung jawab belum bisa dimuat"})
			return
		}
		for _, owner := range owners {
			names[owner.ID] = owner.Name
		}
	}
	out := make([]gin.H, 0, len(rows))
	now := time.Now()
	for _, row := range rows {
		owner := row.AssignedUserID
		if _, valid := names[owner]; !valid {
			owner = 0
		}
		out = append(out, gin.H{"sender": row.Sender, "assigned_user_id": owner, "assigned_name": names[owner], "status": row.Status, "waiting_since": row.WaitingSince, "due_at": row.DueAt, "overdue": row.Status == "open" && row.WaitingSince != nil && row.DueAt != nil && row.DueAt.Before(now), "version": row.Version})
	}
	c.JSON(200, gin.H{"data": out, "current_user_id": currentUserID(c), "can_manage": isTenantAdmin(c), "sla_minutes": agent.ResponseSLAMinutes})
}

func UpdateConversationSLA(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Minutes *int `json:"minutes"`
	}
	if c.ShouldBindJSON(&req) != nil || req.Minutes == nil || *req.Minutes < 0 || *req.Minutes > 1440 {
		c.JSON(400, gin.H{"error": "Isi target 1–1440 menit, atau 0 untuk menonaktifkan"})
		return
	}
	if err := database.DB.Model(&models.Agent{}).Where("id = ?", id).Update("response_sla_minutes", *req.Minutes).Error; err != nil {
		c.JSON(500, gin.H{"error": "Target waktu belum bisa disimpan"})
		return
	}
	logCSActivity(c, id, "", "response_sla", fmt.Sprintf("%d menit", *req.Minutes))
	publishInboxEvent(id, "", "assignment")
	c.JSON(200, gin.H{"ok": true})
}

// All updates lock the existing parent row. Even the first claim of a new
// conversation is serialized across processes, not just inside one browser.
func withConversationWork(agentID uint, sender string, fn func(*gorm.DB, models.Agent, *models.ConversationWork) error) error {
	return database.DB.Transaction(func(tx *gorm.DB) error {
		var agent models.Agent
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&agent, agentID).Error; err != nil {
			return err
		}
		work := models.ConversationWork{AgentID: agentID, Sender: sender, Status: "open", Version: 0}
		err := tx.Where("agent_id = ? AND sender = ?", agentID, sender).First(&work).Error
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		if errors.Is(err, gorm.ErrRecordNotFound) {
			var handoff models.Handoff
			if err := tx.Where("agent_id = ? AND sender = ?", agentID, sender).First(&handoff).Error; err == nil {
				work.AssignedUserID = handoff.AssignedUserID
				work.WaitingSince = &handoff.CreatedAt
			} else if !errors.Is(err, gorm.ErrRecordNotFound) {
				return err
			}
		}
		if err := fn(tx, agent, &work); err != nil {
			return err
		}
		work.Version++
		return tx.Save(&work).Error
	})
}

func conversationAction(tx *gorm.DB, agent models.Agent, work *models.ConversationWork, userID uint, action string, admin bool) error {
	owner := effectiveConversationOwner(tx, agent, *work)
	// Handoffs created before this feature retain their existing owner.
	var handoff models.Handoff
	if err := tx.Where("agent_id = ? AND sender = ?", agent.ID, work.Sender).First(&handoff).Error; err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return err
	}
	if owner == 0 && handoff.AssignedUserID != 0 {
		owner = effectiveConversationOwner(tx, agent, models.ConversationWork{AssignedUserID: handoff.AssignedUserID})
	}
	if owner != 0 && owner != userID && !(admin && action == "resolve") {
		return errors.New("Percakapan sedang ditangani CS lain.")
	}
	switch action {
	case "claim":
		if userID == 0 {
			return errors.New("Pengguna tidak valid")
		}
		if owner != userID {
			var allowed int64
			if err := conversationUsers(tx, agent).Where("users.id = ?", userID).Count(&allowed).Error; err != nil {
				return err
			}
			if allowed == 0 {
				return errors.New("Anda tidak memiliki akses ke nomor ini")
			}
		}
	case "resolve":
		work.Status = "resolved"
		work.AssignedUserID = 0
		work.WaitingSince = nil
		work.DueAt = nil
		now := time.Now()
		work.ResolvedAt = &now
		if err := cancelPendingAIReplies(tx, agent.ID, work.Sender); err != nil {
			return err
		}
		if err := tx.Where("agent_id = ? AND sender = ?", agent.ID, work.Sender).Delete(&models.Handoff{}).Error; err != nil {
			return err
		}
		return tx.Model(&models.Contact{}).Where("agent_id = ? AND number = ?", agent.ID, work.Sender).Update("manual_pause_until", nil).Error
	default:
		return errors.New("Tindakan tidak valid")
	}
	work.AssignedUserID = userID
	work.Status = "open"
	work.ResolvedAt = nil
	if handoff.ID != 0 {
		return tx.Model(&handoff).Updates(map[string]any{"assigned_user_id": userID, "status": "handling", "claimed_at": time.Now()}).Error
	}
	return nil
}

func ChangeConversationWork(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	sender := services.NormalizePhone(c.Param("sender"))
	if valid, _ := services.ValidatePhoneForWA(sender); !valid {
		c.JSON(400, gin.H{"error": "Pilih percakapan pelanggan yang valid"})
		return
	}
	var req struct {
		Sender  string `json:"sender"`
		Action  string `json:"action"`
		Version uint   `json:"version"`
	}
	decoder := json.NewDecoder(c.Request.Body)
	decoder.DisallowUnknownFields()
	if decoder.Decode(&req) != nil || (req.Sender != "" && services.NormalizePhone(req.Sender) != sender) ||
		(req.Action != "claim" && req.Action != "resolve") {
		c.JSON(400, gin.H{"error": "Tindakan penanganan chat tidak valid"})
		return
	}
	var count int64
	if err := database.DB.Model(&models.ChatHistory{}).Where("agent_id = ? AND sender = ?", id, sender).Count(&count).Error; err != nil || count == 0 {
		c.JSON(404, gin.H{"error": "Percakapan tidak ditemukan"})
		return
	}
	err := withConversationWork(id, sender, func(tx *gorm.DB, agent models.Agent, work *models.ConversationWork) error {
		if work.Version != req.Version {
			return errors.New("Penugasan berubah. Muat ulang sebelum melanjutkan.")
		}
		return conversationAction(tx, agent, work, currentUserID(c), req.Action, isTenantAdmin(c))
	})
	if err != nil {
		c.JSON(409, gin.H{"error": err.Error()})
		return
	}
	logCSActivity(c, id, sender, "conversation_"+req.Action, fmt.Sprintf("CS %d", currentUserID(c)))
	publishInboxEvent(id, sender, "assignment")
	c.JSON(200, gin.H{"ok": true})
}

func claimConversationForReply(c *gin.Context, id uint, sender string) bool {
	if services.IsGroupJID(sender) {
		return true
	}
	err := withConversationWork(id, sender, func(tx *gorm.DB, agent models.Agent, work *models.ConversationWork) error {
		return conversationAction(tx, agent, work, currentUserID(c), "claim", isTenantAdmin(c))
	})
	if err != nil {
		c.JSON(409, gin.H{"error": err.Error()})
		return false
	}
	publishInboxEvent(id, sender, "assignment")
	return true
}

func conversationHandledByCS(agentID uint, sender string) bool {
	var work models.ConversationWork
	if err := database.DB.Where("agent_id = ? AND sender = ? AND status = 'open' AND assigned_user_id > 0", agentID, sender).First(&work).Error; err != nil {
		return !errors.Is(err, gorm.ErrRecordNotFound)
	}
	var agent models.Agent
	if database.DB.First(&agent, agentID).Error != nil {
		return true
	}
	return effectiveConversationOwner(database.DB, agent, work) != 0
}

func recordConversationIncoming(agentID uint, sender string, eventAt, receivedAt time.Time) error {
	if services.IsGroupJID(sender) || strings.TrimSpace(sender) == "" {
		return nil
	}
	return withConversationWork(agentID, sender, func(tx *gorm.DB, agent models.Agent, work *models.ConversationWork) error {
		if work.LastIncomingAt != nil && !eventAt.After(*work.LastIncomingAt) {
			return nil
		}
		work.LastIncomingAt = &eventAt
		// A delayed incoming event older than a known reply does not reopen it.
		if work.LastResponseAt != nil && !eventAt.After(*work.LastResponseAt) {
			return nil
		}
		work.Status = "open"
		work.ResolvedAt = nil
		if work.WaitingSince == nil {
			at := receivedAt.Truncate(time.Second)
			work.WaitingSince = &at
			if agent.ResponseSLAMinutes > 0 {
				due := at.Add(time.Duration(agent.ResponseSLAMinutes) * time.Minute)
				work.DueAt = &due
			}
		}
		return nil
	})
}

func recordConversationResponse(agentID uint, sender string, at time.Time, human bool) {
	if services.IsGroupJID(sender) || strings.TrimSpace(sender) == "" {
		return
	}
	if !human {
		var count int64
		if database.DB.Model(&models.Handoff{}).Where("agent_id = ? AND sender = ?", agentID, sender).Count(&count).Error != nil || count > 0 {
			return
		}
	}
	err := withConversationWork(agentID, sender, func(_ *gorm.DB, _ models.Agent, work *models.ConversationWork) error {
		if work.LastResponseAt == nil || at.After(*work.LastResponseAt) {
			work.LastResponseAt = &at
		}
		if work.LastIncomingAt == nil || !at.Before(*work.LastIncomingAt) {
			work.WaitingSince = nil
			work.DueAt = nil
		}
		return nil
	})
	if err == nil {
		publishInboxEvent(agentID, sender, "assignment")
	}
}
