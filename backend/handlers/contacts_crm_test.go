package handlers

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/http/httptest"
	"net/url"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"go.mau.fi/whatsmeow/types"
	"gorm.io/gorm"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func crmTestSetup(t *testing.T) (*gorm.DB, *gin.Engine) {
	t.Helper()
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.FollowUpTask{}); err != nil {
		t.Fatal(err)
	}
	r := gin.New()
	r.Use(func(c *gin.Context) { c.Set("tenant_id", uint(1)); c.Set("role", "admin") })
	r.GET("/agents/:id/crm/contacts", ListSavedContacts)
	r.POST("/agents/:id/crm/contacts/bulk-delete", BulkDeleteSavedContacts)
	r.POST("/agents/:id/crm/contacts/import", ImportSavedContacts)
	return db, r
}

type crmTestResponse struct {
	Data []struct {
		ID           uint       `json:"id"`
		Number       string     `json:"number"`
		LastAt       *time.Time `json:"last_at"`
		NextFollowUp *struct {
			ID    uint      `json:"id"`
			DueAt time.Time `json:"due_at"`
		} `json:"next_follow_up"`
	} `json:"data"`
	Total         int            `json:"total"`
	Page          int            `json:"page"`
	StageCounts   map[string]int `json:"stage_counts"`
	SegmentCounts map[string]int `json:"segment_counts"`
}

func crmGet(t *testing.T, r *gin.Engine, query string) crmTestResponse {
	t.Helper()
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/agents/1/crm/contacts?"+query, nil))
	if w.Code != 200 {
		t.Fatalf("CRM status %d: %s", w.Code, w.Body.String())
	}
	var result crmTestResponse
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	return result
}

func TestCRMPaginationBoundsDatabaseRows(t *testing.T) {
	db, r := crmTestSetup(t)
	for i := 0; i < 45; i++ {
		if err := db.Create(&models.Contact{AgentID: 1, Number: fmt.Sprintf("628%09d", i), Name: fmt.Sprintf("Kontak %02d", i)}).Error; err != nil {
			t.Fatal(err)
		}
	}
	var maxRows int64
	db.Callback().Query().After("gorm:query").Register("crm_page_size", func(tx *gorm.DB) {
		if tx.Statement.Table == "contacts" && tx.RowsAffected > maxRows {
			maxRows = tx.RowsAffected
		}
	})
	got := crmGet(t, r, "page=2")
	if len(got.Data) != 20 || got.Total != 45 {
		t.Fatalf("incorrect page: %+v", got)
	}
	if maxRows > 20 {
		t.Fatalf("loaded %d contact rows for a 20-row page", maxRows)
	}
	got = crmGet(t, r, "page=999999999")
	if got.Page != 3 || len(got.Data) != 5 {
		t.Fatalf("last page must remain usable after deletions: %+v", got)
	}
}

func TestCRMDatabaseFailureIsNotEmptySuccess(t *testing.T) {
	db, r := crmTestSetup(t)
	db.Callback().Query().Before("gorm:query").Register("crm_failure", func(tx *gorm.DB) {
		if tx.Statement.Table == "contacts" {
			tx.AddError(errors.New("fixture contacts unavailable"))
		}
	})
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/agents/1/crm/contacts", nil))
	if w.Code != 500 {
		t.Fatalf("database error disguised as success: %d", w.Code)
	}
}

