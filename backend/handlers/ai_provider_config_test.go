package handlers

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"gorm.io/gorm"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func TestDeepSeekConfigEncryptsAndRejectsIncompleteActivation(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.AppSetting{}); err != nil {
		t.Fatal(err)
	}
	t.Setenv("DEEPSEEK_API_KEY", "")
	w := workflowRequest(t, SaveAPIConfig, map[string]string{"ai_provider": "deepseek"}, nil)
	if w.Code != 400 {
		t.Fatal("provider activated without a key")
	}
	w = workflowRequest(t, SaveAPIConfig, map[string]string{"ai_provider": "deepseek", "deepseek_api_key": "fixture-deepseek-key", "deepseek_model": "deepseek-flash"}, nil)
	if w.Code != 200 {
		t.Fatalf("save: %d %s", w.Code, w.Body.String())
	}
	var saved models.AppSetting
	db.First(&saved, "`key` = ?", "deepseek_api_key")
	if saved.Value == "fixture-deepseek-key" {
		t.Fatal("key persisted in plain text")
	}
	plain, err := services.DecryptSecret(saved.Value)
	if err != nil || plain != "fixture-deepseek-key" {
		t.Fatal("key cannot be recovered internally")
	}
	w = workflowRequest(t, GetAPIConfig, nil, nil)
	var body map[string]string
	if json.Unmarshal(w.Body.Bytes(), &body) != nil || !strings.Contains(body["deepseek_api_key"], "****") || strings.Contains(w.Body.String(), "fixture-deepseek-key") {
		t.Fatal("key exposed in settings response")
	}
	w = workflowRequest(t, SaveAPIConfig, map[string]string{"ai_provider": "deepseek", "deepseek_api_key": body["deepseek_api_key"], "deepseek_model": "deepseek-v4-pro"}, nil)
	if w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	db.First(&saved, "`key` = ?", "deepseek_api_key")
	if plain, _ := services.DecryptSecret(saved.Value); plain != "fixture-deepseek-key" {
		t.Fatal("masked key overwrote secret")
	}
	// Configuration changes are atomic when any write fails.
	if err := db.Callback().Update().Before("gorm:update").Register("fixture:reject-model", func(tx *gorm.DB) {
		if row, ok := tx.Statement.Dest.(*models.AppSetting); ok && row.Key == "deepseek_model" {
			tx.AddError(errors.New("fixture write failed"))
		}
	}); err != nil {
		t.Fatal(err)
	}
	w = workflowRequest(t, SaveAPIConfig, map[string]string{"ai_provider": "deepseek", "deepseek_api_key": "replacement-key", "deepseek_model": "deepseek-flash"}, nil)
	if w.Code != 500 {
		t.Fatal("failed write reported as saved")
	}
	db.First(&saved, "`key` = ?", "deepseek_api_key")
	if plain, _ := services.DecryptSecret(saved.Value); plain != "fixture-deepseek-key" {
		t.Fatal("partial configuration update")
	}
}

func TestEmbeddingConfigIsFixedAndIndependentOfCloudKeys(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.AppSetting{}); err != nil {
		t.Fatal(err)
	}
	db.Create(&models.AppSetting{Key: "embedding_model", Value: "old-cloud-model"})
	w := workflowRequest(t, SaveAPIConfig, map[string]string{"embedding_model": "another-cloud-model"}, nil)
	if w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	w = workflowRequest(t, GetAPIConfig, nil, nil)
	var config map[string]string
	if json.Unmarshal(w.Body.Bytes(), &config) != nil || config["embedding_model"] != "google/embeddinggemma-2" {
		t.Fatal("settings did not report the fixed model")
	}
	w = workflowRequest(t, ListEmbeddingModels, nil, nil)
	if w.Code != 200 || !strings.Contains(w.Body.String(), "google/embeddinggemma-2") {
		t.Fatal("local catalog unexpectedly required a cloud key")
	}
	w = workflowRequest(t, GetEmbeddingStatus, nil, nil)
	if w.Code != 200 || strings.Contains(w.Body.String(), "token") || strings.Contains(w.Body.String(), "127.0.0.1") {
		t.Fatal("runtime status contains private connection details")
	}
}
