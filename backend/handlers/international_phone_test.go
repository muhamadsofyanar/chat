package handlers

import (
	"encoding/json"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/models"
)

func TestInternationalContactImportAndAPIIdentity(t *testing.T) {
	db, _ := crmTestSetup(t)
	request := map[string]any{"contacts": []map[string]string{
		{"number": "+81 90 1234 5678", "name": "Yuki"},
		{"number": "00819012345678", "name": "Duplicate"},
		{"number": "819012345678", "name": "Duplicate"},
		{"number": "+86 131 2345 6789", "name": "Wei"},
		{"number": "+683 1234", "name": "Tala"},
		{"number": "081234567890", "name": "Budi"},
		{"number": "123", "name": "Invalid"},
		{"number": "819012345678@lid", "name": "LID"},
	}}
	w := workflowRequest(t, ImportSavedContacts, request, gin.Params{{Key: "id", Value: "1"}})
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	var result struct{ Imported, Skipped int }
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if result.Imported != 4 || result.Skipped != 4 {
		t.Fatal("normalization/deduplication failed", result)
	}
	var count int64
	db.Model(&models.Contact{}).Where("number = ?", "62819012345678").Count(&count)
	if count != 0 {
		t.Fatal("foreign number was stored as Indonesian")
	}
	r := gin.New()
	r.Use(func(c *gin.Context) { c.Set(apiAgentKey, models.Agent{ID: 1, TenantID: 1}) })
	r.GET("/contacts/:number", APIGetContact)
	for _, input := range []string{"+81 90 1234 5678", "00819012345678", "819012345678"} {
		w = httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("GET", "/contacts/"+url.PathEscape(input), nil))
		if w.Code != 200 {
			t.Fatalf("contact lookup %q: %d %s", input, w.Code, w.Body.String())
		}
		var response struct{ Data models.Contact }
		if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil {
			t.Fatal(err)
		}
		if response.Data.Number != "819012345678" || response.Data.Name != "Yuki" {
			t.Fatal("retrieved wrong contact", response.Data.ID)
		}
	}
}

func TestInternationalNotificationNumberPreservesCountry(t *testing.T) {
	for _, tt := range []struct{ input, want string }{
		{"+81 90 1234 5678", "819012345678"}, {"0086 131 2345 6789", "8613123456789"},
		{"+683 1234", "6831234"}, {"081234567890", "6281234567890"},
	} {
		got, err := normalizeCSNotificationNumber(tt.input)
		if err != nil || got != tt.want {
			t.Fatalf("notification %q=%q err=%v", tt.input, got, err)
		}
	}
}

func TestInternationalContactValidationDoesNotPersistMalformedNumbers(t *testing.T) {
	db := workflowTestDB(t)
	for _, input := range []string{"123", "+081234567890", "120363123456789012@g.us", "customer819012345678"} {
		w := workflowRequest(t, CreateSavedContact, map[string]string{"number": input, "name": "Invalid"}, gin.Params{{Key: "id", Value: "1"}})
		if w.Code != 400 {
			t.Fatal("malformed number accepted", w.Code, input)
		}
	}
	var count int64
	db.Model(&models.Contact{}).Count(&count)
	if count != 0 {
		t.Fatal("invalid numbers persisted", count)
	}
}
