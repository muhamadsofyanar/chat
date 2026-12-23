// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"sort"
	"strings"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

// Called under the turn lock. A second lookup replaces the earlier value.
func (s *agentTurnState) recordBusinessFact(key, value string) {
	if s.businessBlocks == nil {
		s.businessBlocks = map[string]string{}
		s.operationalEvidence = s.businessEvidence
	}
	s.businessBlocks[key] = value
	keys := make([]string, 0, len(s.businessBlocks))
	for key := range s.businessBlocks {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	var out strings.Builder
	out.WriteString(s.operationalEvidence)
	for _, key := range keys {
		out.WriteByte('\n')
		out.WriteString(s.businessBlocks[key])
	}
	s.businessEvidence = out.String()
}

func (s *agentTurnState) freshBusinessFacts(ctx context.Context, agentID uint) string {
	if issue := customerMediaIssue(ctx, agentID, s.customerMediaFacts); issue != "" {
		return issue
	}
	sources, issue := s.freshAnswerSources(ctx, agentID, s.calculationSourceIDs)
	if issue != "" {
		return issue
	}
	for _, source := range sources {
		if source.CharCount > 12000 {
			return "source_too_long"
		}
		if source.CharCount > len([]rune(source.Answer)) {
			return "source_incomplete"
		}
	}
	if len(s.productFacts) > 0 || (s.approved != nil && len(s.approved.comparisonProducts) > 0) {
		digests := map[uint]string{}
		for id, p := range s.productFacts {
			digests[id] = productDeliveryDigest(p)
		}
		if s.approved != nil {
			for _, p := range s.approved.comparisonProducts {
				digests[p.ID] = productDeliveryDigest(p)
			}
		}
		ids := make([]uint, 0, len(digests))
		for id := range digests {
			ids = append(ids, id)
		}
		var rows []models.Product
		if err := database.DB.WithContext(ctx).Select(agentProductColumns).Where("agent_id = ? AND id IN ?", agentID, ids).Find(&rows).Error; err != nil || len(rows) != len(ids) {
			return "operational_changed"
		}
		for _, row := range rows {
			if productDeliveryDigest(row) != digests[row.ID] {
				return "operational_changed"
			}
		}
	}
	for id, snapshot := range s.orderFacts {
		var current models.ProductOrder
		if err := database.DB.WithContext(ctx).Select("id", "order_code", "status", "updated_at").Where("id = ? AND agent_id = ? AND sender = ?", id, agentID, snapshot.Sender).First(&current).Error; err != nil {
			return "operational_changed"
		}
		if !current.UpdatedAt.Equal(snapshot.UpdatedAt) || current.Status != snapshot.Status || current.OrderCode != snapshot.OrderCode {
			return "operational_changed"
		}
	}
	return ""
}
