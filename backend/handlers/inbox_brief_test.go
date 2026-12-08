package handlers

import (
	"strings"
	"testing"
	"time"

	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func TestConversationBriefFollowsWorkAndMessageChanges(t *testing.T) {
	db := workflowTestDB(t)
	const sender = "6281234567890"
	now := time.Now().Truncate(time.Second)
	row := models.ChatHistory{AgentID: 1, Sender: sender, Message: "Nggak bisa login ke akun saya", CreatedAt: now}
	if err := db.Create(&row).Error; err != nil {
		t.Fatal(err)
	}
	// History imported later must not become the latest customer interaction.
	if err := db.Create(&models.ChatHistory{AgentID: 1, Sender: sender, Reply: "Promo lama: kursus Rp199.000", FromHuman: true, CreatedAt: now.Add(-24 * time.Hour)}).Error; err != nil {
		t.Fatal(err)
	}
	get := func() services.ConversationBrief {
		t.Helper()
		b, err := loadOrBuildBrief(1, sender, false)
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	first := get()
	if first.LastChatID != row.ID || first.WaitingFor != "cs" || first.Stage != "issue" {
		t.Fatalf("history import changed current conversation: %+v", first)
	}
	// A reply can update an existing row without creating a new ID.
	if err := db.Model(&row).Update("reply", "Akses akun sudah diperbaiki.").Error; err != nil {
		t.Fatal(err)
	}
	answered := get()
	if answered.WaitingFor != "none" || len(answered.OpenItems) != 0 {
		t.Fatalf("same-row reply did not invalidate brief: %+v", answered)
	}
	if err := db.Create(&models.ConversationWork{AgentID: 1, Sender: sender, Status: "resolved", Version: 2, ResolvedAt: &now}).Error; err != nil {
		t.Fatal(err)
	}
	resolved := get()
	if resolved.Stage != "done" || resolved.CurrentState != "Percakapan selesai" || resolved.NeedsHuman || len(resolved.OpenItems) != 0 {
		t.Fatalf("manual resolution was ignored: %+v", resolved)
	}
	if !strings.Contains(resolved.Summary, "ditandai selesai") {
		t.Fatalf("resolution missing from summary: %q", resolved.Summary)
	}
	if err := db.Model(&models.ConversationWork{}).Where("agent_id = ? AND sender = ?", 1, sender).Updates(map[string]any{"status": "open", "version": 3, "resolved_at": nil}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&models.ChatHistory{AgentID: 1, Sender: sender, Message: "Masih gagal masuk, tolong bantu", CreatedAt: now.Add(time.Minute)}).Error; err != nil {
		t.Fatal(err)
	}
	if reopened := get(); reopened.WaitingFor != "cs" || reopened.Stage == "done" {
		t.Fatalf("reopened chat stayed resolved: %+v", reopened)
	}
}

func TestConversationBriefExcludesRevokedAndFailedReplies(t *testing.T) {
	db := workflowTestDB(t)
	const sender = "6281234567890"
	now := time.Now()
	rows := []models.ChatHistory{
		{AgentID: 1, Sender: sender, Message: "Tolong bantu akun saya", CreatedAt: now},
		{AgentID: 1, Sender: sender, Reply: "Sudah selesai", DeliveryStatus: "failed_send", CreatedAt: now.Add(time.Second)},
		{AgentID: 1, Sender: sender, Message: "Sudah normal terima kasih", Revoked: true, CreatedAt: now.Add(2 * time.Second)},
		{AgentID: 2, Sender: sender, Message: "PRIVATE_OTHER_NUMBER", CreatedAt: now.Add(3 * time.Second)},
	}
	if err := db.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	b, err := loadOrBuildBrief(1, sender, false)
	if err != nil {
		t.Fatal(err)
	}
	if b.WaitingFor != "cs" || b.Stage == "done" || strings.Contains(b.Summary, "PRIVATE_OTHER_NUMBER") {
		t.Fatalf("brief used a failed, deleted, or foreign message: %+v", b)
	}
}
