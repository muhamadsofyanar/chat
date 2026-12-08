// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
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

type conversationOperator struct {
	ID   uint   `json:"id"`
	Name string `json:"name"`
}

func eligibleConversationOperators(tx *gorm.DB, agent models.Agent) ([]conversationOperator, error) {
	users := []conversationOperator{}
	err := tx.Model(&models.User{}).Select("users.id, users.name").
		Where("users.active = ?", true).
		Where("(users.tenant_id = ? AND (users.role IN ? OR EXISTS (SELECT 1 FROM user_agent_assignments uaa WHERE uaa.user_id = users.id AND uaa.tenant_id = ? AND uaa.agent_id = ?))) OR (users.is_super_admin = ? AND users.tenant_id IS NULL)", agent.TenantID, []string{"admin", "owner"}, agent.TenantID, agent.ID, true).
		Order("users.name ASC, users.id ASC").Find(&users).Error
	return users, err
}

func effectiveConversationOwner(tx *gorm.DB, agent models.Agent, work models.ConversationWork) uint {
	if work.AssignedUserID == 0 {
		return 0
	}
	users, err := eligibleConversationOperators(tx, agent)
	if err != nil {
		return work.AssignedUserID
	} // fail closed for mutations
	for _, user := range users {
		if user.ID == work.AssignedUserID {
			return user.ID
		}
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
	users, err := eligibleConversationOperators(database.DB, agent)
	if err != nil {
		c.JSON(500, gin.H{"error": "Daftar CS belum bisa dimuat"})
		return
	}
	names := map[uint]string{}
	for _, user := range users {
		names[user.ID] = user.Name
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
	out := make([]gin.H, 0, len(rows))
	now := time.Now()
	for _, row := range rows {
		owner := row.AssignedUserID
		if _, valid := names[owner]; !valid {
			owner = 0
		}
		out = append(out, gin.H{"sender": row.Sender, "assigned_user_id": owner, "assigned_name": names[owner], "status": row.Status, "waiting_since": row.WaitingSince, "due_at": row.DueAt, "overdue": row.Status == "open" && row.WaitingSince != nil && row.DueAt != nil && row.DueAt.Before(now), "version": row.Version})
	}
	c.JSON(200, gin.H{"data": out, "operators": users, "current_user_id": currentUserID(c), "can_manage": isTenantAdmin(c), "sla_minutes": agent.ResponseSLAMinutes})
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

func conversationAction(tx *gorm.DB, agent models.Agent, work *models.ConversationWork, userID, target uint, action string, admin bool) error {
	owner := effectiveConversationOwner(tx, agent, *work)
	// Handoffs created before this feature retain their existing owner.
	var handoff models.Handoff
	if err := tx.Where("agent_id = ? AND sender = ?", agent.ID, work.Sender).First(&handoff).Error; err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return err
	}
	if owner == 0 && handoff.AssignedUserID != 0 {
		owner = effectiveConversationOwner(tx, agent, models.ConversationWork{AssignedUserID: handoff.AssignedUserID})
	}
	if owner != 0 && owner != userID && !(admin && (action == "transfer" || action == "resolve")) {
		return errors.New("Percakapan sedang ditangani CS lain. Minta transfer sebelum membalas.")
	}
	switch action {
	case "claim":
		target = userID
	case "transfer":
		if owner == 0 && !admin {
			return errors.New("Ambil chat terlebih dahulu sebelum mentransfer")
		}
		if target == owner {
			return errors.New("Pilih CS lain atau kembalikan chat yang sedang ditangani ke antrean")
		}
	case "resolve":
		work.Status = "resolved"
		work.AssignedUserID = 0
		work.WaitingSince = nil
		work.DueAt = nil
		now := time.Now()
		work.ResolvedAt = &now
		if err := tx.Where("agent_id = ? AND sender = ?", agent.ID, work.Sender).Delete(&models.Handoff{}).Error; err != nil {
			return err
		}
		return tx.Model(&models.Contact{}).Where("agent_id = ? AND number = ?", agent.ID, work.Sender).Update("manual_pause_until", nil).Error
	default:
		return errors.New("Tindakan tidak valid")
	}
	if target != 0 {
		operators, err := eligibleConversationOperators(tx, agent)
		if err != nil {
			return err
		}
		valid := false
		for _, operator := range operators {
			valid = valid || operator.ID == target
		}
		if !valid {
			return errors.New("CS tujuan tidak aktif atau tidak memiliki akses ke nomor ini")
		}
	}
	work.AssignedUserID = target
	work.Status = "open"
	work.ResolvedAt = nil
	if handoff.ID != 0 {
		status := "waiting"
		if target != 0 {
			status = "handling"
		}
		return tx.Model(&handoff).Updates(map[string]any{"assigned_user_id": target, "status": status, "claimed_at": time.Now()}).Error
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
		Action         string `json:"action"`
		AssignedUserID uint   `json:"assigned_user_id"`
		Version        uint   `json:"version"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Data penugasan tidak valid"})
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
		return conversationAction(tx, agent, work, currentUserID(c), req.AssignedUserID, req.Action, isTenantAdmin(c))
	})
	if err != nil {
		c.JSON(409, gin.H{"error": err.Error()})
		return
	}
	logCSActivity(c, id, sender, "conversation_"+req.Action, fmt.Sprintf("CS %d", req.AssignedUserID))
	publishInboxEvent(id, sender, "assignment")
	c.JSON(200, gin.H{"ok": true})
}

func claimConversationForReply(c *gin.Context, id uint, sender string) bool {
	if services.IsGroupJID(sender) {
		return true
	}
	err := withConversationWork(id, sender, func(tx *gorm.DB, agent models.Agent, work *models.ConversationWork) error {
		return conversationAction(tx, agent, work, currentUserID(c), 0, "claim", isTenantAdmin(c))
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
