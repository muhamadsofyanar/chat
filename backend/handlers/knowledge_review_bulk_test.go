package handlers

import (
	"encoding/json"
	"testing"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

type bulkReviewResponse struct {
	Data struct {
		Action    string `json:"action"`
		Published int    `json:"published"`
		Archived  int    `json:"archived"`
		Already   int    `json:"already"`
		Skipped   []struct {
			ID        uint   `json:"id"`
			Question  string `json:"question"`
			Conflicts []struct {
				ID       uint   `json:"id"`
				Question string `json:"question"`
			} `json:"conflicts"`
		} `json:"skipped"`
	} `json:"data"`
}

func decodeBulkReview(t *testing.T, raw []byte) bulkReviewResponse {
	t.Helper()
	var out bulkReviewResponse
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatalf("respons tidak terbaca: %v (%s)", err, raw)
	}
	return out
}

// Peninjauan massal harus menerbitkan draf yang aman, melewati draf yang bentrok tanpa
// menimpa versi aktif, dan melaporkan draf yang perlu ditinjau manual.
func TestKnowledgeBulkReviewPublishesSafeDraftsAndSkipsConflicts(t *testing.T) {
	db := workflowTestDB(t)
	rows := []models.Knowledge{
		{AgentID: 1, Question: "Jam operasional", Answer: "Buka 09.00 sampai 17.00", Scope: "general", Source: "web", Active: true, ReviewStatus: "published"},
		{AgentID: 1, Question: "Nomor WhatsApp admin", Answer: "0812-3456", Scope: "general", Source: "web", ReviewStatus: "draft"},
		{AgentID: 1, Question: "Jam operasional", Answer: "Buka 09.00 sampai 17.00", Scope: "general", Source: "web", ReviewStatus: "draft"},
		{AgentID: 1, Question: "Kebijakan garansi", Answer: "Garansi 30 hari", Scope: "general", Source: "web", Active: true, ReviewStatus: "published"},
	}
	if err := db.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	for _, id := range []uint{rows[1].ID, rows[2].ID} {
		if err := db.Model(&models.Knowledge{}).Where("id = ?", id).Update("active", false).Error; err != nil {
			t.Fatal(err)
		}
	}
	if len(services.KnowledgeFor(1)) != 2 {
		t.Fatal("cache awal tidak siap")
	}
	w := workflowRequest(t, BulkReviewKnowledge, map[string]any{"action": "publish", "ids": []uint{rows[1].ID, rows[2].ID}}, gin.Params{{Key: "id", Value: "1"}})
	if w.Code != 200 {
		t.Fatalf("peninjauan massal gagal: %d %s", w.Code, w.Body)
	}
	out := decodeBulkReview(t, w.Body.Bytes())
	if out.Data.Published != 1 || len(out.Data.Skipped) != 1 {
		t.Fatalf("ringkasan salah: published=%d skipped=%d", out.Data.Published, len(out.Data.Skipped))
	}
	if out.Data.Skipped[0].ID != rows[2].ID || len(out.Data.Skipped[0].Conflicts) != 1 || out.Data.Skipped[0].Conflicts[0].ID != rows[0].ID {
		t.Fatalf("draf yang dilewati tidak dilaporkan dengan benar: %+v", out.Data.Skipped)
	}
	var safe, conflicted, untouched models.Knowledge
	db.First(&safe, rows[1].ID)
	db.First(&conflicted, rows[2].ID)
	db.First(&untouched, rows[0].ID)
	if !safe.Active || safe.ReviewStatus != "published" {
		t.Fatal("draf yang aman tidak diterbitkan")
	}
	if conflicted.ReviewStatus != "draft" || conflicted.Active {
		t.Fatal("draf yang bentrok ikut diterbitkan")
	}
	if !untouched.Active || untouched.ReviewStatus != "published" {
		t.Fatal("versi aktif tertimpa oleh draf yang bentrok")
	}
	if got := services.KnowledgeFor(1); len(got) != 3 {
		t.Fatalf("pengetahuan yang baru terbit belum bisa dipakai AI: %d", len(got))
	}
}

