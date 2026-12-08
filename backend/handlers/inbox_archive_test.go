package handlers

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func TestChatArchiveTimestampGuard(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	if err := OnWAChatArchive(1, services.ChatArchiveUpdate{Sender: "628123456789", Archived: true, ChangedAt: now}); err != nil {
		t.Fatal(err)
	}
	// Event lama (keluarkan dari arsip) tidak boleh menimpa arsip yang lebih baru.
	if err := OnWAChatArchive(1, services.ChatArchiveUpdate{Sender: "628123456789", Archived: false, ChangedAt: now.Add(-time.Hour)}); err != nil {
		t.Fatal(err)
	}
	var state models.InboxReadState
	db.Where("agent_id = ? AND sender = ?", 1, "628123456789").First(&state)
	if !state.Archived {
		t.Fatal("event lama menimpa status arsip baru")
	}
	// Event lebih baru berlaku.
	if err := OnWAChatArchive(1, services.ChatArchiveUpdate{Sender: "628123456789", Archived: false, ChangedAt: now.Add(time.Hour)}); err != nil {
		t.Fatal(err)
	}
	db.Where("agent_id = ? AND sender = ?", 1, "628123456789").First(&state)
	if state.Archived {
		t.Fatal("event baru tidak diterapkan")
	}
	// Riwayat tidak menimpa status yang sudah diketahui.
	if err := OnWAChatArchive(1, services.ChatArchiveUpdate{Sender: "628123456789", Archived: true, FromHistory: true}); err != nil {
		t.Fatal(err)
	}
	db.Where("agent_id = ? AND sender = ?", 1, "628123456789").First(&state)
	if state.Archived {
		t.Fatal("riwayat menimpa status arsip yang sudah diketahui")
	}
}

func TestChatArchiveHistorySeedCanBeCorrectedByLaterSeed(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}); err != nil {
		t.Fatal(err)
	}
	// Seed awal dari riwayat: chat terarsip di HP.
	if err := OnWAChatArchive(1, services.ChatArchiveUpdate{Sender: "628123456789", Archived: true, FromHistory: true}); err != nil {
		t.Fatal(err)
	}
	var state models.InboxReadState
	db.Where("agent_id = ? AND sender = ?", 1, "628123456789").First(&state)
	if !state.Archived {
		t.Fatal("seed riwayat awal tidak tersimpan")
	}
	// Chat dikeluarkan dari arsip di HP saat ChatLoop offline. Snapshot
	// riwayat/store berikutnya harus bisa mengoreksi seed lama.
	if err := OnWAChatArchive(1, services.ChatArchiveUpdate{Sender: "628123456789", Archived: false, FromHistory: true}); err != nil {
		t.Fatal(err)
	}
	db.Where("agent_id = ? AND sender = ?", 1, "628123456789").First(&state)
	if state.Archived {
		t.Fatal("seed baru tidak mengoreksi status arsip lama")
	}
	// Status dari event live tetap tidak boleh ditimpa seed mana pun.
	if err := OnWAChatArchive(1, services.ChatArchiveUpdate{Sender: "628123456789", Archived: true, ChangedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	if err := OnWAChatArchive(1, services.ChatArchiveUpdate{Sender: "628123456789", Archived: false, FromHistory: true}); err != nil {
		t.Fatal(err)
	}
	db.Where("agent_id = ? AND sender = ?", 1, "628123456789").First(&state)
	if !state.Archived {
		t.Fatal("seed menimpa status arsip live")
	}
}

func TestInboxContactsIncludeArchivedChatWithoutLocalMessages(t *testing.T) {
	db, user := csWorkspaceDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}, &models.GroupGuardConfig{}, &models.Label{}, &models.ChatLabel{}); err != nil {
		t.Fatal(err)
	}
	now := time.Now().Truncate(time.Second)
	archivedSender, visibleSender := "628333333333", "628444444444"
	// Chat arsip dari HP: hanya ada state + last_msg_at snapshot, tanpa satu
	// pun pesan lokal atau kontak bernama (kasus umum chat lama yang diarsipkan).
	if err := db.Create(&models.InboxReadState{AgentID: 1, Sender: archivedSender, LastMsgAt: &now}).Error; err != nil {
		t.Fatal(err)
	}
	if err := OnWAChatArchive(1, services.ChatArchiveUpdate{Sender: archivedSender, Archived: true, ChangedAt: now}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&models.InboxReadState{AgentID: 1, Sender: visibleSender, LastMsgAt: &now}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&models.ChatHistory{AgentID: 1, Sender: visibleSender, Message: "Halo", CreatedAt: now}).Error; err != nil {
		t.Fatal(err)
	}
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.GET("/api/agents/:id/contacts", InboxContacts)
	w := csRequest(r, user, "GET", "/api/agents/1/contacts", nil)
	var response struct {
		Data []struct {
			Sender   string `json:"sender"`
			Archived bool   `json:"archived"`
		} `json:"data"`
	}
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &response) != nil {
		t.Fatal("inbox response", w.Code, w.Body.String())
	}
	archived := map[string]bool{}
	for _, row := range response.Data {
		if row.Archived {
			archived[row.Sender] = true
		}
	}
	if !archived[archivedSender] {
		t.Fatal("chat arsip tanpa pesan lokal tidak muncul di daftar Inbox", w.Body.String())
	}
}

