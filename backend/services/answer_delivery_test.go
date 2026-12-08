package services

import (
	"context"
	"testing"
	"time"

	"wa-assistant/backend/models"
)

func TestAnswerDeliveryBindsFactsAndRecipients(t *testing.T) {
	for _, change := range []string{"unchanged", "deleted", "unpublished", "expired", "edited", "product", "order", "comparison", "agent", "sender", "reply"} {
		t.Run(change, func(t *testing.T) {
			db := agenticTestDB(t)
			if err := db.AutoMigrate(&models.Product{}); err != nil {
				t.Fatal(err)
			}
			k := models.Knowledge{AgentID: 1, Question: "Retur Tas Nusa?", Answer: "Retur maksimal tujuh hari.", Active: true, ReviewStatus: "published", Scope: "general"}
			comparison := models.Knowledge{AgentID: 1, Question: "Syarat Tas Nusa", Answer: "Label wajib terpasang.", Active: true, ReviewStatus: "published", Scope: "general"}
			p := models.Product{AgentID: 1, Name: "Tas Nusa", Price: "Rp75.000"}
			o := models.ProductOrder{AgentID: 1, Sender: "customer", OrderCode: "TEST", Status: "pending"}
			for _, row := range []any{&k, &comparison, &p, &o} {
				if err := db.Create(row).Error; err != nil {
					t.Fatal(err)
				}
			}
			s := agentTurnState{productFacts: map[uint]models.Product{p.ID: p}, orderFacts: map[uint]models.ProductOrder{o.ID: o}, approved: &checkedAgentAnswer{comparison: []models.Knowledge{comparison}}}
			r := ChatResult{knowledgeSnapshot: []models.Knowledge{k}}
			s.attachDeliveryEvidence(&r)
			const text = "Retur maksimal tujuh hari dengan label terpasang."
			raw := r.DeliveryEvidenceJSON(1, "customer", text)
			if err := ValidateAnswerDelivery(context.Background(), 1, "customer", text, raw); err != nil {
				t.Fatal("unchanged evidence rejected", err)
			}
			agent, sender, reply := uint(1), "customer", text
			var err error
			switch change {
			case "deleted":
				err = db.Delete(&k).Error
			case "unpublished":
				err = db.Model(&k).Update("review_status", "archived").Error
			case "expired":
				err = db.Model(&k).Update("effective_until", time.Now().Add(-time.Minute)).Error
			case "edited":
				err = db.Model(&k).UpdateColumn("answer", "Retur maksimal satu hari.").Error
			case "product":
				err = db.Model(&p).UpdateColumn("price", "Rp99.000").Error
			case "order":
				err = db.Model(&o).UpdateColumn("status", "paid").Error
			case "comparison":
				err = db.Model(&comparison).UpdateColumn("answer", "Retur tidak diperbolehkan.").Error
			case "agent":
				agent = 2
			case "sender":
				sender = "other-customer"
			case "reply":
				reply = "Retur tanpa syarat."
			}
			if err != nil {
				t.Fatal(err)
			}
			err = ValidateAnswerDelivery(context.Background(), agent, sender, reply, raw)
			if (err == nil) != (change == "unchanged") {
				t.Fatalf("change=%s delivery validation=%v", change, err)
			}
			if change == "product" || change == "order" || change == "comparison" {
				if r.KnowledgeIssue(context.Background(), 1) == "" {
					t.Fatal("final send guard lost evidence changes")
				}
			}
		})
	}
}

func TestAnswerDeliveryRejectsMissingEnvelopeAndKeepsFactFreeAnswer(t *testing.T) {
	for _, raw := range []string{"", "{}", `{"version":1,"agent_id":1,"sender":"customer","refs":null}`} {
		if ValidateAnswerDelivery(context.Background(), 1, "customer", "Halo", raw) == nil {
			t.Fatal("missing evidence accepted")
		}
	}
	r := ChatResult{}
	if err := ValidateAnswerDelivery(context.Background(), 1, "customer", "Halo", r.DeliveryEvidenceJSON(1, "customer", "Halo")); err != nil {
		t.Fatal(err)
	}
}
