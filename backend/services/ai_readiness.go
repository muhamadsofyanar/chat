// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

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
	AnswerAt    time.Time `json:"answer_at"`
	HandoffAt   time.Time `json:"handoff_at"`
}

func recentSimulation(at, now time.Time) bool {
	return !at.IsZero() && !at.After(now) && now.Sub(at) < 30*24*time.Hour
}

func AIReadinessFingerprint(ctx context.Context, agent models.Agent) (string, error) {
	key, _, err := aiReadinessSnapshot(ctx, agent)
	return key, err
}

// Hash effective inputs in stable ID order, without embeddings, secrets in the
// response, or transient timestamps from reindexing. Batches bound memory on
// large imports. A disabled service has no effect until the owner enables it.
func aiReadinessSnapshot(ctx context.Context, agent models.Agent) (string, int, error) {
	return aiReadinessInputs(database.DB.WithContext(ctx), agent, activePreset())
}

func aiReadinessInputs(db *gorm.DB, agent models.Agent, p aiPreset) (string, int, error) {
	h := sha256.New()
	enc := json.NewEncoder(h)
	search := "keyword"
	if EmbeddingEnabled() {
		search = "hybrid:" + embSignature()
	}
	if err := enc.Encode([]any{"assistant-v3", agent.ID, agent.Name, agent.AIAccountRevision, agent.SystemPrompt, agent.Tone, agent.ResponseLength,
		agent.HandoffTriggers, agent.HandoffMessage, agent.HandoffAnswerFirst, agent.HandoffPauseMinutes,
		agent.OriginCityID, agent.OriginCityName, agent.DefaultWeightGram, agent.EnabledCouriers,
		p.Key, p.Model, sha256.Sum256([]byte(p.APIKey)), search}); err != nil {
		return "", 0, err
	}
	now := time.Now()
	scoped := func() *gorm.DB { return db.Where("agent_id = ?", agent.ID) }
	var kb []models.Knowledge
	err := scoped().Omit("Embedding", "EmbeddingModel", "UpdatedAt", "SourceExcerpt").
		Where("active = ? AND review_status = ?", true, "published").
		Where("(effective_from IS NULL OR effective_from <= ?) AND (effective_until IS NULL OR effective_until > ?)", now, now).
		FindInBatches(&kb, 64, func(_ *gorm.DB, _ int) error {
			for _, row := range kb {
				if err := enc.Encode([]any{"knowledge", row, row.ImagePath, row.ImageMime, row.SourceDocument}); err != nil {
					return err
				}
			}
			return nil
		}).Error
	if err != nil {
		return "", 0, err
	}
	var products []models.Product
	usable := 0
	err = scoped().Omit("Embedding", "EmbeddingModel", "UpdatedAt").FindInBatches(&products, 64, func(_ *gorm.DB, _ int) error {
		for _, p := range products {
			if err := enc.Encode([]any{"product", p, p.ImagePath, p.ImageMime}); err != nil {
				return err
			}
			if productHasInformation(p) {
				usable++
			}
		}
		return nil
	}).Error
	if err != nil {
		return "", 0, err
	}
	var forms []models.AIForm
	err = scoped().Omit("UpdatedAt").Where("enabled = ?", true).FindInBatches(&forms, 64, func(_ *gorm.DB, _ int) error {
		for _, form := range forms {
			if err := enc.Encode([]any{"service", form}); err != nil {
				return err
			}
		}
		return nil
	}).Error
	if err != nil {
		return "", 0, err
	}
	return fmt.Sprintf("%x", h.Sum(nil)), usable, nil
}

func productHasInformation(p models.Product) bool {
	if strings.TrimSpace(p.Name) == "" {
		return false
	}
	if strings.TrimSpace(p.Price+p.Description+p.Knowledge) != "" {
		return true
	}
	var fields []models.ProductDetail
	if json.Unmarshal([]byte(p.DetailsJSON), &fields) == nil {
		for _, field := range fields {
			if strings.TrimSpace(field.Label) != "" && strings.TrimSpace(field.Value) != "" {
				return true
			}
		}
	}
	return false
}