func TestPhoneDeletedChatLeavesInbox(t *testing.T) {
	db, user := csWorkspaceDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}, &models.GroupGuardConfig{}, &models.Label{}, &models.ChatLabel{}); err != nil {
		t.Fatal(err)
	}
	now := time.Now().Truncate(time.Second)
	deletedSender, keptSender := "628555555555", "628666666666"
	for _, sender := range []string{deletedSender, keptSender} {
		if err := db.Create(&models.InboxReadState{AgentID: 1, Sender: sender, LastMsgAt: &now}).Error; err != nil {
			t.Fatal(err)
		}
		if err := db.Create(&models.ChatHistory{AgentID: 1, Sender: sender, Message: "Halo", CreatedAt: now}).Error; err != nil {
			t.Fatal(err)
		}
	}
	if err := OnWAChatArchive(1, services.ChatArchiveUpdate{Sender: deletedSender, Archived: true, ChangedAt: now}); err != nil {
		t.Fatal(err)
	}
	// Chat dihapus dari HP: thread harus keluar dari daftar Inbox (termasuk
	// tampilan arsip), chat lain tidak terpengaruh.
	if err := OnWAChatDeleted(1, deletedSender); err != nil {
		t.Fatal(err)
	}
	var count int64
	db.Model(&models.InboxReadState{}).Where("agent_id = ? AND sender = ?", 1, deletedSender).Count(&count)
	if count != 0 {
		t.Fatal("state chat yang dihapus di HP masih tersimpan")
	}
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.GET("/api/agents/:id/contacts", InboxContacts)
	w := csRequest(r, user, "GET", "/api/agents/1/contacts", nil)
	var response struct {
		Data []struct {
			Sender string `json:"sender"`
		} `json:"data"`
	}
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &response) != nil {
		t.Fatal("inbox response", w.Code, w.Body.String())
	}
	senders := map[string]bool{}
	for _, row := range response.Data {
		senders[row.Sender] = true
	}
	if senders[deletedSender] || !senders[keptSender] {
		t.Fatal("daftar Inbox salah setelah hapus chat di HP", w.Body.String())
	}
}

func TestInboxContactsExposeLastMessageTicks(t *testing.T) {
	db, user := csWorkspaceDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}, &models.GroupGuardConfig{}, &models.Label{}, &models.ChatLabel{}); err != nil {
		t.Fatal(err)
	}
	now := time.Now().Truncate(time.Second)
	outgoing, incoming := "628777777777", "628888888888"
	for _, sender := range []string{outgoing, incoming} {
		if err := db.Create(&models.InboxReadState{AgentID: 1, Sender: sender, LastMsgAt: &now}).Error; err != nil {
			t.Fatal(err)
		}
	}
	// Pesan terakhir keluar (sudah dibaca) vs masuk: hanya yang keluar
	// boleh membawa status centang.
	if err := db.Create(&models.ChatHistory{AgentID: 1, Sender: outgoing, Reply: "Siap, meluncur", DeliveryStatus: "read", CreatedAt: now}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&models.ChatHistory{AgentID: 1, Sender: incoming, Message: "Halo kak", CreatedAt: now}).Error; err != nil {
		t.Fatal(err)
	}
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.GET("/api/agents/:id/contacts", InboxContacts)
	w := csRequest(r, user, "GET", "/api/agents/1/contacts", nil)
	var response struct {
		Data []struct {
			Sender             string `json:"sender"`
			LastFromMe         bool   `json:"last_from_me"`
			LastDeliveryStatus string `json:"last_delivery_status"`
		} `json:"data"`
	}
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &response) != nil {
		t.Fatal("inbox response", w.Code, w.Body.String())
	}
	bySender := map[string]struct {
		FromMe bool
		Status string
	}{}
	for _, row := range response.Data {
		bySender[row.Sender] = struct {
			FromMe bool
			Status string
		}{row.LastFromMe, row.LastDeliveryStatus}
	}
	if got := bySender[outgoing]; !got.FromMe || got.Status != "read" {
		t.Fatal("centang pesan keluar tidak terekspos", got, w.Body.String())
	}
	if got := bySender[incoming]; got.FromMe || got.Status != "" {
		t.Fatal("pesan masuk tidak boleh membawa centang", got, w.Body.String())
	}
}

