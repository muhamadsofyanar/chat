package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

func naturalCheckoutTestDB(t *testing.T) (*gorm.DB, models.Product, models.ProductCheckoutSession) {
	t.Helper()
	db, _, _ := serviceTestDB(t)
	if err := db.AutoMigrate(&models.Product{}, &models.ProductCheckoutSession{}, &models.ProductOrder{}); err != nil {
		t.Fatal(err)
	}
	product := models.Product{TenantID: 1, AgentID: 1, Name: "Tas Uji", Price: "Rp149.000"}
	if err := db.Create(&product).Error; err != nil {
		t.Fatal(err)
	}
	session := models.ProductCheckoutSession{TenantID: 1, AgentID: 1, ProductID: product.ID, Sender: "checkout-fixture", DataJSON: "{}", Status: "collecting", ExpiresAt: time.Now().Add(time.Hour)}
	if err := db.Create(&session).Error; err != nil {
		t.Fatal(err)
	}
	return db, product, session
}

func TestCheckoutEditButtonRetainsDraftAndOnlyChangesChosenField(t *testing.T) {
	db, product, session := naturalCheckoutTestDB(t)
	db.Model(&models.Agent{}).Where("id = ?", session.AgentID).Update("ai_enabled", true)
	original := `{"quantity":"1","customer_name":"Rina","address":"Jl. Contoh 10, Bandung"}`
	session.DataJSON, session.Status = original, "confirming"
	db.Model(&session).Updates(map[string]any{"data_json": original, "status": "confirming"})
	result := handleCheckoutAnswer(session, "Ubah data", fmt.Sprintf("checkout:%d:edit", session.ID))
	if result.handled || result.aiContext == "" || result.reply != "" || strings.Contains(result.aiContext, "langkah 1/") {
		t.Fatalf("edit button fell back to static checkout: %+v", result)
	}
	db.First(&session, session.ID)
	var data map[string]string
	json.Unmarshal([]byte(session.DataJSON), &data)
	if data["quantity"] != "1" || data["customer_name"] != "Rina" || data[conversationEditKey] != "*" {
		t.Fatal("edit discarded existing customer data", data)
	}
	result = applyProductCheckoutExtraction(session, product, services.ServiceExtraction{EditField: "address"})
	db.First(&session, session.ID)
	if session.Status != "collecting" || session.StepIndex != 2 || !strings.Contains(result.aiContext, `"editing_field":"address"`) {
		t.Fatal("choosing an existing field prematurely confirmed the order")
	}
	result = applyProductCheckoutExtraction(session, product, services.ServiceExtraction{Fields: map[string]services.ServiceFieldValue{"address": {Value: "Jl. Baru 20, Bogor", Evidence: "Jl. Baru 20, Bogor"}}})
	db.First(&session, session.ID)
	json.Unmarshal([]byte(session.DataJSON), &data)
	if session.Status != "confirming" || data["quantity"] != "1" || data["customer_name"] != "Rina" || data["address"] != "Jl. Baru 20, Bogor" || len(result.buttons) != 0 {
		t.Fatalf("correction failed or produced an unsupported interactive card: %+v %+v", data, result)
	}
	if strings.Contains(result.reply, "Mau pesan berapa") || !strings.Contains(result.reply, "Rina") {
		t.Fatal("summary uses questions as data labels", result.reply)
	}
	var orders int64
	db.Model(&models.ProductOrder{}).Count(&orders)
	if orders != 0 {
		t.Fatal("editing created an order without new confirmation")
	}
}

func TestPartialCheckoutFieldCannotBeConfirmedAndCanBeCompleted(t *testing.T) {
	db, product, session := naturalCheckoutTestDB(t)
	db.Model(&models.Agent{}).Where("id = ?", session.AgentID).Update("ai_enabled", true)
	partial := services.ServiceExtraction{Fields: map[string]services.ServiceFieldValue{
		"quantity": {Value: "1"}, "customer_name": {Value: "Rina"}, "address": {Value: "Jogja"},
	}, IncompleteFields: []string{"address"}, NextField: "address"}
	result := applyProductCheckoutExtraction(session, product, partial)
	db.First(&session, session.ID)
	if session.Status != "collecting" || session.StepIndex != 2 || result.aiContext == "" {
		t.Fatal("partial address was treated as complete")
	}
	confirmProductOrder(session, product, parseCheckoutSteps(product))
	var orders int64
	db.Model(&models.ProductOrder{}).Count(&orders)
	if orders != 0 {
		t.Fatal("old confirmation bypassed incomplete address")
	}
	result = applyProductCheckoutExtraction(session, product, services.ServiceExtraction{Fields: map[string]services.ServiceFieldValue{"address": {Value: "Jl. Contoh 10, Yogyakarta"}}})
	db.First(&session, session.ID)
	if session.Status != "confirming" || len(result.buttons) != 0 || strings.Contains(session.DataJSON, "_incomplete_address") {
		t.Fatal("completed address did not produce a plain-text confirmation")
	}
}

