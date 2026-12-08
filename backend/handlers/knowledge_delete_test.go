package handlers

import (
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"testing"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func TestKnowledgeDeleteFailurePreservesDataAndSharedAttachment(t *testing.T) {
	db := workflowTestDB(t)
	path := filepath.Join(t.TempDir(), "shared.png")
	if err := os.WriteFile(path, []byte("fixture"), 0600); err != nil {
		t.Fatal(err)
	}
	item := models.Knowledge{AgentID: 1, Question: "Syarat", Answer: "Syarat resmi", ImagePath: path, Active: true, ReviewStatus: "published"}
	if err := db.Create(&item).Error; err != nil {
		t.Fatal(err)
	}
	services.KnowledgeFor(1)
	if err := db.Callback().Delete().Before("gorm:delete").Register("fixture:delete-failure", func(tx *gorm.DB) { tx.AddError(errors.New("fixture unavailable")) }); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Callback().Delete().Remove("fixture:delete-failure") })
	w := workflowRequest(t, DeleteKnowledge, nil, gin.Params{{Key: "id", Value: "1"}, {Key: "kid", Value: "1"}})
	if w.Code != 500 {
		t.Fatalf("failure not reported: %d", w.Code)
	}
	if _, err := os.Stat(path); err != nil {
		t.Fatal("attachment destroyed before database delete succeeded")
	}
	var count int64
	db.Model(&models.Knowledge{}).Count(&count)
	if count != 1 || len(services.KnowledgeFor(1)) != 1 {
		t.Fatal("failed delete changed knowledge")
	}
}

func TestKnowledgeBulkDeleteInvalidatesWarmCacheAndKeepsOtherSources(t *testing.T) {
	db := workflowTestDB(t)
	rows := []models.Knowledge{
		{AgentID: 1, Question: "Harga A", Answer: "Harga lama", Active: true, ReviewStatus: "published", Embedding: "[1,0]"},
		{AgentID: 1, Question: "Harga B", Answer: "Harga resmi", Active: true, ReviewStatus: "published"},
		{AgentID: 1, Question: "Draf", Answer: "Belum ditinjau", ReviewStatus: "draft"},
		{AgentID: 2, Question: "Milik agent lain", Answer: "Tidak ikut dihapus", Active: true, ReviewStatus: "published"},
	}
	if err := db.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	if len(services.KnowledgeFor(1)) != 2 {
		t.Fatal("cache fixture not warmed")
	}
	w := workflowRequest(t, BulkDeleteKnowledge, map[string]any{"ids": []uint{rows[0].ID, rows[2].ID, rows[0].ID}}, gin.Params{{Key: "id", Value: "1"}})
	if w.Code != 200 {
		t.Fatalf("bulk delete failed: %d %s", w.Code, w.Body)
	}
	var remaining []models.Knowledge
	if err := db.Order("id").Find(&remaining).Error; err != nil {
		t.Fatal(err)
	}
	if len(remaining) != 2 || remaining[0].ID != rows[1].ID || remaining[1].AgentID != 2 {
		t.Fatal("wrong knowledge deleted")
	}
	if got := services.KnowledgeFor(1); len(got) != 1 || got[0].K.ID != rows[1].ID {
		t.Fatal("deleted knowledge still retrievable from warmed cache")
	}
	// Delete the last active source: no restart or embedding rebuild needed.
	w = workflowRequest(t, DeleteKnowledge, nil, gin.Params{{Key: "id", Value: "1"}, {Key: "kid", Value: strconv.FormatUint(uint64(rows[1].ID), 10)}})
	if w.Code != 200 || len(services.KnowledgeFor(1)) != 0 {
		t.Fatal("last deleted source remains active")
	}
}

