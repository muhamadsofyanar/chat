package services

import "wa-assistant/backend/models"

// Keep recent complete turns within a conservative byte budget. Always retain
// the newest turn intact, including attachment references and transaction text.
// This is not an exact tokenizer or a bound on the entire model request.
func codingPortalPromptHistory(history []models.ChatHistory) []models.ChatHistory {
	const budget = 3500
	used := 0
	start := len(history)
	for i := len(history) - 1; i >= 0; i-- {
		cost := len(ContextMessageText(history[i])) + len(ContextReplyText(history[i])) + 32
		if start < len(history) && used+cost > budget {
			break
		}
		used += cost
		start = i
	}
	return history[start:]
}