func TestReviewedExistingPartialFieldBlocksOldConfirmation(t *testing.T) {
	db, product, session := naturalCheckoutTestDB(t)
	db.Model(&models.Agent{}).Where("id = ?", session.AgentID).Update("ai_enabled", true)
	session.DataJSON = `{"quantity":"1","customer_name":"Rina","address":"Kota Uji"}`
	session.Status = "confirming"
	db.Model(&session).Updates(map[string]any{"data_json": session.DataJSON, "status": session.Status})
	old := session
	// Review can find a partial value already in the draft, even when this turn
	// did not propose a replacement. That finding must reach persisted state.
	result := applyProductCheckoutExtraction(session, product, services.ServiceExtraction{
		Fields: map[string]services.ServiceFieldValue{}, IncompleteFields: []string{"address"},
	})
	db.First(&session, session.ID)
	if session.Status != "collecting" || result.aiContext == "" || !strings.Contains(session.DataJSON, `"_incomplete_address":"true"`) {
		t.Fatal("review finding lost for an existing draft value", session.DataJSON)
	}
	confirmProductOrder(old, product, parseCheckoutSteps(product))
	var count int64
	db.Model(&models.ProductOrder{}).Count(&count)
	if count != 0 {
		t.Fatal("stale confirming session bypassed the latest review")
	}
	if !strings.Contains(session.DataJSON, `"customer_name":"Rina"`) || !strings.Contains(session.DataJSON, `"address":"Kota Uji"`) {
		t.Fatal("partial review discarded customer data")
	}
}

func TestCreateProductRespectsNoHandoff(t *testing.T) {
	db, _, _ := naturalCheckoutTestDB(t)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("POST", "/", strings.NewReader(url.Values{"name": {"Produk mandiri"}, "checkout_handoff": {"false"}}.Encode()))
	c.Request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	c.Params = gin.Params{{Key: "id", Value: "1"}}
	c.Set("tenant_id", uint(1))
	c.Set("user_id", uint(7))
	c.Set("role", "admin")
	CreateProduct(c)
	if w.Code != 201 {
		t.Fatal(w.Code, w.Body.String())
	}
	var product models.Product
	if err := db.Where("name = ?", "Produk mandiri").First(&product).Error; err != nil {
		t.Fatal(err)
	}
	if product.CheckoutHandoff {
		t.Fatal("no-handoff choice replaced by default true")
	}
}

func TestProductConversationKeepsGivenDataAndPausesForQuestions(t *testing.T) {
	db, product, session := naturalCheckoutTestDB(t)
	result := applyProductCheckoutExtraction(session, product, services.ServiceExtraction{Fields: map[string]services.ServiceFieldValue{"quantity": {Value: "2", Evidence: "dua"}, "note": {Value: "warna hitam", Evidence: "warna hitam"}}})
	if result.handled || result.aiContext == "" || strings.Contains(result.aiContext, "_source_") {
		t.Fatalf("expected checked conversational state: %+v", result)
	}
	db.First(&session, session.ID)
	if session.StepIndex != 1 {
		t.Fatal("quantity was requested again")
	}
	result = applyProductCheckoutExtraction(session, product, services.ServiceExtraction{Fields: map[string]services.ServiceFieldValue{"customer_name": {Value: "Rina"}, "address": {Value: "Jl. Contoh 1, Bandung"}}, Question: "Ongkirnya berapa?", Pause: true})
	db.First(&session, session.ID)
	if session.Status != "collecting" || !strings.Contains(result.aiContext, `"pause_collection":true`) || !strings.Contains(result.aiContext, `"quantity":"2"`) {
		t.Fatal("question forced confirmation or lost data")
	}
	result = confirmProductOrder(session, product, parseCheckoutSteps(product))
	if !strings.Contains(result.reply, "Sudah benar") {
		t.Fatal("complete but unseen summary must be shown first")
	}
	var count int64
	db.Model(&models.ProductOrder{}).Count(&count)
	if count != 0 {
		t.Fatal("order created without consent to the summary")
	}
}

