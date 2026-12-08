package services

import (
	"context"
	"strings"
	"sync/atomic"
	"testing"

	"wa-assistant/backend/models"
)

func TestKnowledgeEmbeddingKeepsProductContextAndCorrectionProvenance(t *testing.T) {
	db := agenticTestDB(t)
	useEmbeddingSignatureFixture(t, nil)
	rows := []models.Knowledge{
		{ID: 1, AgentID: 1, SourceURL: "https://store.example/p/paket-alpha?tracking=PRIVATE#PRIVATE", Question: "Harga lama", Answer: "ARCHIVED_FACT", ReviewStatus: "archived"},
		{ID: 2, AgentID: 1, SourceURL: "simulation://reviewed", SupersedesID: 1, Question: "Berapa harga produk ini?", Answer: "Rp99.000", Active: true, ReviewStatus: "published"},
		{ID: 3, AgentID: 1, SourceURL: "https://store.example/p/paket-beta", Question: "Berapa harga produk ini?", Answer: "Rp99.000", Active: true, ReviewStatus: "published"},
	}
	if err := db.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	for i := 1; i < len(rows); i++ {
		IndexKnowledge(&rows[i])
	}
	items, err := LoadKnowledgeForContext(context.Background(), 1)
	if err != nil || len(items) != 2 {
		t.Fatalf("wrong published snapshot: len=%d err=%v", len(items), err)
	}
	for _, item := range items {
		text := knowledgeText(&item.K)
		want := "paket alpha"
		if item.K.ID == 3 {
			want = "paket beta"
		}
		if !strings.Contains(text, want) || !strings.Contains(text, item.K.Answer) || strings.Contains(text, "PRIVATE") || strings.Contains(text, "ARCHIVED_FACT") || strings.Contains(text, "simulation://") {
			t.Fatalf("generic FAQ lost product identity or leaked unrelated source content: %q", text)
		}
		if item.K.EmbeddingModel == "fixture-model-a" || item.K.EmbeddingModel != knowledgeEmbeddingSignature(item.K, "fixture-model-a") {
			t.Fatal("context-free or mislabeled vector accepted as the current index")
		}
	}
	if rows[1].SourceURL != "simulation://reviewed" || rows[1].EmbeddingModel == rows[2].EmbeddingModel {
		t.Fatal("correction provenance or product identity was lost")
	}
	state, err := KnowledgeIndexStatus(context.Background(), 1)
	if err != nil || state.Embedded != 2 || state.Status != "ready" {
		t.Fatalf("contextual index not ready: %+v %v", state, err)
	}
	for _, stale := range []string{"fixture-model-a", knowledgeEmbeddingSignature(rows[1], "fixture-model-b"), rows[2].EmbeddingModel} {
		item := items[0]
		item.K.EmbeddingModel = stale
		got, mode, _ := selectKnowledgeWithLimit(context.Background(), "administrasi pendaftaran", []KBItem{item}, 5)
		if len(got) != 0 || mode != "none" {
			t.Fatal("old document format, foreign model, or foreign product vector entered retrieval")
		}
		got, mode, _ = selectKnowledgeWithLimit(context.Background(), "harga paket alpha", []KBItem{item}, 5)
		if len(got) != 1 || mode != "keyword" {
			t.Fatal("keyword fallback lost while the contextual index is stale")
		}
	}
}

func TestKnowledgeEmbeddingRejectsConcurrentProductContextChange(t *testing.T) {
	for _, column := range []string{"source_url", "supersedes_id"} {
		t.Run(column, func(t *testing.T) {
			db := agenticTestDB(t)
			k := models.Knowledge{AgentID: 1, SourceURL: "https://store.example/p/paket-alpha", Question: "Berapa harga produk ini?", Answer: "Rp99.000", Active: true, ReviewStatus: "published"}
			if err := db.Create(&k).Error; err != nil {
				t.Fatal(err)
			}
			useEmbeddingSignatureFixture(t, func() {
				var value any = "https://store.example/p/paket-beta"
				if column == "supersedes_id" {
					value = uint(99)
				}
				if err := db.Model(&models.Knowledge{}).Where("id = ?", k.ID).UpdateColumn(column, value).Error; err != nil {
					t.Error(err)
				}
			})
			IndexKnowledge(&k)
			var current models.Knowledge
			if err := db.First(&current, k.ID).Error; err != nil {
				t.Fatal(err)
			}
			if current.Embedding != "" || k.Embedding != "" {
				t.Fatal("index for the previous product context was committed")
			}
		})
	}
}

func TestKnowledgeBackfillUpgradesContextOnce(t *testing.T) {
	db := productConsistencyTestDB(t)
	rows := []models.Knowledge{
		{ID: 1, AgentID: 1, SourceURL: "https://store.example/p/paket-alpha", Question: "Berapa harga?", Answer: "Rp99.000", Active: true, ReviewStatus: "published", Embedding: "[1,0]", EmbeddingModel: "fixture-model-a"},
		{ID: 2, AgentID: 1, SourceURL: "https://store.example/p/paket-alpha", Question: "Draf", ReviewStatus: "draft"},
		{ID: 3, AgentID: 1, SourceURL: "simulation://reviewed", SupersedesID: 1, Question: "Bagaimana aksesnya?", Answer: "Tanpa batas waktu", Active: true, ReviewStatus: "published", Embedding: "[1,0]", EmbeddingModel: "fixture-model-a"},
	}
	if err := db.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	var calls atomic.Int32
	useEmbeddingSignatureFixture(t, func() { calls.Add(1) })
	BackfillEmbeddings()
	BackfillEmbeddings()
	state, err := KnowledgeIndexStatus(context.Background(), 1)
	if err != nil || state.Embedded != 2 || state.Available != 2 || calls.Load() != 2 {
		t.Fatalf("backfill failed or repeated an already current contextual index: state=%+v calls=%d err=%v", state, calls.Load(), err)
	}
}
