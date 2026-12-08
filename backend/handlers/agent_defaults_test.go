package handlers

import (
	"github.com/gin-gonic/gin"
	"testing"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func TestNewAgentDefaultsToAgenticWithoutEnablingAutomaticReplies(t *testing.T) {
	db := workflowTestDB(t)
	response := workflowRequest(t, CreateAgent, map[string]string{"name": "CS Baru"}, nil)
	if response.Code != 201 {
		t.Fatal(response.Code, response.Body.String())
	}
	var agent models.Agent
	if err := db.Where("name = ?", "CS Baru").First(&agent).Error; err != nil {
		t.Fatal(err)
	}
	if !agent.AgenticEnabled || agent.AIEnabled || agent.ResponseLength != "balanced" || agent.SystemPrompt != services.DefaultAssistantInstructions {
		t.Fatalf("agentic=%t auto=%t length=%s", agent.AgenticEnabled, agent.AIEnabled, agent.ResponseLength)
	}
}

func TestLegacyClientCannotDisableAgenticOrEnableRepliesByChangingItsFlag(t *testing.T) {
	db := workflowTestDB(t)
	db.Model(&models.Agent{}).Where("id = ?", 1).Updates(map[string]any{"agentic_enabled": false, "ai_enabled": false})
	response := workflowRequest(t, UpdateAgent, map[string]any{"agentic_enabled": false}, gin.Params{{Key: "id", Value: "1"}})
	if response.Code != 200 {
		t.Fatal(response.Code, response.Body.String())
	}
	var agent models.Agent
	db.First(&agent, 1)
	if !agent.AgenticEnabled || agent.AIEnabled {
		t.Fatalf("incorrect mode flags: agentic=%t replies=%t", agent.AgenticEnabled, agent.AIEnabled)
	}
}

func TestUpdateAgentPersistsOnboardingProgress(t *testing.T) {
	db := workflowTestDB(t)
	response := workflowRequest(t, UpdateAgent, map[string]any{"onboarding_step": 3}, gin.Params{{Key: "id", Value: "1"}})
	if response.Code != 200 {
		t.Fatal(response.Code, response.Body.String())
	}
	var agent models.Agent
	db.First(&agent, 1)
	if agent.OnboardingStep != 3 || agent.OnboardingCompleted {
		t.Fatalf("step=%d completed=%t", agent.OnboardingStep, agent.OnboardingCompleted)
	}
	response = workflowRequest(t, UpdateAgent, map[string]any{"onboarding_step": 5, "onboarding_completed": true}, gin.Params{{Key: "id", Value: "1"}})
	if response.Code != 200 {
		t.Fatal(response.Code, response.Body.String())
	}
	db.First(&agent, 1)
	if agent.OnboardingStep != 5 || !agent.OnboardingCompleted {
		t.Fatalf("step=%d completed=%t", agent.OnboardingStep, agent.OnboardingCompleted)
	}
}

func TestUpdateAgentRejectsInvalidOnboardingStep(t *testing.T) {
	workflowTestDB(t)
	response := workflowRequest(t, UpdateAgent, map[string]any{"onboarding_step": 9}, gin.Params{{Key: "id", Value: "1"}})
	if response.Code != 400 {
		t.Fatal(response.Code, response.Body.String())
	}
}

func TestUpdateAgentPersistsDynamicHandoffSettings(t *testing.T) {
	db := workflowTestDB(t)
	response := workflowRequest(t, UpdateAgent, map[string]any{
		"handoff_triggers": "garansi di atas 1 tahun", "handoff_message": "Halo {nama}, saya teruskan ke tim ya.",
		"handoff_answer_first": true, "handoff_pause_minutes": 120,
	}, gin.Params{{Key: "id", Value: "1"}})
	if response.Code != 200 {
		t.Fatal(response.Code, response.Body.String())
	}
	var agent models.Agent
	db.First(&agent, 1)
	if agent.HandoffTriggers != "garansi di atas 1 tahun" || agent.HandoffMessage == "" || !agent.HandoffAnswerFirst || agent.HandoffPauseMinutes != 120 {
		t.Fatalf("triggers=%q message=%q answerFirst=%t pause=%d", agent.HandoffTriggers, agent.HandoffMessage, agent.HandoffAnswerFirst, agent.HandoffPauseMinutes)
	}
	response = workflowRequest(t, UpdateAgent, map[string]any{"handoff_pause_minutes": 99999}, gin.Params{{Key: "id", Value: "1"}})
	if response.Code != 400 {
		t.Fatal(response.Code, response.Body.String())
	}
}

func TestCreateAgentKeepsExplicitCustomInstructions(t *testing.T) {
	db := workflowTestDB(t)
	const custom = "Sapa pelanggan dengan Bapak atau Ibu."
	w := workflowRequest(t, CreateAgent, map[string]string{"name": "Maya", "system_prompt": custom}, nil)
	if w.Code != 201 {
		t.Fatal(w.Code, w.Body.String())
	}
	var agent models.Agent
	if err := db.Where("name = ?", "Maya").First(&agent).Error; err != nil {
		t.Fatal(err)
	}
	if agent.SystemPrompt != custom {
		t.Fatal("explicit custom instructions overwritten")
	}
}