func TestInboxContactsHideUnconfirmedArchivedPhantoms(t *testing.T) {
	db, user := csWorkspaceDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}, &models.GroupGuardConfig{}, &models.Label{}, &models.ChatLabel{}); err != nil {
		t.Fatal(err)
	}
	now := time.Now().Truncate(time.Second)
	phantom, substantial := "628999999991", "628999999992"
	for _, sender := range []string{phantom, substantial} {
		if err := db.Create(&models.InboxReadState{AgentID: 1, Sender: sender, LastMsgAt: &now}).Error; err != nil {
			t.Fatal(err)
		}
		// Seed arsip dari snapshot (bukan event live): tanpa konfirmasi riwayat.
		if err := OnWAChatArchive(1, services.ChatArchiveUpdate{Sender: sender, Archived: true, FromHistory: true}); err != nil {
			t.Fatal(err)
		}
	}
	if err := db.Create(&models.ChatHistory{AgentID: 1, Sender: phantom, Message: "apps yang mana yaa?", CreatedAt: now}).Error; err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 6; i++ {
		if err := db.Create(&models.ChatHistory{AgentID: 1, Sender: substantial, Message: "Halo", CreatedAt: now}).Error; err != nil {
			t.Fatal(err)
		}
	}
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.GET("/api/agents/:id/contacts", InboxContacts)
	w := csRequest(r, user, "GET", "/api/agents/1/contacts", nil)
	var response struct {
		Data []struct {
			Sender   string `json:"sender"`
			Archived bool   `json:"archived"`
		} `json:"data"`
	}
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &response) != nil {
		t.Fatal("inbox response", w.Code, w.Body.String())
	}
	archived := map[string]bool{}
	for _, row := range response.Data {
		if row.Archived {
			archived[row.Sender] = true
		}
	}
	if archived[phantom] {
		t.Fatal("chat arsip yatim tanpa konfirmasi HP masih tampil", w.Body.String())
	}
	if !archived[substantial] {
		t.Fatal("chat arsip berkonfirmasi isi substansial hilang dari daftar", w.Body.String())
	}
	// Setelah payload riwayat HP mengonfirmasi keberadaannya, chat tampil lagi.
	if err := db.Model(&models.InboxReadState{}).Where("agent_id = ? AND sender = ?", 1, phantom).Update("last_history_seen_at", now).Error; err != nil {
		t.Fatal(err)
	}
	w = csRequest(r, user, "GET", "/api/agents/1/contacts", nil)
	if json.Unmarshal(w.Body.Bytes(), &response) != nil {
		t.Fatal("inbox response", w.Code, w.Body.String())
	}
	archived = map[string]bool{}
	for _, row := range response.Data {
		if row.Archived {
			archived[row.Sender] = true
		}
	}
	if !archived[phantom] {
		t.Fatal("chat arsip terkonfirmasi riwayat tidak tampil lagi", w.Body.String())
	}
}

