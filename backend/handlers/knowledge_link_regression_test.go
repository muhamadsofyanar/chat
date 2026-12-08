package handlers

import (
	"encoding/json"
	"github.com/gin-gonic/gin"
	"strconv"
	"strings"
	"testing"
	"time"
	"wa-assistant/backend/models"
)

func TestManualRevisionRefreshesEvidenceAndPreservesPublishedPredecessor(t *testing.T) {
	db := workflowTestDB(t)
	old := models.Knowledge{AgentID: 1, Question: "Aturan lisensi Paket Kebun?", Answer: "Tidak boleh digunakan untuk klien.", Source: "web", SourceURL: "https://store.example/p/paket-kebun", SourceExcerpt: "Kebijakan lama: tidak boleh digunakan untuk klien.", Active: true, ReviewStatus: "published", Scope: "general"}
	if err := db.Create(&old).Error; err != nil {
		t.Fatal(err)
	}
	question, answer := "Bolehkah agency memasang Paket Kebun untuk klien?", "Boleh untuk klien yang memiliki lisensinya sendiri."
	result := workflowRequest(t, UpdateKnowledge, map[string]any{"question": question, "answer": answer}, gin.Params{{Key: "id", Value: "1"}, {Key: "kid", Value: strconv.FormatUint(uint64(old.ID), 10)}})
	if result.Code != 200 {
		t.Fatalf("revision failed: %d %s", result.Code, result.Body.String())
	}
	var body struct {
		Data models.Knowledge `json:"data"`
	}
	if err := json.Unmarshal(result.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	draft := body.Data
	if draft.ID == old.ID || draft.SupersedesID != old.ID || draft.Source != "manual" || draft.SourceURL != old.SourceURL || draft.SourceExcerpt != question+"\n"+answer || draft.ReviewStatus != "draft" || draft.Active {
		t.Fatalf("revision has incorrect provenance or lifecycle: %+v", draft)
	}
	var current models.Knowledge
	if err := db.First(&current, old.ID).Error; err != nil {
		t.Fatal(err)
	}
	if !current.Active || current.ReviewStatus != "published" || current.Answer != old.Answer || current.SourceExcerpt != old.SourceExcerpt {
		t.Fatal("draft changed the published predecessor")
	}
	// Re-editing a draft must also refresh its excerpt rather than retain an
	// intermediate answer that the operator has already corrected.
	updatedAnswer := "Setiap klien wajib memiliki lisensi sendiri; source code tidak boleh dibagikan ulang."
	result = workflowRequest(t, UpdateKnowledge, map[string]any{"question": question, "answer": updatedAnswer}, gin.Params{{Key: "id", Value: "1"}, {Key: "kid", Value: strconv.FormatUint(uint64(draft.ID), 10)}})
	if result.Code != 200 {
		t.Fatalf("draft edit failed: %d %s", result.Code, result.Body.String())
	}
	if err := db.First(&draft, draft.ID).Error; err != nil {
		t.Fatal(err)
	}
	if draft.SourceExcerpt != question+"\n"+updatedAnswer || draft.SupersedesID != old.ID {
		t.Fatal("draft edit retained stale evidence")
	}
}

func TestCorrectionPublicationReviewsExplicitReplacementAfterTopicEdit(t *testing.T) {
	db := workflowTestDB(t)
	old := models.Knowledge{AgentID: 1, Question: "Berapa harga Paket Kebun?", Answer: "Harga Paket Kebun Rp75.000.", ReviewStatus: "published", Active: true, Scope: "general"}
	if err := db.Create(&old).Error; err != nil {
		t.Fatal(err)
	}
	correction := models.Knowledge{AgentID: 1, Question: "Biaya langganan bulanan Paket Kebun", Answer: "Biaya langganan Paket Kebun Rp99.000 per bulan.", ReviewStatus: "draft", Source: "correction", Scope: "general", SupersedesID: old.ID}
	if err := db.Create(&correction).Error; err != nil {
		t.Fatal(err)
	}
	params := gin.Params{{Key: "id", Value: "1"}, {Key: "kid", Value: strconv.FormatUint(uint64(correction.ID), 10)}}
	first := workflowRequest(t, ReviewKnowledge, map[string]any{"action": "publish", "scope": "general"}, params)
	if first.Code != 409 || !strings.Contains(first.Body.String(), old.Question) {
		t.Fatalf("explicit source not offered for replacement review: %d %s", first.Code, first.Body.String())
	}
	approved := workflowRequest(t, ReviewKnowledge, map[string]any{"action": "publish", "scope": "general", "replace_ids": []uint{old.ID}}, params)
	if approved.Code != 200 {
		t.Fatalf("reviewed replacement rejected: %d %s", approved.Code, approved.Body.String())
	}
	var versions []models.Knowledge
	db.Where("agent_id = ? AND active = ? AND review_status = ?", 1, true, "published").Find(&versions)
	if len(versions) != 1 || versions[0].ID != correction.ID {
		t.Fatalf("old correction version remains active: %+v", versions)
	}
}

func TestPersonaSamplesExcludeUnapprovedAndExpiredKnowledge(t *testing.T) {
	expired := time.Now().Add(-time.Hour)
	future := time.Now().Add(time.Hour)
	rows := []models.Knowledge{
		{ID: 1, Question: "Apa itu Toko Kebun?", Answer: "Toko Kebun menjual tanaman.", Active: true, ReviewStatus: "published"},
		{ID: 2, Question: "Profil Toko Kebun", Answer: "DRAF BELUM DISETUJUI: Toko Kebun menyediakan investasi dengan hasil terjamin.", ReviewStatus: "draft"},
		{ID: 3, Question: "Profil lama", Answer: "Profil lama yang tidak boleh dipakai lagi.", Active: true, ReviewStatus: "published", EffectiveUntil: &expired},
		{ID: 4, Question: "Profil masa depan", Answer: "Profil yang belum berlaku.", Active: true, ReviewStatus: "published", EffectiveFrom: &future},
		{ID: 5, Question: "Profil nonaktif", Answer: "Profil nonaktif.", Active: false, ReviewStatus: "published"},
	}
	samples := pickKnowledgeSamples(rows)
	if len(samples) != 1 || !strings.Contains(samples[0], rows[0].Answer) {
		t.Fatalf("unapproved or ineffective facts entered persona: %v", samples)
	}
}

func TestProductSpecificCorrectionDoesNotReplaceAnotherProductsGenericFAQ(t *testing.T) {
	db := workflowTestDB(t)
	old := models.Knowledge{AgentID: 1, SourceURL: "https://store.example/p/wa-blast", Question: "Harga produk ini?", Answer: "Rp75.000", Scope: "general", ReviewStatus: "published", Active: true}
	other := models.Knowledge{AgentID: 1, SourceURL: "https://store.example/p/kelas-laravel", Question: old.Question, Answer: "Rp179.000", Scope: "general", ReviewStatus: "published", Active: true}
	if err := db.Create(&old).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&other).Error; err != nil {
		t.Fatal(err)
	}
	draft := models.Knowledge{AgentID: 1, Source: "correction", SourceURL: "simulation://fixture", SupersedesID: old.ID, Question: old.Question, Answer: "Rp99.000", Scope: "general", ReviewStatus: "draft"}
	if err := db.Create(&draft).Error; err != nil {
		t.Fatal(err)
	}
	result := workflowRequest(t, ReviewKnowledge, map[string]any{"action": "publish", "scope": "general", "replace_ids": []uint{old.ID}}, gin.Params{{Key: "id", Value: "1"}, {Key: "kid", Value: strconv.FormatUint(uint64(draft.ID), 10)}})
	if result.Code != 200 {
		t.Fatalf("another product blocked correction: %d %s", result.Code, result.Body.String())
	}
	if err := db.First(&other, other.ID).Error; err != nil {
		t.Fatal(err)
	}
	if !other.Active || other.ReviewStatus != "published" {
		t.Fatal("another product was archived")
	}
}
