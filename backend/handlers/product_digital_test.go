package handlers

import (
	"encoding/json"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func productTypeRequest(method, productID string, form url.Values) (*gin.Context, *httptest.ResponseRecorder) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(method, "/", strings.NewReader(form.Encode()))
	c.Request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	c.Params = gin.Params{{Key: "id", Value: "1"}, {Key: "pid", Value: productID}}
	c.Set("tenant_id", uint(1))
	c.Set("user_id", uint(7))
	c.Set("role", "admin")
	return c, w
}

func TestDigitalProductAPIDefaultsAndUpdatePreserveType(t *testing.T) {
	db, _, _ := naturalCheckoutTestDB(t)
	c, w := productTypeRequest("POST", "", url.Values{"name": {"Kalender Digital"}, "product_type": {"digital"}, "checkout_handoff": {"false"}})
	CreateProduct(c)
	if w.Code != 201 {
		t.Fatal(w.Code, w.Body.String())
	}
	var p models.Product
	if err := db.Where("name = ?", "Kalender Digital").First(&p).Error; err != nil {
		t.Fatal(err)
	}
	steps := parseCheckoutSteps(p)
	if p.ProductType != "digital" || len(steps) != 4 || steps[2].Key != "delivery_account" {
		t.Fatal("API still creates physical shipping defaults", p.CheckoutStepsJSON)
	}
	c, w = productTypeRequest("PUT", strconv.Itoa(int(p.ID)), url.Values{"name": {"Kalender Digital Diperbarui"}})
	UpdateProduct(c)
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	db.First(&p, p.ID)
	if p.ProductType != "digital" || parseCheckoutSteps(p)[2].Key != "delivery_account" {
		t.Fatal("partial update changed product type or checkout")
	}
}

func TestCheckoutTypeFallbacksKeepCustomRules(t *testing.T) {
	for _, kind := range []string{"digital", "subscription", "service", "event", "donation", "other", "physical"} {
		t.Run(kind, func(t *testing.T) {
			p := models.Product{ProductType: kind}
			steps := parseCheckoutSteps(p)
			if kind != "physical" {
				for _, step := range steps {
					if step.Key == "address" {
						t.Fatal("physical shipping leaked into nonphysical default")
					}
				}
			}
			p.CheckoutStepsJSON = `[{"key":"billing_address","label":"Alamat faktur perusahaan?","type":"text","required":true}]`
			if got := parseCheckoutSteps(p); len(got) != 1 || got[0].Key != "billing_address" {
				t.Fatal("explicit custom business rule was overridden")
			}
		})
	}
}

func TestDigitalCheckoutCollectsAccountAndConfirmsOnlyOrder(t *testing.T) {
	db, p, session := naturalCheckoutTestDB(t)
	p.ProductType, p.Name = "digital", "Kalender Awan"
	db.Save(&p)
	db.Model(&models.Agent{}).Where("id = ?", session.AgentID).Update("ai_enabled", true)
	result := applyProductCheckoutExtraction(session, p, services.ServiceExtraction{Fields: map[string]services.ServiceFieldValue{
		"quantity": {Value: "1"}, "customer_name": {Value: "Rina"},
	}})
	db.First(&session, session.ID)
	if session.Status != "collecting" || session.StepIndex != 2 || !strings.Contains(result.aiContext, "delivery_account") {
		t.Fatal("digital account is not the next field", result.aiContext)
	}
	result = applyProductCheckoutExtraction(session, p, services.ServiceExtraction{Fields: map[string]services.ServiceFieldValue{"delivery_account": {Value: "rina@example.test"}}})
	db.First(&session, session.ID)
	if session.Status != "confirming" || !strings.Contains(result.reply, "rina@example.test") || strings.Contains(result.reply, "alamat lengkap") {
		t.Fatal("digital confirmation is incorrect", result.reply)
	}
	result = confirmProductOrder(session, p, parseCheckoutSteps(p))
	var order models.ProductOrder
	if err := db.Where("product_id = ?", p.ID).First(&order).Error; err != nil {
		t.Fatal(err)
	}
	var data map[string]string
	json.Unmarshal([]byte(order.DataJSON), &data)
	if order.Status != "confirmed" || data["delivery_account"] != "rina@example.test" || data["address"] != "" {
		t.Fatal("order changed into physical delivery or paid fulfillment")
	}
	if strings.Contains(strings.ToLower(result.reply), "lunas") || strings.Contains(strings.ToLower(result.reply), "akses sudah") {
		t.Fatal("recorded order promised payment or access", result.reply)
	}
	confirmProductOrder(session, p, parseCheckoutSteps(p))
	var count int64
	db.Model(&models.ProductOrder{}).Where("product_id = ?", p.ID).Count(&count)
	if count != 1 {
		t.Fatal("repeat confirmation created duplicate order")
	}
}