func TestHistorySyncSeedsAndUpgradesDeliveryStatus(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}); err != nil {
		t.Fatal(err)
	}
	now := time.Now().Truncate(time.Second)
	msg := services.HistoricalMessage{
		Sender: "628123456789", Text: "Wedding https://contoh", FromMe: true,
		WAMsgID: "WA-STATUS-1", DeliveryStatus: "delivered", Timestamp: now,
	}
	if _, _, err := OnWAHistorySync(1, []services.HistoricalMessage{msg}); err != nil {
		t.Fatal(err)
	}
	var row models.ChatHistory
	if err := db.Where("agent_id = ? AND wa_msg_id = ?", 1, "WA-STATUS-1").First(&row).Error; err != nil {
		t.Fatal(err)
	}
	if row.DeliveryStatus != "delivered" {
		t.Fatalf("status dari riwayat WA tidak disimpan: %q", row.DeliveryStatus)
	}
	// Sinkronisasi berikutnya membawa status lebih tinggi: harus naik.
	msg.DeliveryStatus = "read"
	if _, _, err := OnWAHistorySync(1, []services.HistoricalMessage{msg}); err != nil {
		t.Fatal(err)
	}
	if err := db.Where("agent_id = ? AND wa_msg_id = ?", 1, "WA-STATUS-1").First(&row).Error; err != nil {
		t.Fatal(err)
	}
	if row.DeliveryStatus != "read" {
		t.Fatalf("status lama tidak naik kelas: %q", row.DeliveryStatus)
	}
	// Status tidak boleh turun lagi.
	msg.DeliveryStatus = "delivered"
	if _, _, err := OnWAHistorySync(1, []services.HistoricalMessage{msg}); err != nil {
		t.Fatal(err)
	}
	if err := db.Where("agent_id = ? AND wa_msg_id = ?", 1, "WA-STATUS-1").First(&row).Error; err != nil {
		t.Fatal(err)
	}
	if row.DeliveryStatus != "read" {
		t.Fatalf("status turun kelas: %q", row.DeliveryStatus)
	}
}

func TestMessageReactionAppearsInPreviewAndConversation(t *testing.T) {
	db, user := csWorkspaceDB(t)
	if err := db.AutoMigrate(&models.InboxReadState{}, &models.GroupGuardConfig{}, &models.Label{}, &models.ChatLabel{}, &models.MessageReaction{}); err != nil {
		t.Fatal(err)
	}
	now := time.Now().Truncate(time.Second)
	group := "120363000000001@g.us"
	if err := db.Create(&models.InboxReadState{AgentID: 1, Sender: group, LastMsgAt: &now}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&models.ChatHistory{AgentID: 1, Sender: group, Reply: "kalau ada background boleh", FromHuman: true, WAMsgID: "WA-TARGET-1", CreatedAt: now}).Error; err != nil {
		t.Fatal(err)
	}
	reaction := services.MessageReactionUpdate{
		Sender: group, WAMsgID: "WA-TARGET-1", Reactor: "628111111111",
		ReactorName: "Thomas Lesmono", Emoji: "👍", Timestamp: now.Add(time.Minute),
	}
	if err := OnWAMessageReaction(1, reaction); err != nil {
		t.Fatal(err)
	}
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.GET("/api/agents/:id/contacts", InboxContacts)
	r.GET("/api/agents/:id/conversation", InboxConversation)
	w := csRequest(r, user, "GET", "/api/agents/1/contacts", nil)
	var contacts struct {
		Data []struct {
			Sender     string `json:"sender"`
			LastMsg    string `json:"last_msg"`
			LastFromMe bool   `json:"last_from_me"`
		} `json:"data"`
	}
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &contacts) != nil {
		t.Fatal("contacts response", w.Code, w.Body.String())
	}
	found := false
	for _, row := range contacts.Data {
		if row.Sender == group {
			found = true
			if !strings.Contains(row.LastMsg, "bereaksi 👍") || row.LastFromMe {
				t.Fatal("pratinjau reaksi salah", row, w.Body.String())
			}
		}
	}
	if !found {
		t.Fatal("grup tidak ada di daftar", w.Body.String())
	}
	w = csRequest(r, user, "GET", "/api/agents/1/conversation?sender="+group, nil)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"emoji":"👍"`) {
		t.Fatal("chip reaksi tidak ada di percakapan", w.Code, w.Body.String())
	}
	// Reaksi dicabut (emoji kosong): pratinjau kembali ke pesan terakhir.
	reaction.Emoji = ""
	reaction.Timestamp = now.Add(2 * time.Minute)
	if err := OnWAMessageReaction(1, reaction); err != nil {
		t.Fatal(err)
	}
	w = csRequest(r, user, "GET", "/api/agents/1/contacts", nil)
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &contacts) != nil {
		t.Fatal("contacts response", w.Code, w.Body.String())
	}
	for _, row := range contacts.Data {
		if row.Sender == group && strings.Contains(row.LastMsg, "bereaksi") {
			t.Fatal("pratinjau reaksi basi setelah reaksi dicabut", w.Body.String())
		}
	}
}
