package services

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"gorm.io/gorm"
	"wa-assistant/backend/models"
)

func imageTestFile(t *testing.T) string {
	t.Helper()
	im := image.NewRGBA(image.Rect(0, 0, 3, 3))
	im.Set(1, 1, color.RGBA{R: 120, G: 50, B: 200, A: 255})
	var buf bytes.Buffer
	if err := png.Encode(&buf, im); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "preview.png")
	if err := os.WriteFile(path, buf.Bytes(), 0600); err != nil {
		t.Fatal(err)
	}
	return path
}

func imageKnowledgeFixture(t *testing.T) (*gorm.DB, models.Knowledge, *agentImageAttachment) {
	t.Helper()
	db := agenticTestDB(t)
	k := models.Knowledge{AgentID: 1, Question: "Pratinjau Kalender Awan", Answer: "Kalender Awan adalah template digital. Gambar terlampir adalah contoh tampilan kalender.", Active: true, ReviewStatus: "published", ImagePath: imageTestFile(t), ImageMime: "image/png"}
	if err := db.Create(&k).Error; err != nil {
		t.Fatal(err)
	}
	s := &agentTurnState{}
	attachment, issue := s.selectAnswerImage(1, &answerImageSelection{Source: "knowledge", SourceID: k.ID}, []models.Knowledge{k})
	if issue != "" || attachment == nil {
		t.Fatal("valid selection rejected", issue)
	}
	return db, k, attachment
}

func TestAgentImageSelectionBindsOnlyReadSourceAndReachesReviewer(t *testing.T) {
	_, k, _ := imageKnowledgeFixture(t)
	s := &agentTurnState{knowledge: []models.Knowledge{k}, userMessage: "Boleh lihat tampilan Kalender Awan?", policy: responsePolicyForLength(selectAIResponsePolicy("pratinjau?", "", "", 1), "balanced", "pratinjau?")}
	called := false
	s.reviewAnswer = func(ctx context.Context, _, _, evidence string) (answerEvidenceReview, error) {
		called = true
		metadata, _ := ctx.Value(answerImageKey{}).(map[string]any)
		if metadata["source_title"] != k.Question || metadata["prepared_for_this_answer"] != true || !strings.Contains(evidence, "lampiran gambar yang tersedia") {
			t.Fatal("reviewer did not receive image and source together")
		}
		return answerEvidenceReview{Supported: true}, nil
	}
	in := answerCheckInput{Answer: "Ini contoh tampilan Kalender Awan, Kak.", Kind: "answer", SourceIDs: []uint{k.ID}, Image: &answerImageSelection{Source: "knowledge", SourceID: k.ID}}
	if got := s.checkAnswer(context.Background(), 1, in); !got.Approved || !called || s.approved.image == nil {
		t.Fatal("approved image lost", got)
	}
	if s.approved.image.Digest == "" || s.approved.image.Path != k.ImagePath {
		t.Fatal("image revision is not bound")
	}
	for _, choice := range []answerImageSelection{{Source: "knowledge", SourceID: k.ID + 100}, {Source: "product", SourceID: k.ID}, {Source: "https://external.example/image", SourceID: k.ID}} {
		if _, issue := s.selectAnswerImage(1, &choice, []models.Knowledge{k}); issue != "image_source_unavailable" {
			t.Fatal("invented or unread source accepted", choice, issue)
		}
	}
	if _, issue := s.selectAnswerImage(1, in.Image, nil); issue != "image_source_unavailable" {
		t.Fatal("unselected knowledge accepted")
	}
}

