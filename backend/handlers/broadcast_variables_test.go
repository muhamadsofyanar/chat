package handlers

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/models"
)

func TestBroadcastVariablesSurviveNormalizationAndStorage(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.BroadcastRecipient{}); err != nil {
		t.Fatal(err)
	}
	input := []broadcastGuardRecipient{{Number: "0811-1111-111", Name: "Aisyah", Variables: map[string]string{"paket": "Reguler", "catatan": "Literal {A|B}"}}, {Number: "628111111111", Name: "Duplicate", Variables: map[string]string{"paket": "Wrong"}}}
	clean := normalizeGuardRecipients(input)
	if len(clean) != 1 || clean[0].Variables["paket"] != "Reguler" {
		t.Fatalf("normalization lost data: %+v", clean)
	}
	r := models.BroadcastRecipient{BroadcastID: 77, Number: clean[0].Number, Name: clean[0].Name, Variables: clean[0].Variables, AgentID: 1, Status: "pending"}
	if err := db.Create(&r).Error; err != nil {
		t.Fatal(err)
	}
	// The same persisted row is used on retries and after rotation changes sender.
	if err := db.Model(&r).Update("agent_id", 2).Error; err != nil {
		t.Fatal(err)
	}
	var loaded models.BroadcastRecipient
	if err := db.First(&loaded, r.ID).Error; err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 15; i++ {
		message, err := broadcastRecipientMessage("{Halo|Hai} {nama}: {paket}. {catatan}", loaded)
		if err != nil || (!strings.HasPrefix(message, "Halo Aisyah:") && !strings.HasPrefix(message, "Hai Aisyah:")) || !strings.HasSuffix(message, "Reguler. Literal {A|B}") {
			t.Fatalf("stored variables/spin corrupted: %q %v", message, err)
		}
	}
	if _, err := broadcastRecipientMessage("{Halo|Tagihan {tagihan}}", loaded); err == nil {
		t.Fatal("worker accepted a missing variable in an optional spin branch")
	}
}

func TestScheduleVariablesPersistUntilBroadcastCreation(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.ScheduledMessage{}, &models.Broadcast{}, &models.BroadcastRecipient{}); err != nil {
		t.Fatal(err)
	}
	const message = "Halo {nama}, {paket} pada {tanggal}."
	request := func(recipients []scheduleRecipient) *httptest.ResponseRecorder {
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		raw, err := json.Marshal(recipients)
		if err != nil {
			t.Fatal(err)
		}
		for key, value := range map[string]string{"message": message, "recipients": string(raw), "run_at": time.Now().Add(time.Hour).UTC().Format(time.RFC3339)} {
			if err := writer.WriteField(key, value); err != nil {
				t.Fatal(err)
			}
		}
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		router := gin.New()
		router.Use(func(c *gin.Context) { c.Set("tenant_id", uint(1)); c.Set("role", "admin") })
		router.POST("/agents/:id/schedules", CreateSchedule)
		req := httptest.NewRequest("POST", "/agents/1/schedules", &body)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		return w
	}
	recipients := []scheduleRecipient{{Number: "0811-1111-111", Name: "Aisyah", Variables: map[string]string{"paket": "Umroh Reguler", "tanggal": "10 November 2026"}}, {Number: "0812-2222-222", Name: "Nadia", Variables: map[string]string{"paket": "Umroh Nyaman", "tanggal": "20 November 2026"}}}
	w := request(recipients)
	if w.Code != 200 {
		t.Fatalf("schedule rejected: %d %s", w.Code, w.Body.String())
	}
	var schedule models.ScheduledMessage
	if err := db.First(&schedule).Error; err != nil {
		t.Fatal(err)
	}
	starts := 0
	fireScheduledUsing(schedule, func(id, agentID uint, min, max int) {
		starts++
		if id == 0 || agentID != 1 {
			t.Fatal("wrong worker target")
		}
	})
	if starts != 1 {
		t.Fatal("worker not scheduled")
	}
	var stored []models.BroadcastRecipient
	if err := db.Order("id").Find(&stored).Error; err != nil {
		t.Fatal(err)
	}
	if len(stored) != 2 {
		t.Fatalf("recipients: %d", len(stored))
	}
	for i, r := range stored {
		if !reflect.DeepEqual(r.Variables, recipients[i].Variables) {
			t.Fatalf("lost variables: %+v", r)
		}
		got, err := broadcastRecipientMessage(message, r)
		want := "Halo " + recipients[i].Name + ", " + recipients[i].Variables["paket"] + " pada " + recipients[i].Variables["tanggal"] + "."
		if err != nil || got != want {
			t.Fatalf("delivery: %q %v", got, err)
		}
	}
	delete(recipients[1].Variables, "tanggal")
	w = request(recipients)
	if w.Code != 400 || !strings.Contains(w.Body.String(), "Penerima ke-2") || !strings.Contains(w.Body.String(), "{tanggal}") {
		t.Fatalf("missing value accepted: %d %s", w.Code, w.Body.String())
	}
	var count int64
	db.Model(&models.ScheduledMessage{}).Count(&count)
	if count != 1 {
		t.Fatal("invalid schedule was stored")
	}
}
