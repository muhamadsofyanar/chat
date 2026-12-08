// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

type AIReadinessCheck struct {
	Code     string `json:"code"`
	Label    string `json:"label"`
	Ready    bool   `json:"ready"`
	Detail   string `json:"detail"`
	Required bool   `json:"required"`
}
type AIReadiness struct {
	Ready  bool               `json:"ready"`
	Checks []AIReadinessCheck `json:"checks"`
}
type aiSimulationProof struct {
	Fingerprint string    `json:"fingerprint"`
	Answer      bool      `json:"answer"`
	Handoff     bool      `json:"handoff"`
	At          time.Time `json:"at"`
}

// Includes content, not only row count: changed facts, persona, key or model must
// be tested again. No secret or business content is returned to the browser.
func AIReadinessFingerprint(ctx context.Context, agent models.Agent) (string, error) {
	var facts []models.Knowledge
	err := database.DB.WithContext(ctx).Where("agent_id = ? AND active = ? AND review_status = ? AND (effective_from IS NULL OR effective_from <= ?) AND (effective_until IS NULL OR effective_until > ?)", agent.ID, true, "published", time.Now(), time.Now()).Order("id").Find(&facts).Error
	if err != nil {
		return "", err
	}
	p := activePreset()
	raw, err := json.Marshal([]any{agent.ID, agent.Name, agent.SystemPrompt, agent.Tone, agent.ResponseLength, agent.AgenticEnabled, p.Key, p.Model, fmt.Sprintf("%x", sha256.Sum256([]byte(p.APIKey))), facts})
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%x", sha256.Sum256(raw)), nil
}

func CheckAIReadiness(ctx context.Context, agent models.Agent) (AIReadiness, error) {
	index, err := KnowledgeIndexStatus(ctx, agent.ID)
	if err != nil {
		return AIReadiness{}, err
	}
	fingerprint, err := AIReadinessFingerprint(ctx, agent)
	if err != nil {
		return AIReadiness{}, err
	}
	var proof aiSimulationProof
	var row models.AppSetting
	if database.DB.WithContext(ctx).Where("`key` = ?", fmt.Sprintf("ai_simulation_ready_%d", agent.ID)).First(&row).Error == nil {
		_ = json.Unmarshal([]byte(row.Value), &proof)
	}
	current := proof.Fingerprint == fingerprint && time.Since(proof.At) < 30*24*time.Hour
	result := AIReadiness{Ready: true, Checks: []AIReadinessCheck{
		{"persona", "Identitas dan gaya bahasa", strings.TrimSpace(agent.SystemPrompt) != "" && strings.TrimSpace(agent.Tone) != "", "Simpan persona dan gaya bahasa asisten.", true},
		{"provider", "Penyedia AI", AIProviderConfigured(ActiveAIProvider()), "Simpan API key melalui Pengaturan AI. Koneksi dibuktikan saat simulasi berhasil.", true},
		{"knowledge", "Pengetahuan terbit", index.Available > 0, fmt.Sprintf("%d bahan aktif. Tinjau lalu terbitkan bahan yang akan dipakai AI.", index.Available), true},
		{"index", "Pencarian pengetahuan", index.Configured && index.Available > 0 && index.Embedded == index.Available, fmt.Sprintf("%d dari %d bahan terindeks untuk pencarian makna.", index.Embedded, index.Available), index.Configured},
		{"answer_test", "Uji jawaban dan koneksi", current && proof.Answer, "Kirim pertanyaan bisnis di Simulasi, lalu periksa jawaban dan sumbernya.", true},
		{"handoff_test", "Uji pengalihan ke CS", current && proof.Handoff, "Di Simulasi, coba permintaan berbicara dengan CS dan periksa hasil pengalihannya.", true},
	}}
	if !index.Configured {
		result.Checks[3].Detail = "Pencarian kata kunci tersedia. Aktifkan pencarian makna di Pengaturan AI untuk memahami variasi pertanyaan."
	}
	for _, check := range result.Checks {
		if check.Required && !check.Ready {
			result.Ready = false
		}
	}
	return result, nil
}

// Store only server-observed outcomes. A provider failure is not a handoff test.
func RecordAISimulationProof(ctx context.Context, agentID uint, fingerprint string, answer, handoff bool) error {
	if fingerprint == "" || (!answer && !handoff) {
		return nil
	}
	return database.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var agent models.Agent
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&agent, agentID).Error; err != nil {
			return err
		}
		key := fmt.Sprintf("ai_simulation_ready_%d", agentID)
		var row models.AppSetting
		var proof aiSimulationProof
		if err := tx.Where("`key` = ?", key).First(&row).Error; err == nil {
			_ = json.Unmarshal([]byte(row.Value), &proof)
		} else if err != gorm.ErrRecordNotFound {
			return err
		}
		if proof.Fingerprint != fingerprint || time.Since(proof.At) > 30*24*time.Hour {
			proof = aiSimulationProof{Fingerprint: fingerprint}
		}
		proof.Answer = proof.Answer || answer
		proof.Handoff = proof.Handoff || handoff
		proof.At = time.Now()
		raw, err := json.Marshal(proof)
		if err != nil {
			return err
		}
		return tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "key"}}, DoUpdates: clause.AssignmentColumns([]string{"value"})}).Create(&models.AppSetting{Key: key, Value: string(raw)}).Error
	})
}
