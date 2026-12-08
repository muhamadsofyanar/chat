package handlers

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func pdfUpload(t *testing.T, name string, fields map[string]string, agent string) *httptest.ResponseRecorder {
	t.Helper()
	data, err := os.ReadFile("../knowledgepdf/testdata/" + name)
	if err != nil {
		t.Fatal(err)
	}
	return pdfUploadData(t, data, name, fields, agent)
}
func pdfUploadData(t *testing.T, data []byte, name string, fields map[string]string, agent string) *httptest.ResponseRecorder {
	t.Helper()
	var body bytes.Buffer
	mp := multipart.NewWriter(&body)
	file, err := mp.CreateFormFile("file", name)
	if err != nil {
		t.Fatal(err)
	}
	file.Write(data)
	for k, v := range fields {
		_ = mp.WriteField(k, v)
	}
	mp.Close()
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("POST", "/", &body)
	c.Request.Header.Set("Content-Type", mp.FormDataContentType())
	c.Params = gin.Params{{Key: "id", Value: agent}}
	c.Set("tenant_id", uint(1))
	c.Set("user_id", uint(7))
	c.Set("role", "admin")
	ImportKnowledgePDF(c)
	return w
}
func importPDFFixture(t *testing.T) []models.Knowledge {
	t.Helper()
	w := pdfUpload(t, "business.pdf", nil, "1")
	if w.Code != 200 {
		t.Fatalf("preview: %d %s", w.Code, w.Body.String())
	}
	var preview struct{ Digest string }
	if json.Unmarshal(w.Body.Bytes(), &preview) != nil {
		t.Fatal("invalid preview")
	}
	w = pdfUpload(t, "business.pdf", map[string]string{"save": "1", "digest": preview.Digest}, "1")
	if w.Code != 201 {
		t.Fatalf("save: %d %s", w.Code, w.Body.String())
	}
	var response struct{ Data []models.Knowledge }
	if json.Unmarshal(w.Body.Bytes(), &response) != nil {
		t.Fatal("invalid import response")
	}
	return response.Data
}
func publishPDFFixture(t *testing.T, rows []models.Knowledge) {
	t.Helper()
	for _, row := range rows {
		w := workflowRequest(t, ReviewKnowledge, map[string]any{"action": "publish"}, gin.Params{{Key: "id", Value: "1"}, {Key: "kid", Value: fmt.Sprint(row.ID)}})
		if w.Code != 200 {
			t.Fatalf("publish: %d %s", w.Code, w.Body.String())
		}
	}
}

func TestPDFImportReviewAndRetrieval(t *testing.T) {
	db := workflowTestDB(t)
	db.AutoMigrate(&models.AppSetting{})
	t.Setenv("OPENROUTER_API_KEY", "")
	w := pdfUpload(t, "business.pdf", nil, "1")
	if w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	var count int64
	db.Model(&models.Knowledge{}).Count(&count)
	if count != 0 {
		t.Fatal("preview wrote knowledge")
	}
	rows := importPDFFixture(t)
	if len(rows) != 3 {
		t.Fatalf("want 3 pages, got %d", len(rows))
	}
	for i, row := range rows {
		if row.Active || row.ReviewStatus != "draft" || row.SourcePage != i+1 || row.SourceName != "business.pdf" || !strings.Contains(row.SourceExcerpt, row.Answer) {
			t.Fatalf("wrong draft provenance: %+v", row)
		}
	}
	if len(services.KnowledgeFor(1)) != 0 {
		t.Fatal("unreviewed PDF reached AI")
	}
	publishPDFFixture(t, rows)
	if len(services.KnowledgeFor(1)) != 3 {
		t.Fatal("published PDF unavailable to retrieval")
	}
	importPDFFixture(t)
	db.Model(&models.Knowledge{}).Count(&count)
	if count != 3 {
		t.Fatal("repeat upload made duplicate knowledge")
	}
	w = pdfUpload(t, "business.pdf", nil, "2")
	if w.Code != 404 {
		t.Fatal("foreign agent accepted")
	}
}

