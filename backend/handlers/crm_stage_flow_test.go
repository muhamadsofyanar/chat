package handlers

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"gorm.io/gorm"
	"wa-assistant/backend/models"
)

type crmStageTransport func(*http.Request) (*http.Response, error)

func (f crmStageTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

// Use the real classifier and its HTTP client with a local transport. No AI
// provider, WhatsApp session, production database or listening socket is used.
func crmStageSetup(t *testing.T, beforeResponse func(*gorm.DB), captured *string) (*gorm.DB, models.Contact, models.ChatHistory, *int) {
	t.Helper()
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.AppSetting{}); err != nil {
		t.Fatal(err)
	}
	for k, v := range map[string]string{"ai_provider": "openrouter", "api_key": "fixture-local-only", "api_model": "fixture/crm-audit"} {
		if err := db.Create(&models.AppSetting{Key: k, Value: v}).Error; err != nil {
			t.Fatal(err)
		}
	}
	contact := models.Contact{AgentID: 1, Number: "628111111111", LeadStage: "new", LeadStageSource: "system"}
	if err := db.Create(&contact).Error; err != nil {
		t.Fatal(err)
	}
	chat := models.ChatHistory{AgentID: 1, Sender: contact.Number, Message: "CURRENT_INTENT: ingin membeli sekarang", CreatedAt: time.Now()}
	if err := db.Create(&chat).Error; err != nil {
		t.Fatal(err)
	}
	calls := new(int)
	previous := http.DefaultTransport
	http.DefaultTransport = crmStageTransport(func(r *http.Request) (*http.Response, error) {
		(*calls)++
		if !strings.HasSuffix(r.URL.Path, "/chat/completions") {
			t.Fatalf("unexpected request path: %s", r.URL.Path)
		}
		raw, err := io.ReadAll(r.Body)
		if err != nil {
			t.Fatal(err)
		}
		var request struct {
			Messages []struct{ Content string } `json:"messages"`
		}
		if err := json.Unmarshal(raw, &request); err != nil {
			t.Fatal(err)
		}
		if captured != nil {
			for _, message := range request.Messages {
				*captured += message.Content + "\n"
			}
		}
		if beforeResponse != nil {
			beforeResponse(db)
		}
		body := `{"id":"fixture","object":"chat.completion","choices":[{"index":0,"message":{"role":"assistant","content":"{\"stage\":\"warm\",\"confidence\":0.9,\"reason\":\"Minat produk dari percakapan\"}"},"finish_reason":"stop"}]}`
		return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": []string{"application/json"}}, Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
	})
	t.Cleanup(func() { http.DefaultTransport = previous })
	return db, contact, chat, calls
}

func TestCRMStageAutomaticResultIsPersisted(t *testing.T) {
	db, contact, chat, calls := crmStageSetup(t, nil, nil)
	maybeAssessCRMLeadStage(1, contact.Number, chat.ID)
	db.First(&contact, contact.ID)
	if *calls != 1 || contact.LeadStage != "warm" || contact.LeadStageSource != "ai" || contact.LeadStageConfidence != .9 || contact.LeadStageUpdatedAt == nil || contact.LeadStageAnalyzedChatID != chat.ID {
		t.Fatal("AI result was not persisted completely")
	}
	maybeAssessCRMLeadStage(1, contact.Number, chat.ID)
	if *calls != 1 {
		t.Fatal("already analyzed chat triggered a duplicate classification")
	}
	// A normal second assessment must pass the timestamp comparison too.
	chat.ID = 0
	chat.CreatedAt = chat.CreatedAt.Add(time.Second)
	if err := db.Create(&chat).Error; err != nil {
		t.Fatal(err)
	}
	maybeAssessCRMLeadStage(1, contact.Number, chat.ID)
	db.First(&contact, contact.ID)
	if *calls != 2 || contact.LeadStageAnalyzedChatID != chat.ID || contact.LeadStageSource != "ai" {
		t.Fatalf("an unchanged status snapshot blocked a legitimate new assessment: calls=%d cursor=%d latest=%d stage_time=%v", *calls, contact.LeadStageAnalyzedChatID, chat.ID, contact.LeadStageUpdatedAt)
	}
}

func TestCRMStageManualLockWinsDuringClassification(t *testing.T) {
	db, contact, chat, _ := crmStageSetup(t, func(db *gorm.DB) {
		if err := db.Model(&models.Contact{}).Where("agent_id=1").Updates(map[string]any{"lead_stage": "hot", "lead_stage_source": "manual", "lead_stage_locked": true}).Error; err != nil {
			t.Fatal(err)
		}
	}, nil)
	maybeAssessCRMLeadStage(1, contact.Number, chat.ID)
	db.First(&contact, contact.ID)
	if contact.LeadStage != "hot" || !contact.LeadStageLocked || contact.LeadStageSource != "manual" {
		t.Fatal("in-flight AI overrode the operator lock")
	}
}

func TestCRMStageRecentHistorySurvivesLateHistoryImport(t *testing.T) {
	var input string
	db, contact, chat, _ := crmStageSetup(t, nil, &input)
	for i := 0; i < 16; i++ {
		if err := db.Create(&models.ChatHistory{AgentID: 1, Sender: contact.Number, Message: "OLD_HISTORY: belum perlu", CreatedAt: time.Now().Add(-30 * 24 * time.Hour)}).Error; err != nil {
			t.Fatal(err)
		}
	}
	maybeAssessCRMLeadStage(1, contact.Number, chat.ID)
	if !strings.Contains(input, "CURRENT_INTENT") {
		t.Fatal("late history import displaced the newest customer intent")
	}
	if strings.LastIndex(input, "CURRENT_INTENT") < strings.LastIndex(input, "OLD_HISTORY") {
		t.Fatal("classifier transcript is not ordered from oldest to newest")
	}
}

