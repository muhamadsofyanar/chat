package handlers

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func TestNaturalFormChoosesMissingFieldAndPausesWithoutLosingData(t *testing.T) {
	db, form, session := serviceTestDB(t)
	result := applyAIFormExtraction(session, form, "Saya Rina, nanti dulu ya", services.ServiceExtraction{Fields: map[string]services.ServiceFieldValue{"name": {Value: "Rina", Evidence: "Saya Rina"}}, NextField: "schedule", Pause: true})
	db.First(&session, session.ID)
	if session.StepIndex != 2 || result.handled || !strings.Contains(result.context, `"pause_collection":true`) || !strings.Contains(result.context, `"name":"Rina"`) {
		t.Fatalf("pause/next field lost: %+v", result)
	}
	if strings.Contains(result.context, "_source_name") {
		t.Fatal("internal evidence metadata leaked into conversational data")
	}
	result = applyAIFormExtraction(session, form, "untuk 3 orang", services.ServiceExtraction{Fields: map[string]services.ServiceFieldValue{"quantity": {Value: "3"}}, NextField: "name"})
	db.First(&session, session.ID)
	if session.StepIndex != 2 {
		t.Fatal("already collected field requested again")
	}
	var data map[string]string
	json.Unmarshal([]byte(session.DataJSON), &data)
	if data["name"] != "Rina" || data["quantity"] != "3" {
		t.Fatal("conversation lost previously given fields")
	}
}

func TestNaturalFormStartRetainsCustomerHistoryAndUsesCheckedAIReply(t *testing.T) {
	db, form, _ := serviceTestDB(t)
	db.Model(&models.Agent{}).Where("id = ?", 1).Updates(map[string]any{"ai_enabled": true, "agentic_enabled": false})
	db.Create(&models.ChatHistory{AgentID: 1, Sender: "natural-customer", Message: "Nama saya Rina", Reply: "Untuk contoh saja, Andi datang Jumat."})
	db.Create(&models.ChatHistory{AgentID: 1, Sender: "other-customer", Message: "Nama saya Budi"})
	oldExtract, oldCompose := extractAIFormFields, composeAIFormReply
	t.Cleanup(func() { extractAIFormFields, composeAIFormReply = oldExtract, oldCompose })
	extractAIFormFields = func(_ context.Context, _ uint, _ string, _ []services.ServiceField, _ map[string]string, _, message string, contexts ...services.ServiceConversation) (services.ServiceExtraction, error) {
		history := strings.Join(contexts[0].CustomerMessages, " ")
		if !strings.Contains(history, "Rina") || strings.Contains(history, "Andi") || strings.Contains(history, "Budi") {
			t.Fatal("incorrect field evidence", history)
		}
		return services.ServiceExtraction{Fields: map[string]services.ServiceFieldValue{"name": {Value: "Rina", Evidence: "Nama saya Rina"}}, NextField: "schedule"}, nil
	}
	result := startAIForm(form, "natural-customer", "Saya mau lanjut booking")
	if result.context == "" || result.reply != "" {
		t.Fatal("form sent a static question instead of conversational state")
	}
	composeAIFormReply = func(_ uint, persona, _ string, _ string, _ []models.ChatHistory, options ...services.ChatOptions) (services.ChatResult, error) {
		if persona != "CS bernama Nia" || options[0].ServiceContext == "" || options[0].OperationalEvidence == "" {
			t.Fatal("persona or validation context missing")
		}
		return services.ChatResult{Reply: "Baik Rina, enaknya konsultasi kapan?", Trace: services.RetrievalTrace{ResponseValidated: true}}, nil
	}
	result = renderAIFormConversation(context.Background(), models.Agent{ID: 1, SystemPrompt: "CS bernama Nia"}, result, "Saya mau lanjut booking", nil, true, "")
	if result.reply != "Baik Rina, enaknya konsultasi kapan?" || !result.handled || result.handoff {
		t.Fatalf("unexpected render: %+v", result)
	}
	var count int64
	db.Model(&models.AIFormSubmission{}).Count(&count)
	if count != 0 {
		t.Fatal("form submitted without confirmation")
	}
}

func TestNaturalConfirmationDoesNotAcceptDoubtOrCorrections(t *testing.T) {
	for _, text := range []string{"iya sudah benar", "oke lanjut", "silakan diproses", "boleh lanjut ya", "Iya sudah benar, silakan diproses.", "Data sudah benar dan boleh lanjut", "Betul. Lanjutkan ya", "Konfirmasi pesanan", "Oke, konfirmasi data ya"} {
		if !isAIFormConfirmationMessage(text) {
			t.Errorf("natural confirmation rejected: %s", text)
		}
	}
	for _, text := range []string{"jangan diproses", "boleh lanjut?", "oke tapi alamatnya salah", "belum benar", "kalau lanjut biayanya berapa?", "Sudah benar, tapi jangan diproses", "Sudah benar kalau ongkirnya gratis", "Iya sudah benar, ganti jadi 3 orang", "Konfirmasi pesanan?", "Jangan konfirmasi pesanan", "Konfirmasi pesanan kalau diskon disetujui"} {
		if isAIFormConfirmationMessage(text) {
			t.Errorf("unsafe confirmation accepted: %s", text)
		}
	}
}

func TestNaturalFormMustShowSummaryAfterPauseBeforeAcceptingConfirmation(t *testing.T) {
	db, form, session := serviceTestDB(t)
	db.Model(&models.Agent{}).Where("id = ?", 1).Update("ai_enabled", true)
	result := applyAIFormExtraction(session, form, "Saya Rina, 3 orang besok jam 10. Tapi nanti dulu ya", services.ServiceExtraction{Fields: map[string]services.ServiceFieldValue{"name": {Value: "Rina"}, "quantity": {Value: "3"}, "schedule": {Value: "besok jam 10"}}, Pause: true})
	db.First(&session, session.ID)
	if session.Status != "collecting" || result.context == "" {
		t.Fatal("paused draft incorrectly marked ready for consent")
	}
	old := extractAIFormFields
	t.Cleanup(func() { extractAIFormFields = old })
	extractAIFormFields = func(context.Context, uint, string, []services.ServiceField, map[string]string, string, string, ...services.ServiceConversation) (services.ServiceExtraction, error) {
		return services.ServiceExtraction{}, nil
	}
	result = handleAIFormAnswer(session, "oke lanjut", "")
	if !strings.Contains(result.reply, "Sudah benar") {
		t.Fatalf("must show summary first: %+v", result)
	}
	var count int64
	db.Model(&models.AIFormSubmission{}).Count(&count)
	if count != 0 {
		t.Fatal("customer acknowledged a side conversation, not the unshown summary")
	}
	db.First(&session, session.ID)
	if session.Status != "confirming" {
		t.Fatal("summary must enter confirmation state")
	}
	handleAIFormAnswer(session, "iya sudah benar", "")
	db.Model(&models.AIFormSubmission{}).Count(&count)
	if count != 1 {
		t.Fatal("explicit confirmation should submit once")
	}
}