func TestCRMPrioritySegmentsAndLatestActivity(t *testing.T) {
	db, r := crmTestSetup(t)
	now := time.Now().UTC().Truncate(time.Second)
	contacts := []models.Contact{
		{AgentID: 1, Number: "628111111111", Name: "A", LeadStage: "hot", Tags: "VIP"},
		{AgentID: 1, Number: "628222222222", Name: "B", LeadStage: "warm", Tags: "vip,Prospek"},
		{AgentID: 1, Number: "628333333333", Name: "C", LeadStage: "customer", Tags: "VIPP"},
		{AgentID: 1, Number: "628444444444", Name: "D", LeadStage: "hot", Tags: "VIP"},
		{AgentID: 2, Number: "628111111111", Name: "Other agent", LeadStage: "hot", Tags: "VIP"},
	}
	if err := db.Create(&contacts).Error; err != nil {
		t.Fatal(err)
	}
	chats := []models.ChatHistory{
		{AgentID: 1, Sender: contacts[0].Number, CreatedAt: now.Add(-time.Hour)},
		{AgentID: 1, Sender: contacts[0].Number, CreatedAt: now.Add(-30 * 24 * time.Hour)}, // late imported history has higher ID
		{AgentID: 1, Sender: contacts[1].Number, CreatedAt: now.Add(-8 * 24 * time.Hour)},
		{AgentID: 2, Sender: contacts[1].Number, CreatedAt: now},
	}
	if err := db.Create(&chats).Error; err != nil {
		t.Fatal(err)
	}
	tasks := []models.FollowUpTask{
		{AgentID: 1, Number: contacts[0].Number, Status: "pending", DueAt: now.Add(-time.Hour), SourceKey: "due"},
		{AgentID: 1, Number: contacts[0].Number, Status: "pending", DueAt: now.Add(time.Hour), SourceKey: "later"},
		{AgentID: 1, Number: contacts[1].Number, Status: "completed", DueAt: now.Add(-time.Hour), SourceKey: "done"},
		{AgentID: 1, Number: contacts[3].Number, Status: "uncertain", DueAt: now.Add(-time.Hour), SourceKey: "review"},
		{AgentID: 2, Number: contacts[1].Number, Status: "pending", DueAt: now.Add(-time.Hour), SourceKey: "foreign"},
	}
	if err := db.Create(&tasks).Error; err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		segment string
		total   int
		number  string
	}{
		{"due", 2, ""}, {"unplanned", 1, contacts[1].Number}, {"inactive", 1, contacts[1].Number},
	} {
		got := crmGet(t, r, "segment="+tc.segment)
		if got.Total != tc.total || (tc.number != "" && got.Data[0].Number != tc.number) {
			t.Fatalf("segment %s: %+v", tc.segment, got)
		}
		if got.SegmentCounts[tc.segment] != tc.total {
			t.Fatalf("segment count %s: %+v", tc.segment, got.SegmentCounts)
		}
	}
	got := crmGet(t, r, "sort=recent")
	if len(got.Data) != 4 || got.Data[0].Number != contacts[0].Number || got.Data[0].LastAt == nil || !got.Data[0].LastAt.Equal(chats[0].CreatedAt) {
		t.Fatalf("wrong latest activity: %+v", got)
	}
	if got.Data[0].NextFollowUp == nil || got.Data[0].NextFollowUp.ID != tasks[0].ID {
		t.Fatal("earliest open reminder missing")
	}
	got = crmGet(t, r, "segment=unplanned&all=1")
	if got.Total != 1 || len(got.Data) != 1 {
		t.Fatal("broadcast export ignores CRM segment")
	}
	got = crmGet(t, r, "tag=vip&stage=warm")
	if got.Total != 1 || got.StageCounts["hot"] != 2 {
		t.Fatalf("pipeline counts/filter mismatch: %+v", got)
	}
}

func TestCRMSearchHandlesPhoneFormatsNotesAndLiteralWildcards(t *testing.T) {
	db, r := crmTestSetup(t)
	if err := db.Create(&[]models.Contact{
		{AgentID: 1, Number: "6281234567890", Name: "Promo 50%_!", Notes: "Minta katalog", Tags: "  VIP  , Prospek"},
		{AgentID: 1, Number: "6282222222222", Name: "Promo 50abc", Tags: "VIPP"},
	}).Error; err != nil {
		t.Fatal(err)
	}
	for _, query := range []string{"q=" + url.QueryEscape("0812-3456-7890"), "q=katalog", "q=" + url.QueryEscape("50%_!"), "tag=vip"} {
		if got := crmGet(t, r, query); got.Total != 1 || got.Data[0].Number != "6281234567890" {
			t.Fatalf("search %s: %+v", query, got)
		}
	}
}

func TestCRMRejectsUnknownSegmentAndSort(t *testing.T) {
	_, r := crmTestSetup(t)
	for _, query := range []string{"segment=unknown", "sort=unknown"} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("GET", "/agents/1/crm/contacts?"+query, nil))
		if w.Code != 400 {
			t.Fatalf("unknown CRM filter accepted: %s = %d", query, w.Code)
		}
	}
}

func TestCRMBulkDeleteUsesTheSameSegmentAndSearch(t *testing.T) {
	db, r := crmTestSetup(t)
	if err := db.Create(&[]models.Contact{
		{AgentID: 1, Number: "628111111111", LeadStage: "warm", Notes: "katalog", Tags: " VIP "},
		{AgentID: 1, Number: "628222222222", LeadStage: "customer", Notes: "katalog", Tags: "VIP"},
		{AgentID: 1, Number: "628333333333", LeadStage: "hot", Notes: "lain", Tags: "VIP"},
		{AgentID: 2, Number: "628111111111", LeadStage: "warm", Notes: "katalog", Tags: "VIP"},
	}).Error; err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	req := httptest.NewRequest("POST", "/agents/1/crm/contacts/bulk-delete", bytes.NewBufferString(`{"all":true,"q":"katalog","tag":"vip","segment":"unplanned"}`))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(w, req)
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	var remaining []models.Contact
	db.Order("id").Find(&remaining)
	if len(remaining) != 3 || remaining[0].Number != "628222222222" {
		t.Fatalf("deletion disagrees with visible CRM filter: %+v", remaining)
	}
}

