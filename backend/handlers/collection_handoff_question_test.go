package handlers

import (
	"context"
	"strings"
	"testing"

	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func TestCollectionHandoffPreservesSideQuestionAndRequiresQueue(t *testing.T) {
	for _, kind := range []string{"product", "form"} {
		t.Run(kind, func(t *testing.T) {
			db, product, checkout := naturalCheckoutTestDB(t)
			var form models.AIForm
			var session models.AIFormSession
			if err := db.First(&form).Error; err != nil {
				t.Fatal(err)
			}
			if err := db.First(&session).Error; err != nil {
				t.Fatal(err)
			}
			question := "Apakah materi termasuk? Saya juga ingin dibantu rekan CS."
			extraction := services.ServiceExtraction{Question: "Apakah materi termasuk?", Handoff: true, Pause: true}
			var result aiFormRuntimeResult
			if kind == "product" {
				got := applyProductCheckoutExtraction(checkout, product, extraction)
				if got.handled || got.handoff || !got.requiredHandoff || got.aiContext == "" {
					t.Fatalf("mixed question discarded: %+v", got)
				}
				result = aiFormRuntimeResult{context: got.aiContext, requiredHandoff: got.requiredHandoff}
			} else {
				result = applyAIFormExtraction(session, form, question, extraction)
				if result.handled || result.handoff || !result.requiredHandoff || result.context == "" {
					t.Fatalf("mixed question discarded: %+v", result)
				}
			}
			if !strings.Contains(result.context, `"pause_collection":true`) {
				t.Fatal("collection continues during CS request")
			}
			old := composeAIFormReply
			t.Cleanup(func() { composeAIFormReply = old })
			called := false
			composeAIFormReply = func(_ uint, _, _, message string, _ []models.ChatHistory, options ...services.ChatOptions) (services.ChatResult, error) {
				called = true
				opt := options[0]
				if !opt.RequiredHandoff || message != question || !opt.DryRun {
					t.Fatal("handoff requirement or full question lost in renderer")
				}
				return services.ChatResult{Escalate: true, HandoffReason: "customer_request"}, nil
			}
			renderAIFormConversation(context.Background(), models.Agent{ID: 1}, result, question, nil, true, "fixture")
			if !called {
				t.Fatal("side question never reaches the checked agent")
			}
			var orders, submissions int64
			db.Model(&models.ProductOrder{}).Count(&orders)
			db.Model(&models.AIFormSubmission{}).Count(&submissions)
			if orders != 0 || submissions != 0 {
				t.Fatal("handoff created a transaction without confirmation")
			}
		})
	}
}
