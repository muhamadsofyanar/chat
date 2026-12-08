package services

import (
	"context"
	"testing"

	"github.com/cloudwego/eino/components/tool"
	"wa-assistant/backend/models"
)

func TestAgentKnowledgeSearchKeepsBreadthForPlanning(t *testing.T) {
	db := agenticTestDB(t)
	for _, k := range []models.Knowledge{
		{AgentID: 1, Question: "Produk kursus", Answer: "Kelas pemrograman web.", Active: true, ReviewStatus: "published", Scope: "general"},
		{AgentID: 1, Question: "Produk aplikasi", Answer: "Perangkat lunak pencatatan bisnis.", Active: true, ReviewStatus: "published", Scope: "general"},
		{AgentID: 1, Question: "Produk buku", Answer: "Panduan matematika terapan.", Active: true, ReviewStatus: "published", Scope: "general"},
	} {
		if err := db.Create(&k).Error; err != nil {
			t.Fatal(err)
		}
	}
	InvalidateKB(1)
	s := &agentTurnState{}
	tools, err := makeAgentTools(1, ChatOptions{DryRun: true}, s)
	if err != nil {
		t.Fatal(err)
	}
	for _, base := range tools {
		info, err := base.Info(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		if info.Name == "search_knowledge" {
			if _, err := base.(tool.InvokableTool).InvokableRun(context.Background(), `{"query":"produk"}`); err != nil {
				t.Fatal(err)
			}
			if len(s.knowledge) != 3 {
				t.Fatalf("planning results were limited like a short customer answer: sources=%d", len(s.knowledge))
			}
			return
		}
	}
	t.Fatal("search tool unavailable")
}

func TestKnowledgeConflictsCompareSameFactInsteadOfSharedTags(t *testing.T) {
	for _, tc := range []struct {
		name, qa, aa, qb, ab string
		want                 bool
	}{
		{"price_and_framework_version", "Berapa harga source code Wa Blast plus AI Assistant?", "Harga source code saat ini Rp199.000 dari harga normal Rp999.000.", "Apa itu Masterclass Laravel 12 di NgertiKode.id?", "Masterclass Laravel 12 adalah kelas belajar Laravel dengan membangun project aplikasi web nyata.", false},
		{"different_product_prices", "Berapa harga source code Wa Blast plus AI Assistant?", "Harga source code Rp199.000.", "Berapa harga untuk mengikuti Masterclass Laravel 12?", "Biaya kelas ini Rp179.000.", false},
		{"price_and_duration_same_product", "Berapa harga kaos polos?", "Harga kaos polos Rp75.000.", "Berapa lama pengiriman kaos polos?", "Pengiriman kaos polos membutuhkan 12 hari.", false},
		{"same_topic_conflicting_prices", "Harga kaos polos", "Harga kaos polos Rp75.000", "Berapa harga kaos polos", "Kaos polos seharga Rp99.000", true},
		{"price_without_currency_prefix", "Harga kaos polos", "Harga kaos polos 75.000", "Berapa harga kaos polos", "Kaos polos seharga Rp99.000", true},
		{"clock_conflict", "Jam buka toko", "Toko buka 08.00-17.00", "Jam buka toko", "Toko buka 09.00-18.00", true},
		{"different_model_versions", "Harga iPhone 15 Pro", "Harga Rp15.000.000", "Harga iPhone 16 Pro", "Harga Rp19.000.000", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			a := models.Knowledge{Question: tc.qa, Answer: tc.aa, Tags: "produk,harga,kursus,source code,NgertiKode,layanan", Scope: "general", SourceURL: "https://example.com/first"}
			b := models.Knowledge{Question: tc.qb, Answer: tc.ab, Tags: a.Tags, Scope: "general", SourceURL: "https://example.com/second"}
			if got := knowledgePairConflicts(a, b); got != tc.want {
				t.Fatalf("conflict=%t want=%t", got, tc.want)
			}
			if got := knowledgePairConflicts(b, a); got != tc.want {
				t.Fatalf("reversed conflict=%t want=%t", got, tc.want)
			}
		})
	}
}