func TestCRMStageInvalidatedMemoryIsExcluded(t *testing.T) {
	var input string
	db, contact, chat, _ := crmStageSetup(t, nil, &input)
	if err := db.Create(&models.ConversationMemory{AgentID: 1, Sender: contact.Number, Summary: "STALE_MEMORY_SHOULD_NOT_BE_USED", SummaryComplete: false, HistoryRevision: 2, SummaryRevision: 1}).Error; err != nil {
		t.Fatal(err)
	}
	maybeAssessCRMLeadStage(1, contact.Number, chat.ID)
	if strings.Contains(input, "STALE_MEMORY_SHOULD_NOT_BE_USED") {
		t.Fatal("invalidated memory was sent to the classifier")
	}
}

func TestCRMStageNewActivityWinsOverInFlightAI(t *testing.T) {
	db, contact, chat, _ := crmStageSetup(t, func(db *gorm.DB) { markProductLead(1, "628111111111", "hot") }, nil)
	maybeAssessCRMLeadStage(1, contact.Number, chat.ID)
	db.First(&contact, contact.ID)
	if contact.LeadStage != "hot" || contact.LeadStageSource != "activity" {
		t.Fatalf("in-flight AI replaced newer checkout activity with %s/%s", contact.LeadStage, contact.LeadStageSource)
	}
	if contact.LeadStageAnalyzedChatID != 0 {
		t.Fatal("stale assessment advanced the analysis cursor")
	}
}

func TestCRMStageExcludesMismatchedMemoryRevision(t *testing.T) {
	var input string
	db, contact, chat, _ := crmStageSetup(t, nil, &input)
	if err := db.Create(&models.ConversationMemory{AgentID: 1, Sender: contact.Number, Summary: "MISMATCHED_MEMORY", SummaryComplete: true, HistoryRevision: 3, SummaryRevision: 2}).Error; err != nil {
		t.Fatal(err)
	}
	maybeAssessCRMLeadStage(1, contact.Number, chat.ID)
	if strings.Contains(input, "MISMATCHED_MEMORY") {
		t.Fatal("summary from a different history revision was sent to the classifier")
	}
}

func TestCRMStageUsesCompleteCurrentMemory(t *testing.T) {
	var input string
	db, contact, chat, _ := crmStageSetup(t, nil, &input)
	if err := db.Create(&models.ConversationMemory{AgentID: 1, Sender: contact.Number, Summary: "CURRENT_VALID_MEMORY", SummaryComplete: true, HistoryRevision: 3, SummaryRevision: 3}).Error; err != nil {
		t.Fatal(err)
	}
	maybeAssessCRMLeadStage(1, contact.Number, chat.ID)
	if !strings.Contains(input, "CURRENT_VALID_MEMORY") {
		t.Fatal("valid memory was omitted")
	}
}

func TestCRMStageExcludesIncompleteMemoryEvenAtSameRevision(t *testing.T) {
	var input string
	db, contact, chat, _ := crmStageSetup(t, nil, &input)
	if err := db.Create(&models.ConversationMemory{AgentID: 1, Sender: contact.Number, Summary: "INCOMPLETE_MEMORY", SummaryComplete: false, HistoryRevision: 3, SummaryRevision: 3}).Error; err != nil {
		t.Fatal(err)
	}
	maybeAssessCRMLeadStage(1, contact.Number, chat.ID)
	if strings.Contains(input, "INCOMPLETE_MEMORY") {
		t.Fatal("incomplete memory was sent to the classifier")
	}
}

func TestCRMStageMemoryReadErrorDoesNotConsumeAssessment(t *testing.T) {
	db, contact, chat, calls := crmStageSetup(t, nil, nil)
	db.Callback().Query().Before("gorm:query").Register("crm_memory_failure", func(tx *gorm.DB) {
		if tx.Statement.Table == "conversation_memories" {
			tx.AddError(errors.New("fixture memory unavailable"))
		}
	})
	maybeAssessCRMLeadStage(1, contact.Number, chat.ID)
	db.First(&contact, contact.ID)
	if *calls != 0 || contact.LeadStageAnalyzedChatID != 0 {
		t.Fatal("memory read failure was silently treated as valid context")
	}
}

func TestCRMStageSameActivityRefreshedDuringClassificationIsPreserved(t *testing.T) {
	db, contact, chat, _ := crmStageSetup(t, func(db *gorm.DB) {
		markProductLead(1, "628111111111", "warm")
	}, nil)
	previous := time.Now().Add(-time.Hour)
	if err := db.Model(&contact).Updates(map[string]any{"lead_stage": "warm", "lead_stage_source": "activity", "lead_stage_updated_at": previous}).Error; err != nil {
		t.Fatal(err)
	}
	maybeAssessCRMLeadStage(1, contact.Number, chat.ID)
	db.First(&contact, contact.ID)
	if contact.LeadStageAnalyzedChatID != 0 {
		t.Fatal("an assessment based on older activity advanced the cursor after the activity changed")
	}
}
