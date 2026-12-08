// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"sort"
	"strings"
	"time"

	"wa-assistant/backend/models"
)

type BriefFactEvidence struct {
	Text      string `json:"text"`
	Role      string `json:"role"`
	MessageID uint   `json:"message_id"`
	CreatedAt string `json:"created_at,omitempty"`
}

func prepareBriefMessages(rows []models.ChatHistory) []models.ChatHistory {
	result := make([]models.ChatHistory, 0, len(rows))
	for _, row := range rows {
		if row.Revoked || row.MediaType == "call" || row.MediaType == "system" {
			continue
		}
		row = DeliveredChatContext(row)
		if strings.TrimSpace(row.Message) == "" && strings.TrimSpace(row.Reply) == "" {
			continue
		}
		result = append(result, row)
	}
	sort.SliceStable(result, func(i, j int) bool {
		if !result[i].CreatedAt.Equal(result[j].CreatedAt) {
			return result[i].CreatedAt.Before(result[j].CreatedAt)
		}
		return result[i].ID < result[j].ID
	})
	return result
}

// Show short source excerpts with their speaker and date. Standalone prices
// pulled from an old promotion are not customer requirements or catalog facts.
func setBriefFactEvidence(brief *ConversationBrief, msgs []models.ChatHistory) {
	brief.KeyFacts = nil
	brief.FactEvidence = nil
	turns := briefTurnsFromMessages(msgs)
	start := len(turns) - 16
	if start < 0 {
		start = 0
	}
	seen := map[string]bool{}
	for i := len(turns) - 1; i >= start && len(brief.FactEvidence) < 6; i-- {
		turn := turns[i]
		added := 0
		for _, raw := range strings.Split(turn.Text, "\n") {
			line := strings.Join(strings.Fields(raw), " ")
			if line == "" || len([]rune(line)) > 220 || seen[strings.ToLower(line)] {
				continue
			}
			if !briefPriceRe.MatchString(line) && !briefPhoneRe.MatchString(line) && !briefEmailRe.MatchString(line) &&
				!briefAddrRe.MatchString(line) && !briefSizeRe.MatchString(line) && !briefOrderRe.MatchString(line) &&
				!briefQtyRe.MatchString(line) && !briefDateRe.MatchString(line) && !briefTimeRe.MatchString(line) {
				continue
			}
			fact := BriefFactEvidence{Text: line, Role: turn.Role, MessageID: turn.MessageID}
			if !turn.CreatedAt.IsZero() {
				fact.CreatedAt = turn.CreatedAt.Format(time.RFC3339)
			}
			brief.FactEvidence = append(brief.FactEvidence, fact)
			brief.KeyFacts = append(brief.KeyFacts, line)
			seen[strings.ToLower(line)] = true
			added++
			if added >= 2 || len(brief.FactEvidence) >= 6 {
				break
			}
		}
	}
}

// Operator actions are authoritative. Message heuristics must not resurrect
// pending work after an operator has explicitly closed the conversation.
func ApplyConversationWorkToBrief(brief *ConversationBrief, work models.ConversationWork) {
	brief.WorkStatus = work.Status
	if work.Status == "resolved" {
		brief.Stage = "done"
		brief.CurrentState = "Percakapan selesai"
		brief.WaitingFor = "none"
		brief.NeedsHuman = false
		brief.OpenItems = []string{}
		brief.Summary = "Penanganan telah ditandai selesai oleh CS. Riwayat percakapan tetap tersedia."
		brief.RiskFlags = nil
		return
	}
	if work.Status == "open" && work.AssignedUserID != 0 && brief.NeedsHuman && brief.CurrentState == "Perlu tindak lanjut CS" {
		brief.CurrentState = "Sedang ditangani CS"
		brief.OpenItems = []string{"Lanjutkan penanganan percakapan yang sudah diambil."}
	}
}
