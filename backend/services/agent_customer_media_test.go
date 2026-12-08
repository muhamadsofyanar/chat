package services

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"wa-assistant/backend/models"
)

func TestCustomerAttachmentScopeAndFreshness(t *testing.T) {
	db := agenticTestDB(t)
	now := time.Now()
	rows := []models.ChatHistory{
		{AgentID: 1, Sender: "a", Message: "[dokumen]", MediaType: "document", FileName: "pesanan.csv", MediaText: "Nama,Jumlah\nRina,3", MediaReadStatus: "completed", CreatedAt: now},
		{AgentID: 2, Sender: "a", Message: "[dokumen]", MediaText: "foreign account", MediaReadStatus: "completed", CreatedAt: now},
		{AgentID: 1, Sender: "b", Message: "[dokumen]", MediaText: "foreign customer", MediaReadStatus: "completed", CreatedAt: now},
		{AgentID: 1, Sender: "a", Message: "[dokumen]", MediaText: "revoked content", MediaReadStatus: "completed", Revoked: true, CreatedAt: now},
		{AgentID: 1, Sender: "a", Reply: "outgoing", MediaText: "outgoing content", MediaReadStatus: "completed", CreatedAt: now},
	}
	if err := db.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	s := &agentTurnState{}
	for _, id := range []uint{rows[1].ID, rows[2].ID, rows[3].ID, rows[4].ID} {
		result, err := s.readCustomerAttachment(context.Background(), 1, ChatOptions{Sender: "a"}, agentToolInput{MessageID: id})
		if err != nil || result.Data != nil || len(s.customerMediaFacts) != 0 {
			t.Fatal("cross-scope attachment read", id, result, err)
		}
	}
	result, err := s.readCustomerAttachment(context.Background(), 1, ChatOptions{Sender: "a"}, agentToolInput{})
	if err != nil || result.Data == nil || !strings.Contains(s.customerMediaEvidence(), "Rina,3") || strings.Contains(s.businessEvidence, "Rina") {
		t.Fatal(result, err)
	}
	if issue := customerMediaIssue(context.Background(), 1, s.customerMediaFacts); issue != "" {
		t.Fatal(issue)
	}
	db.Model(&models.ChatHistory{}).Where("id = ?", rows[0].ID).Update("revoked", true)
	response := ChatResult{customerMediaSnapshot: s.customerMediaFacts}
	if issue := response.KnowledgeIssue(context.Background(), 1); issue != "customer_attachment_changed" {
		t.Fatal("revoked source still deliverable", issue)
	}
}

func TestCustomerAttachmentContextKeepsPrivateContentOutOfInboxAndHistory(t *testing.T) {
	row := models.ChatHistory{ID: 9, Message: "[dokumen]", MediaType: "document", FileName: "pesanan.csv", MediaText: "private full contents", MediaReadStatus: "completed", MediaReadSummary: "Teks tersedia"}
	raw, _ := json.Marshal(row)
	if strings.Contains(string(raw), "private full contents") {
		t.Fatal("private extraction leaked in ordinary Inbox JSON")
	}
	context := ContextMessageText(row)
	if !strings.Contains(context, "read_customer_attachment") || !strings.Contains(context, `"message_id":9`) || strings.Contains(context, "private full contents") {
		t.Fatal(context)
	}
	row.Revoked = true
	if strings.Contains(ContextMessageText(row), "read_customer_attachment") {
		t.Fatal("revoked metadata retained")
	}
}

func TestAttachmentExcerptIncludesRelevantLateRows(t *testing.T) {
	text := strings.Repeat("baris umum tanpa info\n", 1000) + "Kode akses unik: ORBIT-42\n"
	excerpt, partial := attachmentExcerpt(text, "kode akses unik")
	if !partial || !strings.Contains(excerpt, "ORBIT-42") || len(excerpt) > 14000 {
		t.Fatal("late detail lost", len(excerpt), partial)
	}
	// JSON/text can be one long line; a relevant late value must still be readable.
	excerpt, partial = attachmentExcerpt(strings.Repeat("data biasa ", 3000)+"Kode unik ORBIT-42", "kode unik")
	if !partial || !strings.Contains(excerpt, "ORBIT-42") || len(excerpt) > 14000 {
		t.Fatal("late single-line detail lost")
	}
}

func TestCurrentAttachmentIsSelectedByIngressIdentity(t *testing.T) {
	db := agenticTestDB(t)
	rows := []models.ChatHistory{
		{AgentID: 1, Sender: "a", Message: "[dokumen]", WAMsgID: "current-file", MediaText: "current file", MediaReadStatus: "completed", CreatedAt: time.Now()},
		{AgentID: 1, Sender: "a", Message: "[dokumen]", WAMsgID: "future-clock", MediaText: "different file", MediaReadStatus: "completed", CreatedAt: time.Now().Add(time.Hour)},
	}
	db.Create(&rows)
	s := &agentTurnState{}
	got, err := s.readCustomerAttachment(context.Background(), 1, ChatOptions{Sender: "a", CustomerAttachment: true, SourceMessageID: "current-file"}, agentToolInput{})
	if err != nil || got.Data == nil || len(s.customerMediaFacts) != 1 || s.customerMediaFacts[rows[0].ID].Text != "current file" {
		t.Fatal("current file replaced by unrelated newer row", got, err)
	}
}

func TestCustomerAttachmentReachesReviewerWithSeparateAuthority(t *testing.T) {
	db := agenticTestDB(t)
	row := models.ChatHistory{AgentID: 1, Sender: "a", Message: "[dokumen]", MediaType: "document", MediaText: "Nama,Tiket\nRina,3", MediaReadStatus: "completed"}
	if err := db.Create(&row).Error; err != nil {
		t.Fatal(err)
	}
	question := "Dalam file, tiket Rina berapa?"
	s := &agentTurnState{userMessage: question, policy: responsePolicyForLength(selectAIResponsePolicy(question, "", "", 1), "balanced", question)}
	if _, err := s.readCustomerAttachment(context.Background(), 1, ChatOptions{Sender: "a"}, agentToolInput{}); err != nil {
		t.Fatal(err)
	}
	reviewed := false
	s.reviewAnswer = func(ctx context.Context, _, _, official string) (answerEvidenceReview, error) {
		data, _ := ctx.Value(answerCustomerMediaKey{}).([]json.RawMessage)
		if strings.Contains(official, "Rina") || len(data) != 1 || !strings.Contains(string(data[0]), "Rina,3") {
			t.Fatal("customer data promoted to official evidence", official, data)
		}
		reviewed = true
		return answerEvidenceReview{Supported: true}, nil
	}
	got := s.checkAnswer(context.Background(), 1, answerCheckInput{Kind: "answer", Answer: "Dalam file, Rina tercatat memiliki 3 tiket."})
	if !got.Approved || !reviewed {
		t.Fatal(got, reviewed)
	}
}
