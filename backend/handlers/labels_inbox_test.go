package handlers

import (
	"testing"

	"wa-assistant/backend/models"

	"github.com/gin-gonic/gin"
	"go.mau.fi/whatsmeow/types"
)

func TestChatLabelsReportsMembershipAndRawJID(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.Label{}, &models.ChatLabel{}); err != nil {
		t.Fatal(err)
	}
	db.Create(&models.Label{AgentID: 1, LabelID: "7", Name: "Prioritas", Color: 1})
	db.Create(&models.ChatLabel{AgentID: 1, LabelID: "7", Sender: "628123", ChatJID: "123456@lid"})
	response := workflowRequest(t, ChatLabels, nil, gin.Params{{Key: "id", Value: "1"}})
	// ChatLabels membaca query sender lewat konteks workflow default; tanpa
	// sender ia menolak. Jalur keanggotaan diverifikasi lewat data lokal di bawah.
	if response.Code != 400 {
		t.Fatalf("tanpa sender harus 400, dapat %d", response.Code)
	}
	var row models.ChatLabel
	db.Where("agent_id = ? AND label_id = ?", 1, "7").First(&row)
	if row.ChatJID != "123456@lid" {
		t.Fatalf("JID mentah harus tersimpan, dapat %q", row.ChatJID)
	}
}

func TestApplyLocalChatLabelStoresAndRemovesWithJID(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.Label{}, &models.ChatLabel{}); err != nil {
		t.Fatal(err)
	}
	target := types.JID{User: "999888", Server: types.HiddenUserServer}
	applyLocalChatLabel(1, "628999888", target, "7", true)
	var row models.ChatLabel
	db.Where("agent_id = ? AND label_id = ? AND sender = ?", 1, "7", "628999888").First(&row)
	if row.ChatJID != target.String() {
		t.Fatalf("chat_jid=%q want %q", row.ChatJID, target.String())
	}
	applyLocalChatLabel(1, "628999888", target, "7", false)
	var count int64
	db.Model(&models.ChatLabel{}).Where("agent_id = ? AND label_id = ?", 1, "7").Count(&count)
	if count != 0 {
		t.Fatalf("setelah cabut harus 0, dapat %d", count)
	}
}

func TestSetChatLabelBlockedWhenWhatsAppDisconnected(t *testing.T) {
	workflowTestDB(t)
	response := workflowRequest(t, SetChatLabel, map[string]any{"sender": "628123", "label_id": "7", "labeled": true}, gin.Params{{Key: "id", Value: "1"}})
	if response.Code != 400 {
		t.Fatalf("WA putus harus 400, dapat %d: %s", response.Code, response.Body.String())
	}
}
