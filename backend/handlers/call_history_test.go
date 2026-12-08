package handlers

import (
	"context"
	"testing"
	"time"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func TestCallHistoryStoredOnceOutsideAIText(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}); err != nil {
		t.Fatal(err)
	}
	call := services.HistoricalMessage{Sender: "628111111111", WAMsgID: "call-fixture", MediaType: "call", Call: &models.CallLog{Kind: "video", Status: "missed", Incoming: true}, Timestamp: time.Date(2026, 9, 7, 9, 0, 0, 0, time.UTC)}
	for i := 0; i < 2; i++ {
		if _, _, err := OnWAHistorySync(1, []services.HistoricalMessage{call}); err != nil {
			t.Fatal(err)
		}
	}
	var rows []models.ChatHistory
	if err := db.Find(&rows).Error; err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 {
		t.Fatalf("Log panggilan harus tersimpan sekali, mendapat %d", len(rows))
	}
	row := rows[0]
	if row.Call == nil || row.Call.Status != "missed" || row.Message != "" || row.Reply != "" || row.LiveIncoming || row.MediaFetchStatus != "" {
		t.Fatalf("metadata tercampur chat/media: %+v", row)
	}
	history, err := services.LoadRecentChatContext(context.Background(), db, 1, call.Sender, nil)
	if err != nil || len(history) != 0 {
		t.Fatalf("call masuk konteks AI: %+v, %v", history, err)
	}
	var read models.InboxReadState
	if err := db.First(&read).Error; err != nil || read.LastMsgAt == nil || !read.LastMsgAt.Equal(call.Timestamp) {
		t.Fatalf("urutan daftar chat tidak diperbarui: %+v %v", read, err)
	}
}

func TestCallHistoryCannotBeRepliedToOrRevoked(t *testing.T) {
	row := models.ChatHistory{WAMsgID: "call-example", MediaType: "call", FromHuman: true}
	if inboxMessageSent(row) || services.IsOutgoingHistoryMessage(row) {
		t.Fatal("call ID tidak boleh dianggap ID pesan WhatsApp untuk balas/hapus")
	}
}

func TestHistorySyncParticipantUsesStoredColumn(t *testing.T) {
	db := workflowTestDB(t)
	db.AutoMigrate(&models.InboxReadState{})
	msg := services.HistoricalMessage{Sender: "120363000000000@g.us", Text: "Halo", WAMsgID: "group-message", ParticipantJID: "628111111111@s.whatsapp.net", Timestamp: time.Date(2026, 9, 7, 9, 0, 0, 0, time.UTC)}
	if _, _, err := OnWAHistorySync(1, []services.HistoricalMessage{msg}); err != nil {
		t.Fatal(err)
	}
	msg.ParticipantJID = "628222222222@s.whatsapp.net"
	if _, _, err := OnWAHistorySync(1, []services.HistoricalMessage{msg}); err != nil {
		t.Fatal(err)
	}
	var row models.ChatHistory
	if err := db.First(&row).Error; err != nil || row.ParticipantJID != msg.ParticipantJID {
		t.Fatalf("identitas peserta gagal disinkronkan: %+v, %v", row, err)
	}
}

func TestCallHistoryKeepsAuthoritativeResultAndScope(t *testing.T) {
	db := workflowTestDB(t)
	db.AutoMigrate(&models.InboxReadState{})
	at := time.Date(2026, 9, 7, 9, 0, 0, 0, time.UTC)
	duration := int64(125)
	call := services.HistoricalMessage{Sender: "628111111111", WAMsgID: "call-shared-id", Timestamp: at, Call: &models.CallLog{Source: "message", Kind: "video", Status: "connected", Incoming: false, DurationSeconds: &duration}}
	if _, _, err := OnWAHistorySync(1, []services.HistoricalMessage{call}); err != nil {
		t.Fatal(err)
	}
	late := call
	late.Call = &models.CallLog{Source: "signal", Status: "ended", Incoming: false}
	late.Timestamp = at.Add(time.Minute)
	if _, _, err := OnWAHistorySync(1, []services.HistoricalMessage{late}); err != nil {
		t.Fatal(err)
	}
	call.Call = &models.CallLog{Source: "record", Kind: "video", Status: "connected", Incoming: false}
	if _, _, err := OnWAHistorySync(1, []services.HistoricalMessage{call}); err != nil {
		t.Fatal(err)
	}
	var row models.ChatHistory
	db.Where("agent_id = ?", 1).First(&row)
	if row.Call == nil || row.Call.Status != "connected" || row.Call.Kind != "video" || row.Call.DurationSeconds == nil || *row.Call.DurationSeconds != 125 || !row.CreatedAt.Equal(at) {
		t.Fatalf("hasil panggilan mundur/kehilangan durasi: %+v", row.Call)
	}
	// The same opaque ID in another account must not alter this account.
	if _, _, err := OnWAHistorySync(2, []services.HistoricalMessage{call}); err != nil {
		t.Fatal(err)
	}
	var count int64
	db.Model(&models.ChatHistory{}).Count(&count)
	if count != 2 {
		t.Fatalf("ID panggilan lintas akun tergabung: %d", count)
	}
}

func TestCallRecordCorrectsTimestampAfterOnlyTerminationWasObserved(t *testing.T) {
	db := workflowTestDB(t)
	db.AutoMigrate(&models.InboxReadState{})
	end := time.Date(2026, 9, 7, 9, 2, 0, 0, time.UTC)
	msg := services.HistoricalMessage{Sender: "628111111111", WAMsgID: "call-ended", Timestamp: end, Call: &models.CallLog{Source: "signal", Status: "ended", Incoming: true}}
	OnWAHistorySync(1, []services.HistoricalMessage{msg})
	msg.Timestamp = end.Add(-time.Minute)
	msg.Call = &models.CallLog{Source: "record", Kind: "video", Status: "missed", Incoming: true}
	if _, _, err := OnWAHistorySync(1, []services.HistoricalMessage{msg}); err != nil {
		t.Fatal(err)
	}
	var row models.ChatHistory
	db.First(&row)
	if !row.CreatedAt.Equal(msg.Timestamp) {
		t.Fatal("waktu mulai panggilan resmi harus memperbaiki waktu fallback")
	}
}

func TestOutgoingCallDoesNotCountAsHumanChatReply(t *testing.T) {
	db := workflowTestDB(t)
	db.AutoMigrate(&models.InboxReadState{})
	msg := services.HistoricalMessage{Sender: "628111111111", WAMsgID: "call-outgoing", Timestamp: time.Now(), Call: &models.CallLog{Source: "record", Kind: "voice", Status: "connected", Incoming: false}}
	if _, _, err := OnWAHistorySync(1, []services.HistoricalMessage{msg}); err != nil {
		t.Fatal(err)
	}
	var count int64
	db.Model(&models.ChatHistory{}).Where("agent_id = ? AND sender = ? AND from_human = ?", 1, msg.Sender, true).Count(&count)
	if count != 0 {
		t.Fatal("log panggilan keluar dihitung sebagai balasan CS dan dapat membatalkan giliran AI")
	}
}