func TestAgentImageRejectsWithdrawnChangedForeignAndMissingFiles(t *testing.T) {
	for _, tc := range []struct {
		name   string
		mutate func(*gorm.DB, *models.Knowledge)
		want   string
	}{
		{"draft", func(db *gorm.DB, k *models.Knowledge) { db.Model(k).UpdateColumn("review_status", "draft") }, "image_source_unavailable"},
		{"archived", func(db *gorm.DB, k *models.Knowledge) { db.Model(k).UpdateColumn("active", false) }, "image_source_unavailable"},
		{"expired", func(db *gorm.DB, k *models.Knowledge) {
			db.Model(k).UpdateColumn("effective_until", time.Now().Add(-time.Minute))
		}, "image_source_unavailable"},
		{"foreign", func(db *gorm.DB, k *models.Knowledge) { db.Model(k).UpdateColumn("agent_id", 2) }, "image_source_unavailable"},
		{"revision", func(db *gorm.DB, k *models.Knowledge) {
			db.Model(k).UpdateColumn("updated_at", k.UpdatedAt.Add(time.Second))
		}, "image_source_changed"},
		{"missing_file", func(_ *gorm.DB, k *models.Knowledge) { _ = os.Remove(k.ImagePath) }, "image_source_unavailable"},
		{"wrong_mime", func(_ *gorm.DB, k *models.Knowledge) { _ = os.WriteFile(k.ImagePath, []byte("not an image"), 0600) }, "image_source_unavailable"},
		{"changed_bytes", func(_ *gorm.DB, k *models.Knowledge) {
			raw, _ := os.ReadFile(k.ImagePath)
			_ = os.WriteFile(k.ImagePath, append(raw, byte(1)), 0600)
		}, "image_source_changed"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db, k, attachment := imageKnowledgeFixture(t)
			if got := attachment.currentIssue(context.Background(), 1); got != "" {
				t.Fatal(got)
			}
			tc.mutate(db, &k)
			if got := attachment.currentIssue(context.Background(), 1); got != tc.want {
				t.Fatalf("got %s want %s", got, tc.want)
			}
		})
	}
}

func TestAgentImageProductAndRetryUseSameSourceBytes(t *testing.T) {
	db := agenticTestDB(t)
	if err := db.AutoMigrate(&models.Product{}); err != nil {
		t.Fatal(err)
	}
	p := models.Product{AgentID: 1, Name: "Aplikasi Uji", ProductType: "digital", ImagePath: imageTestFile(t), ImageMime: "image/png"}
	if err := db.Create(&p).Error; err != nil {
		t.Fatal(err)
	}
	s := &agentTurnState{productFacts: map[uint]models.Product{p.ID: p}}
	a, issue := s.selectAnswerImage(1, &answerImageSelection{Source: "product", SourceID: p.ID}, nil)
	if issue != "" {
		t.Fatal(issue)
	}
	r := ChatResult{imageSnapshot: a}
	data, _ := os.ReadFile(p.ImagePath)
	if err := ValidateAIImageRetry(context.Background(), 1, r.ImageSnapshotJSON(), data); err != nil {
		t.Fatal(err)
	}
	if err := ValidateAIImageRetry(context.Background(), 2, r.ImageSnapshotJSON(), data); err == nil {
		t.Fatal("foreign agent can retry")
	}
	if err := ValidateAIImageRetry(context.Background(), 1, r.ImageSnapshotJSON(), append(data, byte(0))); err == nil {
		t.Fatal("changed copy can retry")
	}
	db.Delete(&p)
	if err := ValidateAIImageRetry(context.Background(), 1, r.ImageSnapshotJSON(), data); err == nil {
		t.Fatal("deleted product can retry")
	}
}

func TestAgenticImageIsExplicitAndDeliveredContextOmitsPrivateData(t *testing.T) {
	_, k, attachment := imageKnowledgeFixture(t)
	got := createChatResult(1, "Ini gambar Kalender Awan.", "fixture", false, []models.Knowledge{k}, "", "gambar dong", nil, RetrievalTrace{RetrievalMode: "agentic"})
	if got.AttachmentPath != "" {
		t.Fatal("image keyword bypassed semantic selection")
	}
	raw, _ := json.Marshal(attachment)
	row := models.ChatHistory{Reply: "Ini contohnya.", MediaType: "image", AIImageJSON: string(raw), DeliveryStatus: "sent"}
	text := ContextReplyText(row)
	if !strings.Contains(text, "Gambar sudah dikirim") || !strings.Contains(text, k.Question) || strings.Contains(text, k.ImagePath) || strings.Contains(text, attachment.Digest) {
		t.Fatal("delivered image context missing or exposes private data")
	}
	for _, status := range []string{"failed_send", "pending_retry"} {
		row.DeliveryStatus = status
		if text := ContextReplyText(row); text != "" {
			t.Fatal("unsent image appeared delivered", text)
		}
	}
}