func TestCRMIncomingProfilePreservesSavedName(t *testing.T) {
	db, _ := crmTestSetup(t)
	if err := db.AutoMigrate(&models.InboxReadState{}); err != nil {
		t.Fatal(err)
	}
	for i, name := range []string{"Nama pilihan CS", "", ".", "~"} {
		number := fmt.Sprintf("62812345678%d", i)
		contact := models.Contact{AgentID: 1, Number: number, Name: name, Notes: "Catatan CS", Tags: "VIP"}
		if err := db.Create(&contact).Error; err != nil {
			t.Fatal(err)
		}
		// An empty protocol event exercises contact acquisition without enqueueing
		// AI, webhooks or any outgoing WhatsApp message.
		OnWAMessage(1, types.NewJID(number, types.DefaultUserServer), services.IncomingMessage{PushName: "Nama profil WA", Timestamp: time.Now()})
		db.First(&contact, contact.ID)
		want := "Nama profil WA"
		if i == 0 {
			want = name
		}
		if contact.Name != want || contact.Notes != "Catatan CS" || contact.Tags != "VIP" {
			t.Fatalf("profile sync overwrote CRM: %+v", contact)
		}
	}
}

func TestCRMImportSkipsDuplicatesWithoutReadingWholeBook(t *testing.T) {
	db, r := crmTestSetup(t)
	for i := 0; i < 45; i++ {
		if err := db.Create(&models.Contact{AgentID: 1, Number: fmt.Sprintf("628%09d", i), Name: "Nama pilihan CS", Notes: "Catatan", Tags: "VIP"}).Error; err != nil {
			t.Fatal(err)
		}
	}
	var loaded int64
	db.Callback().Query().After("gorm:query").Register("crm_import_loaded", func(tx *gorm.DB) {
		if tx.Statement.Table == "contacts" {
			loaded += tx.RowsAffected
		}
	})
	w := httptest.NewRecorder()
	req := httptest.NewRequest("POST", "/agents/1/crm/contacts/import", bytes.NewBufferString(`{"contacts":[{"number":"628000000001","name":"Timpa"},{"number":"081234567890","name":"Baru"},{"number":"+6281234567890","name":"Duplikat"},{"number":""}],"tag":" Impor,impor "}`))
	req.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(w, req)
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	var result struct{ Imported, Skipped int }
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if result.Imported != 1 || result.Skipped != 3 {
		t.Fatalf("duplicate accounting: %+v", result)
	}
	if loaded > 2 {
		t.Fatalf("import read %d contacts unrelated to the submitted batch", loaded)
	}
	var existing models.Contact
	db.Where("agent_id = 1 AND number = ?", "628000000001").First(&existing)
	if existing.Name != "Nama pilihan CS" || existing.Tags != "VIP" || existing.Notes != "Catatan" {
		t.Fatal("import replaced existing CRM data")
	}
	var added models.Contact
	db.Where("agent_id = 1 AND number = ?", "6281234567890").First(&added)
	if added.Name != "Baru" || added.Tags != "Impor" {
		t.Fatal("import normalization failed")
	}
}

func TestCRMContactsRemainScopedToAssignedAgent(t *testing.T) {
	db, user := csWorkspaceDB(t)
	if err := db.AutoMigrate(&models.FollowUpTask{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&models.Contact{AgentID: 1, Number: "628111111111", Name: "Assigned"}).Error; err != nil {
		t.Fatal(err)
	}
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.GET("/api/agents/:id/crm/contacts", ListSavedContacts)
	for _, id := range []int{1, 2, 3} {
		w := csRequest(r, user, "GET", fmt.Sprintf("/api/agents/%d/crm/contacts", id), nil)
		want := 404
		if id == 1 {
			want = 200
		}
		if w.Code != want {
			t.Fatalf("agent %d returned %d, want %d", id, w.Code, want)
		}
	}
	if err := db.Where("user_id = ?", user.ID).Delete(&models.UserAgentAssignment{}).Error; err != nil {
		t.Fatal(err)
	}
	if w := csRequest(r, user, "GET", "/api/agents/1/crm/contacts", nil); w.Code != 404 {
		t.Fatal("revoked assignment can still read CRM")
	}
}
