// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"fmt"
	"time"

	"gorm.io/gorm"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// Never reuse a reviewed AI answer across chat, account, persona or business
// data changes. Compare small database summaries, not embeddings or raw PII.
func followUpRevision(ctx context.Context, a models.Agent, number, chatToken string) (string, error) {
	db := database.DB.WithContext(ctx)
	now := time.Now()
	keys := []string{
		chatToken, agentAccount(a), fmt.Sprint(a.AIAccountRevision), a.Name, a.SystemPrompt, a.Tone, a.ResponseLength, fmt.Sprint(a.AgenticEnabled),
		a.HandoffTriggers, a.HandoffMessage, fmt.Sprint(a.HandoffAnswerFirst), fmt.Sprint(a.HandoffPauseMinutes),
		fmt.Sprint(a.OriginCityID), a.OriginCityName, fmt.Sprint(a.DefaultWeightGram), a.EnabledCouriers,
	}
	for _, q := range []*gorm.DB{
		db.Model(&models.Product{}).Where("agent_id = ?", a.ID),
		db.Model(&models.Knowledge{}).Where("agent_id = ? AND active = ? AND review_status = ?", a.ID, true, "published").
			Where("(effective_from IS NULL OR effective_from <= ?) AND (effective_until IS NULL OR effective_until > ?)", now, now),
		db.Model(&models.ProductOrder{}).Where("tenant_id = ? AND agent_id = ? AND sender = ? AND status = ?", a.TenantID, a.ID, number, "confirmed"),
	} {
		var stamp struct {
			Total    int64
			Latest   uint
			Modified string
		}
		if err := q.Select("COUNT(*) AS total, COALESCE(MAX(id),0) AS latest, COALESCE(MAX(updated_at),'') AS modified").Scan(&stamp).Error; err != nil {
			return "", err
		}
		keys = append(keys, fmt.Sprint(stamp.Total), fmt.Sprint(stamp.Latest), stamp.Modified)
	}
	return services.FollowUpKey(keys...), nil
}