func TestProductConfirmationValidatesFreshDraftAndIsIdempotent(t *testing.T) {
	db, product, session := naturalCheckoutTestDB(t)
	result := handleCheckoutAnswer(session, "", "checkout:999:confirm")
	if !strings.Contains(result.reply, "sesi pesanan sebelumnya") {
		t.Fatal("foreign button accepted")
	}
	confirmProductOrder(session, product, parseCheckoutSteps(product))
	var count int64
	db.Model(&models.ProductOrder{}).Count(&count)
	if count != 0 {
		t.Fatal("incomplete order saved")
	}
	data := `{"quantity":"2","customer_name":"Rina","address":"Jl. Contoh, Bandung"}`
	db.Model(&session).Updates(map[string]any{"data_json": data, "status": "confirming"})
	// The caller holds an old copy; only the persisted complete draft counts.
	result = confirmProductOrder(session, product, parseCheckoutSteps(product))
	if !strings.Contains(result.reply, "berhasil dicatat") {
		t.Fatalf("valid order not saved: %+v", result)
	}
	confirmProductOrder(session, product, parseCheckoutSteps(product))
	db.Model(&models.ProductOrder{}).Count(&count)
	if count != 1 {
		t.Fatal("replayed confirmation duplicated order")
	}
	var first models.ProductOrder
	db.First(&first)
	// The same conversation can place another legitimate order on the same day.
	db.Model(&session).Updates(map[string]any{"data_json": data, "status": "confirming"})
	confirmProductOrder(session, product, parseCheckoutSteps(product))
	db.Model(&models.ProductOrder{}).Count(&count)
	if count != 2 {
		t.Fatal("new order collided with the previous order code")
	}
	var latest models.ProductOrder
	db.Last(&latest)
	if first.OrderCode == latest.OrderCode {
		t.Fatal("order codes must be distinct")
	}
}

func TestProductSimulationCollectsAndConfirmsWithoutWritingCustomerData(t *testing.T) {
	db, product, _ := naturalCheckoutTestDB(t)
	old := extractAIFormFields
	t.Cleanup(func() { extractAIFormFields = old })
	extractAIFormFields = func(context.Context, uint, string, []services.ServiceField, map[string]string, string, string, ...services.ServiceConversation) (services.ServiceExtraction, error) {
		return services.ServiceExtraction{Fields: map[string]services.ServiceFieldValue{"quantity": {Value: "2"}, "customer_name": {Value: "Rina"}, "address": {Value: "Jl. Contoh 1"}}}, nil
	}
	state := &aiFormSimulation{ProductID: product.ID, Data: map[string]string{}, Status: "collecting"}
	result, state := simulateAIForm(context.Background(), models.Agent{ID: 1}, state, "Untuk dua, nama Rina, Jl. Contoh 1", true)
	if state == nil || state.Status != "confirming" || state.Data["quantity"] != "2" || !strings.Contains(result.reply, "Rina") {
		t.Fatalf("product simulation did not collect data: %+v %+v", result, state)
	}
	result, state = simulateAIForm(context.Background(), models.Agent{ID: 1}, state, "Iya sudah benar, silakan diproses.", false)
	if state != nil || !strings.Contains(result.reply, "Tidak ada permintaan sungguhan") {
		t.Fatal("natural confirmation failed in simulator")
	}
	var orders, sessions int64
	db.Model(&models.ProductOrder{}).Count(&orders)
	db.Model(&models.ProductCheckoutSession{}).Count(&sessions)
	if orders != 0 || sessions != 1 {
		t.Fatalf("simulator wrote customer state: orders=%d sessions=%d", orders, sessions)
	}
	var original models.ProductCheckoutSession
	db.First(&original)
	var data map[string]string
	json.Unmarshal([]byte(original.DataJSON), &data)
	if len(data) != 0 || original.Status != "collecting" {
		t.Fatal("simulator changed the existing real draft")
	}
	result, state = simulateAIForm(context.Background(), models.Agent{ID: 2}, &aiFormSimulation{ProductID: product.ID}, "lanjut", true)
	if state != nil || !strings.Contains(result.reply, "tidak tersedia") {
		t.Fatal("foreign agent product accepted")
	}
}
