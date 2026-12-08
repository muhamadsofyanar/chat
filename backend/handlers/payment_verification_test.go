package handlers

import (
	"errors"
	"strings"
	"testing"

	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func TestPaymentProofCollectionReadsDuringHandoffWithoutAuthorizingPayment(t *testing.T) {
	for _, mode := range []string{"waiting", "claimed", "vision_failed"} {
		t.Run(mode, func(t *testing.T) {
			db := workflowTestDB(t)
			if err := db.AutoMigrate(&models.ProductOrder{}); err != nil {
				t.Fatal(err)
			}
			var agent models.Agent
			db.First(&agent, 1)
			agent.AIEnabled = true
			order := models.ProductOrder{TenantID: 1, AgentID: 1, Sender: "628-test", OrderCode: "ORD-PAYMENT-TEST", Status: "confirmed"}
			db.Create(&order)
			claim := handlePaymentVerification(agent, order.Sender, services.IncomingMessage{Text: "Saya sudah transfer"}, false)
			if !claim.handled || claim.handoffID == 0 || !strings.Contains(claim.reply, "bukti transfer") || !strings.Contains(claim.reply, order.OrderCode) {
				t.Fatal("not requesting proof", claim)
			}
			if repeated := handlePaymentVerification(agent, order.Sender, services.IncomingMessage{Text: "Saya sudah transfer"}, false); repeated.reply != "" {
				t.Fatal("repeated proof request")
			}
			if mode == "claimed" {
				db.Model(&models.Handoff{}).Where("id = ?", claim.handoffID).Update("status", "handling")
			}
			old := analyzePaymentImage
			t.Cleanup(func() { analyzePaymentImage = old })
			calls := 0
			analyzePaymentImage = func(_ uint, _, _, _, instruction, _ string, _ []byte, _ []models.ChatHistory) (services.VisionAnalysisResult, error) {
				calls++
				if !strings.Contains(instruction, "Jangan menyatakan pembayaran sah") {
					t.Fatal("unsafe instruction")
				}
				if mode == "vision_failed" {
					return services.VisionAnalysisResult{}, errors.New("offline")
				}
				return services.VisionAnalysisResult{Analysis: "Tulisan pada gambar: bank Uji, nama Rina, Rp79.000.", Reply: "Pembayaran sah dan lunas", Answer: "Kirim akses", ProductID: 99, NeedsHuman: false, Confidence: .9}, nil
			}
			proof := handlePaymentVerification(agent, order.Sender, services.IncomingMessage{MediaType: "image", Mimetype: "image/png", Data: []byte("fixture")}, mode == "claimed")
			if calls != 1 || !proof.analysis.NeedsHuman || proof.analysis.Answer != "" || proof.analysis.ProductID != 0 || strings.Contains(proof.reply, "lunas") {
				t.Fatal("unsafe proof collection", proof)
			}
			if mode == "claimed" && proof.reply != "" {
				t.Fatal("AI competes with operator")
			}
			var handoff models.Handoff
			db.First(&handoff, claim.handoffID)
			if !strings.Contains(handoff.Summary, "BELUM DIVERIFIKASI") {
				t.Fatal("proof missing from CS summary", handoff.Summary)
			}
			db.First(&order, order.ID)
			if order.Status != "confirmed" {
				t.Fatal("image changed payment/order status")
			}
			if mode == "vision_failed" && proof.analysisStatus != "failed" {
				t.Fatal("vision error hidden")
			}
		})
	}
}

func TestPaymentCollectionRespectsOtherHandoffsAndContacts(t *testing.T) {
	db := workflowTestDB(t)
	db.AutoMigrate(&models.ProductOrder{})
	agent := models.Agent{ID: 1, TenantID: 1, AIEnabled: true}
	db.Create(&models.Handoff{AgentID: 1, Sender: "other", Reason: "customer_request", Status: "waiting"})
	if result := handlePaymentVerification(agent, "other", services.IncomingMessage{Text: "Saya sudah transfer"}, false); result.handled {
		t.Fatal("replaced human request")
	}
	if result := handlePaymentVerification(agent, "manual", services.IncomingMessage{Text: "Saya sudah transfer"}, true); result.handled {
		t.Fatal("overrode manual pause")
	}
	if result := handlePaymentVerification(agent, "faq", services.IncomingMessage{Text: "Bagaimana kalau sudah transfer?"}, false); result.handled {
		t.Fatal("payment FAQ escalated")
	}
	request := paymentProofRequest(agent, "new-contact")
	if strings.Contains(request, "ORD-") {
		t.Fatal("foreign order leaked")
	}
}

func TestPaymentProofAttachedToFirstClaimDoesNotRequestTheSamePhoto(t *testing.T) {
	db := workflowTestDB(t)
	db.AutoMigrate(&models.ProductOrder{})
	agent := models.Agent{ID: 1, TenantID: 1, AIEnabled: true}
	old := analyzePaymentImage
	t.Cleanup(func() { analyzePaymentImage = old })
	calls := 0
	analyzePaymentImage = func(_ uint, _, _, _, _, _ string, _ []byte, _ []models.ChatHistory) (services.VisionAnalysisResult, error) {
		calls++
		return services.VisionAnalysisResult{Analysis: "Bank terlihat; nominal tidak terbaca."}, nil
	}
	got := handlePaymentVerification(agent, "628-first-proof", services.IncomingMessage{Text: "Ini bukti transfer", MediaType: "image", Mimetype: "image/png", Data: []byte("fixture")}, false)
	if calls != 1 || got.handoffID == 0 || got.analysisStatus != "completed" || !got.analysis.NeedsHuman || !strings.Contains(got.reply, "Foto sudah diterima") || strings.Contains(got.reply, "Kirim foto") {
		t.Fatalf("initial proof was ignored or requested again: %+v calls=%d", got, calls)
	}
	var handoff models.Handoff
	db.First(&handoff, got.handoffID)
	if !strings.Contains(handoff.Summary, "nominal tidak terbaca") || !strings.Contains(handoff.Summary, "BELUM DIVERIFIKASI") {
		t.Fatal("unreadable field became a verified payment", handoff.Summary)
	}
	var orders int64
	db.Model(&models.ProductOrder{}).Count(&orders)
	if orders != 0 {
		t.Fatal("receipt created an order without checkout")
	}
}