func TestKnowledgeBulkDeleteRejectsInvalidOrForeignSelectionAtomically(t *testing.T) {
	db := workflowTestDB(t)
	rows := []models.Knowledge{{AgentID: 1, Question: "Own", Active: true, ReviewStatus: "published"}, {AgentID: 2, Question: "Foreign", Active: true, ReviewStatus: "published"}}
	if err := db.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		ids  []uint
		code int
	}{
		{nil, 400}, {[]uint{0}, 400}, {make([]uint, 501), 400},
		{[]uint{rows[0].ID, 999}, 404}, {[]uint{rows[0].ID, rows[1].ID}, 404},
	} {
		w := workflowRequest(t, BulkDeleteKnowledge, map[string]any{"ids": tc.ids}, gin.Params{{Key: "id", Value: "1"}})
		var count int64
		db.Model(&models.Knowledge{}).Count(&count)
		if w.Code != tc.code || count != 2 {
			t.Fatalf("selection partly deleted or accepted: code=%d count=%d", w.Code, count)
		}
	}
	for _, kid := range []string{"invalid", "0", "-1", "18446744073709551616"} {
		if w := workflowRequest(t, DeleteKnowledge, nil, gin.Params{{Key: "id", Value: "1"}, {Key: "kid", Value: kid}}); w.Code != 400 {
			t.Fatal("invalid single ID accepted", kid)
		}
	}
}

func TestKnowledgeDeleteAllIsScopedAndSharedRevisionAttachmentSurvives(t *testing.T) {
	db := workflowTestDB(t)
	path := filepath.Join(t.TempDir(), "shared.png")
	if err := os.WriteFile(path, []byte("fixture"), 0600); err != nil {
		t.Fatal(err)
	}
	rows := []models.Knowledge{
		{AgentID: 1, Question: "Published", ImagePath: path, Active: true, ReviewStatus: "published"},
		{AgentID: 1, Question: "Revision", ImagePath: path, ReviewStatus: "draft"},
		{AgentID: 2, Question: "Foreign", Active: true, ReviewStatus: "published"},
	}
	if err := db.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	services.KnowledgeFor(1)
	if w := workflowRequest(t, DeleteKnowledge, nil, gin.Params{{Key: "id", Value: "1"}, {Key: "kid", Value: "1"}}); w.Code != 200 {
		t.Fatal(w.Body)
	}
	if _, err := os.Stat(path); err != nil {
		t.Fatal("deleting original broke surviving draft attachment")
	}
	if w := workflowRequest(t, DeleteAllKnowledge, nil, gin.Params{{Key: "id", Value: "1"}}); w.Code != 200 {
		t.Fatal(w.Body)
	}
	var remaining []models.Knowledge
	db.Find(&remaining)
	if len(remaining) != 1 || remaining[0].AgentID != 2 || len(services.KnowledgeFor(1)) != 0 {
		t.Fatal("delete all crosses agent boundary or retains old cache")
	}
}

func TestKnowledgeBulkDeleteRequiresLiveManageAIPermissionAndAssignment(t *testing.T) {
	db, user := csWorkspaceDB(t)
	item := models.Knowledge{AgentID: 1, Question: "Own", Active: true, ReviewStatus: "published"}
	if err := db.Create(&item).Error; err != nil {
		t.Fatal(err)
	}
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.POST("/api/agents/:id/knowledge/bulk-delete", BulkDeleteKnowledge)
	body := map[string]any{"ids": []uint{item.ID}}
	for _, id := range []string{"2", "3"} {
		if w := csRequest(r, user, "POST", "/api/agents/"+id+"/knowledge/bulk-delete", body); w.Code != 404 {
			t.Fatal("foreign agent accepted", w.Code)
		}
	}
	db.Model(&user).Update("can_manage_ai", false)
	if w := csRequest(r, user, "POST", "/api/agents/1/knowledge/bulk-delete", body); w.Code != 403 {
		t.Fatal("revoked AI permission accepted", w.Code)
	}
	db.Model(&user).Update("can_manage_ai", true)
	if w := csRequest(r, user, "POST", "/api/agents/1/knowledge/bulk-delete", body); w.Code != 200 {
		t.Fatal("assigned CS cannot delete", w.Code, w.Body)
	}
}
