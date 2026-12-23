package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestGoodWorksRouter(t *testing.T) {
	t.Setenv("APP_ENV", "production")
	t.Setenv("CORS_ALLOWED_ORIGINS", "https://chat.goodworks.biz.id")
	t.Setenv("STATIC_DIR", "../frontend/dist")
	r := newRouter()
	found := false
	for _, route := range r.Routes() {
		if route.Method == "GET" && route.Path == "/healthz" {
			found = true
		}
	}
	if !found {
		t.Fatal("healthz missing")
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/login", nil))
	if w.Code != 200 {
		t.Fatal(w.Code)
	}
}