func TestPDFImportInvalidPartialAndChangedFiles(t *testing.T) {
	db := workflowTestDB(t)
	for _, name := range []string{"scan.pdf", "protected.pdf"} {
		w := pdfUpload(t, name, nil, "1")
		if w.Code != 422 {
			t.Fatalf("%s: %d", name, w.Code)
		}
	}
	w := pdfUploadData(t, []byte("%PDF-broken"), "broken.pdf", nil, "1")
	if w.Code != 422 {
		t.Fatal("broken pdf accepted")
	}
	w = pdfUploadData(t, []byte("not pdf"), "file.txt", nil, "1")
	if w.Code != 400 {
		t.Fatal("non-PDF accepted")
	}
	w = pdfUpload(t, "business.pdf", map[string]string{"save": "1", "digest": "changed"}, "1")
	if w.Code != 409 {
		t.Fatal("changed file accepted")
	}
	data, _ := os.ReadFile("../knowledgepdf/testdata/mixed.pdf")
	fields := map[string]string{"save": "1", "digest": fmt.Sprintf("%x", sha256.Sum256(data))}
	w = pdfUpload(t, "mixed.pdf", fields, "1")
	if w.Code != 422 {
		t.Fatal("silent partial import")
	}
	fields["accept_unreadable"] = "1"
	w = pdfUpload(t, "mixed.pdf", fields, "1")
	if w.Code != 201 {
		t.Fatal(w.Body.String())
	}
	var count int64
	db.Model(&models.Knowledge{}).Count(&count)
	if count != 1 {
		t.Fatal("failed imports wrote partial rows")
	}
}

func TestAIReadinessRequiresCurrentSimulation(t *testing.T) {
	db := workflowTestDB(t)
	db.AutoMigrate(&models.AppSetting{})
	t.Setenv("OPENROUTER_API_KEY", "")
	t.Setenv("DEEPSEEK_API_KEY", "fixture-only-key")
	db.Create(&models.AppSetting{Key: "ai_provider", Value: "deepseek"})
	var agent models.Agent
	db.First(&agent, 1)
	agent.SystemPrompt = "Asisten Toko Contoh"
	agent.Tone = "ramah"
	agent.AgenticEnabled = true
	db.Save(&agent)
	ready, err := services.CheckAIReadiness(context.Background(), agent)
	if err != nil || ready.Ready {
		t.Fatal("empty knowledge ready", err)
	}
	rows := importPDFFixture(t)
	publishPDFFixture(t, rows)
	before, _ := services.AIReadinessFingerprint(context.Background(), agent)
	services.RecordAISimulationProof(context.Background(), 1, before, true, false)
	ready, err = services.CheckAIReadiness(context.Background(), agent)
	if err != nil || ready.Ready {
		t.Fatal("missing handoff test ready", err)
	}
	services.RecordAISimulationProof(context.Background(), 1, before, false, true)
	ready, err = services.CheckAIReadiness(context.Background(), agent)
	if err != nil || !ready.Ready {
		t.Fatal("completed simulation not ready", err)
	}
	w := workflowRequest(t, UpdateAgent, map[string]any{"ai_enabled": true}, gin.Params{{Key: "id", Value: "1"}})
	if w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	db.Model(&rows[0]).Update("answer", "Harga baru Rp175.000")
	services.InvalidateKB(1)
	w = workflowRequest(t, UpdateAgent, map[string]any{"ai_enabled": true}, gin.Params{{Key: "id", Value: "1"}})
	if w.Code != 409 {
		t.Fatal("changed facts accepted without retest", w.Code)
	}
	w = workflowRequest(t, UpdateAgent, map[string]any{"ai_enabled": false}, gin.Params{{Key: "id", Value: "1"}})
	if w.Code != 200 {
		t.Fatal("cannot turn AI off")
	}
	t.Setenv("DEEPSEEK_API_KEY", "different-key")
	after, _ := services.AIReadinessFingerprint(context.Background(), agent)
	if before == after {
		t.Fatal("key change did not invalidate test")
	}
}
