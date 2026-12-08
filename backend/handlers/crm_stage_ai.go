// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"errors"
	"log"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func maybeAssessCRMLeadStage(agentID uint, sender string, latestChatID uint) {
	db := database.DB
	var contact models.Contact
	if db.Where("agent_id = ? AND number = ?", agentID, sender).First(&contact).Error != nil {
		return
	}
	if contact.LeadStageLocked || contact.LeadStage == leadStageCustomer || latestChatID <= contact.LeadStageAnalyzedChatID {
		return
	}
	var history []models.ChatHistory
	// Imported history can receive a higher ID than live messages. Time is the
	// chronological cursor; ID only breaks ties between messages at the same time.
	if err := db.Select("id", "message", "reply", "created_at").
		Where("agent_id = ? AND sender = ?", agentID, sender).
		Order("created_at DESC, id DESC").Limit(16).Find(&history).Error; err != nil {
		log.Printf("CRM AI gagal memuat percakapan agent %d kontak %d: %v", agentID, contact.ID, err)
		return
	}
	for i, j := 0, len(history)-1; i < j; i, j = i+1, j-1 {
		history[i], history[j] = history[j], history[i]
	}
	var memory models.ConversationMemory
	if err := db.Where("agent_id = ? AND sender = ?", agentID, sender).First(&memory).Error; err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		log.Printf("CRM AI gagal memuat ringkasan agent %d kontak %d: %v", agentID, contact.ID, err)
		return
	}
	summary := ""
	if services.MemoryIsCurrent(memory) {
		summary = memory.Summary
	}
	assessment, err := services.ClassifyCRMLead(history, summary)
	if err != nil {
		log.Printf("CRM AI gagal menilai agent %d kontak %d: %v", agentID, contact.ID, err)
		return
	}
	// Lock only for the final read/check/write, never while waiting on the AI.
	// Checkout/form activity can change an unlocked contact, so checking only
	// LeadStageLocked is insufficient. Changed snapshots must not advance the
	// cursor either; a later attempt can assess the contact's new state.
	err = db.Transaction(func(tx *gorm.DB) error {
		var current models.Contact
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
			Where("id = ? AND agent_id = ?", contact.ID, agentID).First(&current).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil // Contact was deleted while AI was running.
			}
			return err
		}
		sameStageTime := current.LeadStageUpdatedAt == nil && contact.LeadStageUpdatedAt == nil
		if current.LeadStageUpdatedAt != nil && contact.LeadStageUpdatedAt != nil {
			sameStageTime = current.LeadStageUpdatedAt.Equal(*contact.LeadStageUpdatedAt)
		}
		if current.LeadStageLocked || current.LeadStage != contact.LeadStage ||
			current.LeadStageSource != contact.LeadStageSource || !sameStageTime ||
			current.LeadStageAnalyzedChatID != contact.LeadStageAnalyzedChatID {
			return nil
		}
		updates := map[string]any{"lead_stage_analyzed_chat_id": latestChatID}
		if canApplyAILeadStage(current, assessment) {
			updates["lead_stage"] = assessment.Stage
			updates["lead_stage_source"] = "ai"
			updates["lead_stage_reason"] = assessment.Reason
			updates["lead_stage_confidence"] = assessment.Confidence
			updates["lead_stage_updated_at"] = time.Now()
		}
		return tx.Model(&current).Updates(updates).Error
	})
	if err != nil {
		log.Printf("CRM AI gagal menyimpan status agent %d kontak %d: %v", agentID, contact.ID, err)
	}
}

func canApplyAILeadStage(contact models.Contact, assessment services.CRMLeadAssessment) bool {
	if contact.LeadStageLocked || contact.LeadStage == leadStageCustomer || assessment.Stage == leadStageCustomer || assessment.Stage == leadStageNew {
		return false
	}
	threshold := 0.72
	if assessment.Stage == leadStageHot {
		threshold = 0.82
	} else if assessment.Stage == leadStageUnqualified {
		threshold = 0.9
	}
	if assessment.Confidence < threshold {
		return false
	}
	// Sinyal aktivitas eksplisit (form/checkout) tidak boleh diturunkan AI.
	if contact.LeadStageSource == "activity" && crmStageRank(assessment.Stage) < crmStageRank(contact.LeadStage) {
		return false
	}
	// Hindari status berayun. AI boleh menaikkan minat; penurunan dilakukan manual.
	if contact.LeadStageSource == "ai" && assessment.Stage != leadStageUnqualified && crmStageRank(assessment.Stage) < crmStageRank(contact.LeadStage) {
		return false
	}
	// Jika nilainya sama, AI tetap boleh menyimpan alasan pada status lama/system
	// atau status manual yang sudah dibuka kembali. Sumber aktivitas dipertahankan.
	return assessment.Stage != contact.LeadStage || contact.LeadStageSource != "activity"
}

func crmStageRank(stage string) int {
	switch stage {
	case leadStageCold:
		return 1
	case leadStageWarm:
		return 2
	case leadStageHot:
		return 3
	case leadStageCustomer:
		return 4
	default:
		return 0
	}
}
