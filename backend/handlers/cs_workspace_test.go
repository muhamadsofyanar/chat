package handlers

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func csWorkspaceDB(t *testing.T) (*gorm.DB, models.User) {
	t.Helper()
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.User{}, &models.CSActivityLog{}); err != nil {
		t.Fatal(err)
	}
	tid := uint(1)
	u := models.User{ID: 7, TenantID: &tid, Username: "cs.andi", Role: "cs", Active: true, CanConnect: true, CanManageAI: true}
	for _, row := range []any{&u, &models.Agent{ID: 2, TenantID: 1, Name: "CS B"}, &models.Agent{ID: 3, TenantID: 2, Name: "Tenant B"}, &models.UserAgentAssignment{TenantID: 1, UserID: 7, AgentID: 1}} {
		if err := db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() { services.InvalidateKB(2) })
	return db, u
}

func csRequest(r http.Handler, user models.User, method, path string, body any) *httptest.ResponseRecorder {
	raw, _ := json.Marshal(body)
	req := httptest.NewRequest(method, path, bytes.NewReader(raw))
	req.Header.Set("Authorization", "Bearer "+issueToken(user))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func TestCSWorkspacePermissionsAndAssignmentAreBothRequired(t *testing.T) {
	db, user := csWorkspaceDB(t)
	routes := []struct{ method, pattern, suffix string }{
		{"POST", "/api/agents/:id/wa/connect", "/wa/connect"},
		{"POST", "/api/agents/:id/wa/connect-pairing", "/wa/connect-pairing"},
		{"POST", "/api/agents/:id/wa/logout", "/wa/logout"},
		{"PUT", "/api/agents/:id", ""},
		{"GET", "/api/agents/:id/knowledge", "/knowledge"},
		{"POST", "/api/agents/:id/knowledge/:kid/review", "/knowledge/1/review"},
		{"POST", "/api/agents/:id/knowledge/reindex", "/knowledge/reindex"},
		{"POST", "/api/agents/:id/crawl/:jobId/train", "/crawl/1/train"},
		{"POST", "/api/agents/:id/test-chat", "/test-chat"},
		{"GET", "/api/agents/:id/test-chat/logs/:turnID", "/test-chat/logs/example"},
		{"PUT", "/api/agents/:id/handoff-notifications", "/handoff-notifications"},
	}
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	for _, route := range routes {
		r.Handle(route.method, route.pattern, func(c *gin.Context) { c.Status(204) })
	}
	for _, route := range routes {
		for _, id := range []int{1, 2, 3} {
			want := 204
			if id != 1 {
				want = 404
			}
			w := csRequest(r, user, route.method, fmt.Sprintf("/api/agents/%d%s", id, route.suffix), nil)
			if w.Code != want {
				t.Fatalf("%s %s agent=%d: got %d want %d", route.method, route.suffix, id, w.Code, want)
			}
		}
	}
	// Same JWT loses permission immediately when the admin changes the database.
	db.Model(&user).Updates(map[string]any{"can_connect": false, "can_manage_ai": false})
	for _, route := range routes {
		w := csRequest(r, user, route.method, "/api/agents/1"+route.suffix, nil)
		if w.Code != 403 {
			t.Fatalf("revoked permission still works: %s %d", route.suffix, w.Code)
		}
	}
	db.Model(&user).Update("can_connect", true)
	if w := csRequest(r, user, "POST", "/api/agents/1/wa/connect", nil); w.Code != 204 {
		t.Fatal("connect-only permission rejected")
	}
	if w := csRequest(r, user, "GET", "/api/agents/1/knowledge", nil); w.Code != 403 {
		t.Fatal("connect permission grants AI access")
	}
	db.Where("user_id = ?", user.ID).Delete(&models.UserAgentAssignment{})
	if w := csRequest(r, user, "POST", "/api/agents/1/wa/connect", nil); w.Code != 404 {
		t.Fatal("removed assignment still works")
	}
}

func TestCSCannotEscalateToAdminOrReadOtherKnowledge(t *testing.T) {
	db, user := csWorkspaceDB(t)
	for _, k := range []models.Knowledge{
		{AgentID: 1, Question: "Produk A", Answer: "Kursus A", Active: true, ReviewStatus: "published"},
		{AgentID: 2, Question: "Produk B", Answer: "Rahasia B", Active: true, ReviewStatus: "published"},
	} {
		if err := db.Create(&k).Error; err != nil {
			t.Fatal(err)
		}
	}
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.GET("/api/agents", ListAgents)
	r.GET("/api/agents/:id/knowledge", ListKnowledge)
	r.PUT("/api/agents/:id", UpdateAgent)
	for _, pattern := range []string{"/api/agents", "/api/team/users", "/api/agents/:id/broadcast", "/api/agents/:id/api/key", "/api/agents/:id/crawl/unlisted/admin"} {
		r.POST(pattern, func(c *gin.Context) { c.Status(204) })
	}
	for _, path := range []string{"/api/agents", "/api/team/users", "/api/agents/1/broadcast", "/api/agents/1/api/key", "/api/agents/1/crawl/unlisted/admin"} {
		if w := csRequest(r, user, "POST", path, nil); w.Code != 403 {
			t.Fatalf("admin route allowed: %s", path)
		}
	}
	w := csRequest(r, user, "GET", "/api/agents/1/knowledge", nil)
	if w.Code != 200 || !bytes.Contains(w.Body.Bytes(), []byte("Kursus A")) || bytes.Contains(w.Body.Bytes(), []byte("Rahasia B")) {
		t.Fatal("knowledge scope incorrect")
	}
	w = csRequest(r, user, "GET", "/api/agents", nil)
	var list struct {
		Data []models.Agent `json:"data"`
	}
	json.Unmarshal(w.Body.Bytes(), &list)
	if len(list.Data) != 1 || list.Data[0].Permissions == nil || !list.Data[0].Permissions.ManageAI {
		t.Fatal("workspace list or permissions incorrect")
	}
	if w := csRequest(r, user, "PUT", "/api/agents/2", map[string]any{"system_prompt": "Overwrite"}); w.Code != 404 {
		t.Fatal("other assistant updated")
	}
	if w := csRequest(r, user, "PUT", "/api/agents/1", map[string]any{"response_length": "detailed"}); w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	var own models.Agent
	db.First(&own, 1)
	if own.ResponseLength != "detailed" {
		t.Fatal("own response style did not persist")
	}
	items := services.KnowledgeFor(1)
	if len(items) != 1 || items[0].K.Answer != "Kursus A" {
		t.Fatal("agent tool retrieval mixed workspaces")
	}
	// Login tokens cannot be repurposed as unrestricted media URLs.
	if _, _, ok := tenantFromToken(issueToken(user)); ok {
		t.Fatal("login token grants tenant-wide media")
	}
	if _, _, ok := tenantFromToken(issueMediaToken(1)); ok {
		t.Fatal("unscoped media token allowed")
	}
	if tid, aid, ok := tenantFromToken(issueMediaToken(1, 1)); !ok || tid != 1 || aid != 1 {
		t.Fatal("scoped media token rejected")
	}
	w = httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(w)
	ctx.Request = httptest.NewRequest("GET", "/?token="+issueMediaToken(1, 1), nil)
	ctx.Params = gin.Params{{Key: "id", Value: "2"}, {Key: "kid", Value: "2"}}
	ServeKnowledgeImage(ctx)
	if w.Code != 403 {
		t.Fatal("knowledge image token crossed workspaces")
	}
}

func TestCreateCSWorkspaceIsAtomicAndPermissionsAreExplicit(t *testing.T) {
	db, _ := csWorkspaceDB(t)
	r := gin.New()
	r.Use(func(c *gin.Context) { c.Set("tenant_id", uint(1)); c.Set("role", "owner"); c.Next() })
	r.POST("/api/team/users", CreateTeamUser)
	r.PUT("/api/team/users/:uid", UpdateTeamUser)
	request := map[string]any{"name": "Sari", "username": "cs.sari", "password": "fixture-password-987", "create_agent": true, "can_connect": true, "can_manage_ai": true}
	w := csRequest(r, models.User{}, "POST", "/api/team/users", request)
	if w.Code != 201 {
		t.Fatal(w.Body.String())
	}
	var created models.User
	db.Where("username = ?", "cs.sari").First(&created)
	if !created.CanConnect || !created.CanManageAI || bcrypt.CompareHashAndPassword([]byte(created.Password), []byte("fixture-password-987")) != nil {
		t.Fatal("account not provisioned")
	}
	var assignment models.UserAgentAssignment
	db.Where("user_id = ?", created.ID).First(&assignment)
	var agent models.Agent
	db.First(&agent, assignment.AgentID)
	if agent.ID == 0 || agent.TenantID != 1 || agent.AIEnabled || !agent.AgenticEnabled || agent.SystemPrompt != services.DefaultAssistantInstructions {
		t.Fatal("new workspace must be isolated and AI off")
	}
	// An older client omitting permission fields must not change those permissions.
	w = csRequest(r, models.User{}, "PUT", fmt.Sprintf("/api/team/users/%d", created.ID), map[string]any{"name": "Sari", "username": "cs.sari", "agent_ids": []uint{agent.ID}})
	if w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	db.First(&created, created.ID)
	if !created.CanConnect || !created.CanManageAI {
		t.Fatal("omitted permissions reset access")
	}
	var before int64
	db.Model(&models.Agent{}).Count(&before)
	db.Exec("CREATE TRIGGER reject_new_assignment BEFORE INSERT ON user_agent_assignments BEGIN SELECT RAISE(ABORT, 'fixture rollback'); END")
	request["username"] = "cs.rollback"
	w = csRequest(r, models.User{}, "POST", "/api/team/users", request)
	var after, users int64
	db.Model(&models.Agent{}).Count(&after)
	db.Model(&models.User{}).Where("username = ?", "cs.rollback").Count(&users)
	if w.Code != 500 || before != after || users != 0 {
		t.Fatal("failed creation left orphan account or WhatsApp slot")
	}
}

func TestCSSimulationLogDoesNotCrossWorkspaces(t *testing.T) {
	_, user := csWorkspaceDB(t)
	old := simulationLogs
	simulationLogs = services.NewSimulationLogStore(t.TempDir())
	t.Cleanup(func() { simulationLogs = old })
	ids := map[uint]string{}
	for _, aid := range []uint{1, 2} {
		ids[aid] = services.NewSimulationID()
		recorder, err := simulationLogs.Start(aid, ids[aid], services.NewSimulationID(), map[string]any{"question": fmt.Sprintf("Only for workspace %d", aid)})
		if err != nil {
			t.Fatal(err)
		}
		recorder.Finish("completed", map[string]any{"reply": "Fixture answer"})
	}
	r := gin.New()
	r.Use(AuthMiddleware(), CSRouteGuard())
	r.GET("/api/agents/:id/test-chat/logs/:turnID", GetSimulationLog)
	for _, tc := range []struct {
		aid  uint
		turn string
		want int
	}{{1, ids[1], 200}, {1, ids[2], 404}, {2, ids[2], 404}} {
		w := csRequest(r, user, "GET", fmt.Sprintf("/api/agents/%d/test-chat/logs/%s?detail=1", tc.aid, tc.turn), nil)
		if w.Code != tc.want {
			t.Fatalf("agent=%d returned %d want %d", tc.aid, w.Code, tc.want)
		}
	}
}

func TestCSOpenInboxStreamStopsWhenAccessIsRevoked(t *testing.T) {
	for _, revoke := range []string{"assignment", "account"} {
		t.Run(revoke, func(t *testing.T) {
			db, user := csWorkspaceDB(t)
			r := gin.New()
			r.Use(AuthMiddleware(), CSRouteGuard())
			r.GET("/api/agents/:id/inbox/events", InboxEvents)
			server := httptest.NewServer(r)
			defer server.Close()
			req, _ := http.NewRequest("GET", server.URL+"/api/agents/1/inbox/events", nil)
			req.Header.Set("Authorization", "Bearer "+issueToken(user))
			client := server.Client()
			client.Timeout = 3 * time.Second
			response, err := client.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			defer response.Body.Close()
			reader := bufio.NewReader(response.Body)
			for {
				line, err := reader.ReadString('\n')
				if err != nil {
					t.Fatal(err)
				}
				if line == "\n" {
					break
				}
			}
			if revoke == "assignment" {
				db.Where("user_id = ?", user.ID).Delete(&models.UserAgentAssignment{})
			} else {
				db.Model(&user).Update("active", false)
			}
			publishInboxEvent(1, "628111222333", "incoming")
			line, err := reader.ReadString('\n')
			if err == nil || strings.Contains(line, "628111222333") {
				t.Fatal("revoked CS still receives inbox events")
			}
			if err.Error() != "EOF" {
				t.Fatalf("stream did not close promptly: %v", err)
			}
		})
	}
}
