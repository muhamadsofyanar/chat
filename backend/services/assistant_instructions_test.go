package services

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/cloudwego/eino/components/tool"
	"wa-assistant/backend/models"
)

func TestAssistantProfileUsesCurrentNameAfterRename(t *testing.T) {
	db := agenticTestDB(t)
	if err := db.AutoMigrate(&models.Agent{}, &models.AppSetting{}); err != nil {
		t.Fatal(err)
	}
	agent := models.Agent{ID: 1, Name: "Nia", SystemPrompt: "Nama CS kamu Nia. Harga contoh Rp123.000."}
	if err := db.Create(&agent).Error; err != nil {
		t.Fatal(err)
	}
	before, err := AIReadinessFingerprint(context.Background(), agent)
	if err != nil {
		t.Fatal(err)
	}
	agent.Name = "Maya"
	if err := db.Model(&agent).Update("name", agent.Name).Error; err != nil {
		t.Fatal(err)
	}
	after, err := AIReadinessFingerprint(context.Background(), agent)
	if err != nil {
		t.Fatal(err)
	}
	if before == after {
		t.Fatal("renaming reused simulation proof for the old identity")
	}

	state := &agentTurnState{}
	tools, err := makeAgentTools(1, ChatOptions{DryRun: true}, state)
	if err != nil {
		t.Fatal(err)
	}
	for _, base := range tools {
		info, _ := base.Info(context.Background())
		if info.Name != "get_assistant_profile" {
			continue
		}
		out, err := base.(tool.InvokableTool).InvokableRun(context.Background(), `{}`)
		if err != nil {
			t.Fatal(err)
		}
		var result struct {
			Data map[string]string `json:"data"`
		}
		if err := json.Unmarshal([]byte(out), &result); err != nil {
			t.Fatal(err)
		}
		if result.Data["assistant_name"] != "Maya" || state.identityProfile["assistant_name"] != "Maya" {
			t.Fatalf("stale identity: %s", out)
		}
		if state.businessEvidence != "" {
			t.Fatal("persona price became business evidence")
		}
		return
	}
	t.Fatal("identity tool missing")
}