func CheckAIReadiness(ctx context.Context, agent models.Agent) (AIReadiness, error) {
	index, err := KnowledgeIndexStatus(ctx, agent.ID)
	if err != nil {
		return AIReadiness{}, err
	}
	fingerprint, products, err := aiReadinessSnapshot(ctx, agent)
	if err != nil {
		return AIReadiness{}, err
	}
	var proof aiSimulationProof
	var row models.AppSetting
	if err := database.DB.WithContext(ctx).Where("`key` = ?", fmt.Sprintf("ai_simulation_ready_%d", agent.ID)).First(&row).Error; err == nil {
		if json.Unmarshal([]byte(row.Value), &proof) != nil {
			proof = aiSimulationProof{}
		}
	} else if err != gorm.ErrRecordNotFound {
		return AIReadiness{}, err
	}
	now := time.Now()
	current := proof.Fingerprint == fingerprint
	profile := strings.TrimSpace(agent.Name) != "" && strings.TrimSpace(agent.SystemPrompt) != "" && strings.TrimSpace(agent.Tone) != ""
	profileDetail := "Simpan nama, instruksi, dan gaya bahasa."
	if len([]rune(agent.SystemPrompt)) > AssistantInstructionsLimit {
		profile = false
		profileDetail = "Ringkas instruksi menjadi maksimal 6.000 karakter."
	}
	var sources []string
	if products > 0 {
		sources = append(sources, fmt.Sprintf("%d produk", products))
	}
	if index.Available > 0 {
		sources = append(sources, fmt.Sprintf("%d pengetahuan aktif", index.Available))
	}
	if len(sources) == 0 {
		sources = append(sources, "Isi detail produk atau terbitkan pengetahuan.")
	}
	result := AIReadiness{Ready: true, Checks: []AIReadinessCheck{
		{"persona", "Profil asisten", profile, profileDetail, true},
		{"provider", "Penyedia AI", AIProviderConfigured(ActiveAIProvider()), "Simpan API key di AI & Model, lalu uji koneksi di Simulasi AI.", true},
		{"knowledge", "Sumber jawaban", index.Available > 0 || products > 0, strings.Join(sources, " · "), true},
		{"index", "Pencarian pengetahuan", index.Configured && index.Embedded == index.Available, fmt.Sprintf("%d dari %d bahan siap dicari.", index.Embedded, index.Available), index.Configured && index.Available > 0},
		{"answer_test", "Uji jawaban dan koneksi", current && recentSimulation(proof.AnswerAt, now), "Kirim pertanyaan bisnis di Simulasi, lalu periksa jawaban dan sumbernya.", true},
		{"handoff_test", "Uji pengalihan ke CS", current && recentSimulation(proof.HandoffAt, now), "Di Simulasi, coba permintaan berbicara dengan CS dan periksa hasil pengalihannya.", true},
	}}
	if !index.Configured {
		result.Checks[3].Detail = "Pencarian memakai kata kunci. Untuk mencari berdasarkan makna, buka AI & Model."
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
	preset := activePreset()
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
		if proof.Fingerprint != fingerprint {
			// A slow result from a previous number or an earlier catalog must not
			// replace the new assistant's completed checks.
			current, _, err := aiReadinessInputs(tx, agent, preset)
			if err != nil || current != fingerprint {
				return err
			}
			proof = aiSimulationProof{Fingerprint: fingerprint}
		}
		now := time.Now()
		if answer {
			proof.AnswerAt = now
		}
		if handoff {
			proof.HandoffAt = now
		}
		raw, err := json.Marshal(proof)
		if err != nil {
			return err
		}
		return tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "key"}}, DoUpdates: clause.AssignmentColumns([]string{"value"})}).Create(&models.AppSetting{Key: key, Value: string(raw)}).Error
	})
}
