package handlers

import (
	"strings"
	"testing"
	"time"
	"wa-assistant/backend/models"
)

func TestHumanFacingHoldReplyExplainsTransferHonestly(t *testing.T) {
	for _, required := range []string{"teruskan", "tim"} {
		if !strings.Contains(humanFacingHoldReply, required) {
			t.Fatalf("handoff tidak menjelaskan transisi: %q", humanFacingHoldReply)
		}
	}
	if len([]rune(humanFacingHoldReply)) > 100 {
		t.Fatal("pemberitahuan handoff terlalu panjang")
	}
	for _, bad := range []string{"5 menit", "segera", "Sebentar", "hubungi nomor", "saya manusia"} {
		if strings.Contains(humanFacingHoldReply, bad) {
			t.Fatalf("janji/identitas tidak berdasar: %q", bad)
		}
	}
}

func TestHandoffPauseExpiresOnlyUnclaimedWaiting(t *testing.T) {
	db := workflowTestDB(t)
	db.Model(&models.Agent{}).Where("id = ?", 1).Update("handoff_pause_minutes", 30)
	old := time.Now().Add(-2 * time.Hour)
	if err := db.Create(&models.Handoff{AgentID: 1, Sender: "628111", Status: "waiting", CreatedAt: old}).Error; err != nil {
		t.Fatal(err)
	}
	if resolveHandoffState(1, "628111").active {
		t.Fatal("antrean menunggu lama harus kedaluwarsa sesuai jeda dinamis")
	}
	var count int64
	db.Model(&models.Handoff{}).Where("agent_id = ? AND sender = ?", 1, "628111").Count(&count)
	if count != 0 {
		t.Fatal("antrean kedaluwarsa harus terhapus")
	}
	claimed := time.Now()
	if err := db.Create(&models.Handoff{AgentID: 1, Sender: "628222", Status: "handling", ClaimedAt: &claimed, CreatedAt: old}).Error; err != nil {
		t.Fatal(err)
	}
	if !resolveHandoffState(1, "628222").active {
		t.Fatal("antrean yang sudah diambil CS tidak boleh kedaluwarsa")
	}
}

func TestManualReplyOnlyPausesActivePersonalAI(t *testing.T) {
	if !shouldPauseAIForManualReply(true, "6281220990678") {
		t.Fatal("balasan personal harus menjeda AI yang aktif")
	}
	if shouldPauseAIForManualReply(false, "6281220990678") {
		t.Fatal("AI nonaktif tidak boleh mendapat jeda palsu")
	}
	if shouldPauseAIForManualReply(true, "120363425256238999@g.us") {
		t.Fatal("thread grup tidak menjalankan auto-reply AI dan tidak perlu dijeda")
	}
}
