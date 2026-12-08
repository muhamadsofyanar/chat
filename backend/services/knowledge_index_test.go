package services

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"
	"wa-assistant/backend/models"
)

func TestKnowledgeReindexStatusScopeAndSingleJob(t *testing.T) {
	db := agenticTestDB(t)
	expired := time.Now().Add(-time.Hour)
	rows := []models.Knowledge{
		{ID: 1, AgentID: 1, Question: "Aktif", Answer: "Jawaban", Active: true, ReviewStatus: "published"},
		{ID: 2, AgentID: 1, Question: "Draf", Active: true, ReviewStatus: "draft"},
		{ID: 3, AgentID: 2, Question: "Akun lain", Active: true, ReviewStatus: "published"},
		{ID: 4, AgentID: 1, Question: "Kedaluwarsa", Active: true, ReviewStatus: "published", EffectiveUntil: &expired},
		{ID: 5, AgentID: 1, Question: "Indeks lama", Answer: "Jawaban lain", Active: true, ReviewStatus: "published", Embedding: "[1,0]", EmbeddingModel: "old-model"},
	}
	if err := db.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	InvalidateKB(1)
	started, release := make(chan struct{}), make(chan struct{})
	var releaseOnce, startedOnce sync.Once
	var calls atomic.Int32
	useEmbeddingSignatureFixture(t, func() { calls.Add(1); startedOnce.Do(func() { close(started) }); <-release })
	t.Cleanup(func() { releaseOnce.Do(func() { close(release) }) })
	state, err := KnowledgeIndexStatus(context.Background(), 1)
	if err != nil || state.Available != 2 || state.Embedded != 0 || state.Status != "partial" {
		t.Fatalf("incorrect initial status: %+v %v", state, err)
	}
	if err := StartKnowledgeReindex(1); err != nil {
		t.Fatal(err)
	}
	select {
	case <-started:
	case <-time.After(2 * time.Second):
		t.Fatal("job did not start")
	}
	if err := StartKnowledgeReindex(1); err != nil {
		t.Fatal(err)
	}
	state, _ = KnowledgeIndexStatus(context.Background(), 1)
	if !state.Running {
		t.Fatal("running index not reported")
	}
	releaseOnce.Do(func() { close(release) })
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		state, err = KnowledgeIndexStatus(context.Background(), 1)
		if err == nil && !state.Running {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if err != nil || state.Running || state.Status != "ready" || state.Embedded != 2 || state.Error != "" || calls.Load() != 2 {
		t.Fatalf("rebuild not complete/scoped: %+v calls=%d err=%v", state, calls.Load(), err)
	}
	var excluded int64
	if err := db.Model(&models.Knowledge{}).Where("id IN ? AND embedding <> ''", []uint{2, 3, 4}).Count(&excluded).Error; err != nil {
		t.Fatal(err)
	}
	if excluded != 0 {
		t.Fatal("unpublished/expired/foreign row indexed")
	}
}

func TestKnowledgeReindexCannotPretendEmbeddingIsConfigured(t *testing.T) {
	agenticTestDB(t)
	embMu.Lock()
	old := embEnabled
	embEnabled = false
	embMu.Unlock()
	t.Cleanup(func() { embMu.Lock(); embEnabled = old; embMu.Unlock() })
	InvalidateKB(1)
	state, err := KnowledgeIndexStatus(context.Background(), 1)
	if err != nil || state.Configured || state.Status != "unconfigured" {
		t.Fatalf("misleading status: %+v %v", state, err)
	}
	if StartKnowledgeReindex(1) == nil {
		t.Fatal("missing provider accepted")
	}
}