// Arsipkan terpilih: semua pilihan diarsipkan, dan pilihan usang atau asing ditolak
// utuh supaya tidak ada pekerjaan yang berjalan separuh.
func TestKnowledgeBulkReviewArchiveIsScopedAndRejectsStaleSelection(t *testing.T) {
	db := workflowTestDB(t)
	rows := []models.Knowledge{
		{AgentID: 1, Question: "Aktif A", Active: true, ReviewStatus: "published"},
		{AgentID: 1, Question: "Draf A", ReviewStatus: "draft"},
		{AgentID: 2, Question: "Milik agent lain", Active: true, ReviewStatus: "published"},
	}
	if err := db.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	services.KnowledgeFor(1)
	w := workflowRequest(t, BulkReviewKnowledge, map[string]any{"action": "archive", "ids": []uint{rows[0].ID, rows[1].ID}}, gin.Params{{Key: "id", Value: "1"}})
	if w.Code != 200 || decodeBulkReview(t, w.Body.Bytes()).Data.Archived != 2 {
		t.Fatalf("arsip massal gagal: %d %s", w.Code, w.Body)
	}
	var archived []models.Knowledge
	db.Where("agent_id = ?", 1).Find(&archived)
	for _, row := range archived {
		if row.Active || row.ReviewStatus != "archived" {
			t.Fatal("pengetahuan terpilih belum diarsipkan")
		}
	}
	if got := services.KnowledgeFor(1); len(got) != 0 {
		t.Fatal("pengetahuan yang diarsipkan masih dipakai AI")
	}
	// Pilihan yang mencampur milik agent lain ditolak utuh, tidak ada yang berubah.
	w = workflowRequest(t, BulkReviewKnowledge, map[string]any{"action": "archive", "ids": []uint{rows[2].ID}}, gin.Params{{Key: "id", Value: "1"}})
	if w.Code != 404 {
		t.Fatalf("pilihan milik agent lain diterima: %d", w.Code)
	}
	var foreign models.Knowledge
	db.First(&foreign, rows[2].ID)
	if !foreign.Active {
		t.Fatal("pengetahuan agen lain ikut berubah")
	}
	var missing models.Knowledge
	db.First(&missing, 9999)
	if missing.ID != 0 {
		t.Fatal("tidak seharusnya ada baris tambahan")
	}
	w = workflowRequest(t, BulkReviewKnowledge, map[string]any{"action": "publish", "ids": []uint{rows[0].ID, 9999}}, gin.Params{{Key: "id", Value: "1"}})
	if w.Code != 404 {
		t.Fatalf("ID usang diterima: %d", w.Code)
	}
	var kept models.Knowledge
	db.First(&kept, rows[0].ID)
	if kept.ReviewStatus != "archived" {
		t.Fatal("ID usang membuat sebagian pilihan berubah")
	}
}

func TestKnowledgeBulkReviewValidatesInput(t *testing.T) {
	db := workflowTestDB(t)
	item := models.Knowledge{AgentID: 1, Question: "Draf", ReviewStatus: "draft"}
	if err := db.Create(&item).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&models.Knowledge{}).Where("id = ?", item.ID).Update("active", false).Error; err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name string
		body map[string]any
	}{
		{"tanpa aksi", map[string]any{"ids": []uint{item.ID}}},
		{"aksi asing", map[string]any{"action": "delete", "ids": []uint{item.ID}}},
		{"tanpa pilihan", map[string]any{"action": "publish", "ids": []uint{}}},
		{"terlalu banyak", map[string]any{"action": "publish", "ids": make([]uint, 501)}},
		{"ID nol", map[string]any{"action": "publish", "ids": []uint{0}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if w := workflowRequest(t, BulkReviewKnowledge, tc.body, gin.Params{{Key: "id", Value: "1"}}); w.Code != 400 {
				t.Fatalf("masukan tidak valid diterima: %d %s", w.Code, w.Body)
			}
		})
	}
	var after models.Knowledge
	db.First(&after, item.ID)
	if after.ReviewStatus != "draft" || after.Active {
		t.Fatal("masukan tidak valid mengubah data")
	}
}

// Peninjauan massal tunduk pada penugasan CS dan izin kelola AI yang sama.
func TestKnowledgeBulkReviewRequiresLiveManageAIPermissionAndAssignment(t *testing.T) {
	db, user := csWorkspaceDB(t)
	item := models.Knowledge{AgentID: 1, Question: "Draf", ReviewStatus: "draft"}
	if err := db.Create(&item).Error; err != nil {
		t.Fatal(err)
	}
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.POST("/api/agents/:id/knowledge/bulk-review", BulkReviewKnowledge)
	body := map[string]any{"action": "publish", "ids": []uint{item.ID}}
	for _, id := range []string{"2", "3"} {
		if w := csRequest(r, user, "POST", "/api/agents/"+id+"/knowledge/bulk-review", body); w.Code != 404 {
			t.Fatalf("agen di luar tugas diterima: %d", w.Code)
		}
	}
	db.Model(&user).Update("can_manage_ai", false)
	if w := csRequest(r, user, "POST", "/api/agents/1/knowledge/bulk-review", body); w.Code != 403 {
		t.Fatalf("izin AI dicabut masih diterima: %d", w.Code)
	}
	db.Model(&user).Update("can_manage_ai", true)
	if w := csRequest(r, user, "POST", "/api/agents/1/knowledge/bulk-review", body); w.Code != 200 {
		t.Fatalf("CS yang ditugaskan tidak bisa meninjau: %d %s", w.Code, w.Body)
	}
}
