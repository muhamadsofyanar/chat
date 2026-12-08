package handlers

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// Pemilihan bahan untuk persona: utamakan yang sudah terbit, dahulukan pertanyaan identitas,
// lewati bahan arsip, dan batasi jumlah contoh.
func TestPickKnowledgeSamplesPrefersPublishedIdentityMaterial(t *testing.T) {
	rows := []models.Knowledge{
		{ID: 1, Question: "Bagaimana cara pembayaran?", Answer: strings.Repeat("a", 400), ReviewStatus: "draft"},
		{ID: 2, Question: "Apa itu Toko Kami?", Answer: "Toko Kami menjual perlengkapan berkebun.", ReviewStatus: "published", Active: true},
		{ID: 3, Question: "Berapa ongkir ke luar kota?", Answer: strings.Repeat("b", 900), ReviewStatus: "published", Active: true},
		{ID: 4, Question: "Catatan lama", Answer: "Tidak dipakai lagi.", ReviewStatus: "archived"},
		{ID: 5, Question: "Kosong", Answer: "", ReviewStatus: "published", Active: true},
		{ID: 6, Question: "Apakah ada garansi?", Answer: "Garansi 30 hari.", ReviewStatus: "draft"},
	}
	samples := pickKnowledgeSamples(rows)
	if len(samples) != 2 {
		t.Fatalf("jumlah contoh %d, ingin 2", len(samples))
	}
	if !strings.Contains(samples[0], "Apa itu Toko Kami?") {
		t.Fatalf("pertanyaan identitas tidak didahulukan: %s", samples[0])
	}
	gabung := strings.Join(samples, "\n")
	for _, teks := range []string{"aph", "Tidak dipakai lagi", "Kosong"} {
		if strings.Contains(gabung, teks) {
			t.Fatalf("bahan arsip/kosong ikut dipakai: %s", teks)
		}
	}
	if strings.Contains(gabung, "Bagaimana cara pembayaran?") || !strings.Contains(gabung, "Berapa ongkir ke luar kota?") {
		t.Fatal("bahan terbit tidak lengkap atau draf ikut terpilih")
	}
}

func TestPickKnowledgeSamplesTruncatesLongAnswers(t *testing.T) {
	rows := []models.Knowledge{{ID: 1, Question: "Apa itu Toko Kami?", Answer: strings.Repeat("x", 5000), ReviewStatus: "published", Active: true}}
	samples := pickKnowledgeSamples(rows)
	if len(samples) != 1 {
		t.Fatalf("contoh %d, ingin 1", len(samples))
	}
	if n := len([]rune(samples[0])); n > 1500 {
		t.Fatalf("contoh terlalu panjang: %d rune", n)
	}
}

// Defaults work before knowledge/provider setup and never replace the saved prompt.
func TestRegeneratePersonaPreviewsDefaultsWithoutBusinessMaterial(t *testing.T) {
	db := workflowTestDB(t)
	const original = "Nama CS kamu Nia. Arahan khusus yang sudah disimpan."
	if err := db.Model(&models.Agent{}).Where("id = ?", 1).Update("system_prompt", original).Error; err != nil {
		t.Fatal(err)
	}
	w := workflowRequest(t, RegeneratePersona, nil, gin.Params{{Key: "id", Value: "1"}})
	if w.Code != 200 {
		t.Fatalf("status=%d body=%s", w.Code, w.Body)
	}
	var preview struct {
		SystemPrompt string `json:"system_prompt"`
		Source       string `json:"source"`
		Preview      bool   `json:"preview"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &preview); err != nil {
		t.Fatal(err)
	}
	if preview.SystemPrompt != services.DefaultAssistantInstructions || preview.Source != "defaults" || !preview.Preview {
		t.Fatalf("invalid preview: %+v", preview)
	}
	var agent models.Agent
	if err := db.First(&agent, 1).Error; err != nil {
		t.Fatal(err)
	}
	if agent.SystemPrompt != original {
		t.Fatal("preview overwrote saved instructions")
	}

	// Editing the generated text uses the normal Save endpoint and round-trips exactly.
	edited := preview.SystemPrompt + "\nSapa pelanggan dengan Kak."
	w = workflowRequest(t, UpdateAgent, map[string]any{"name": "Maya", "system_prompt": edited}, gin.Params{{Key: "id", Value: "1"}})
	if w.Code != 200 {
		t.Fatalf("save status=%d body=%s", w.Code, w.Body)
	}
	if err := db.First(&agent, 1).Error; err != nil {
		t.Fatal(err)
	}
	if agent.SystemPrompt != edited || agent.Name != "Maya" || agent.AIEnabled {
		t.Fatal("edited instructions/name did not round-trip or AI enabled without testing")
	}
}

func TestRegeneratePersonaCannotAccessAnotherWorkspace(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.Create(&models.Agent{ID: 2, TenantID: 2, Name: "Other workspace"}).Error; err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"2", "999"} {
		w := workflowRequest(t, RegeneratePersona, nil, gin.Params{{Key: "id", Value: id}})
		if w.Code != 404 {
			t.Fatalf("agent %s status=%d", id, w.Code)
		}
	}
}
