package handlers

import (
	"encoding/json"
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"wa-assistant/backend/models"
)

func TestFlowSaveRejectsAmbiguousNavigation(t *testing.T) {
	for _, kind := range []string{"reserved_code", "cycle", "shared_parent", "detached_menu"} {
		t.Run(kind, func(t *testing.T) {
			db := workflowTestDB(t)
			if err := db.AutoMigrate(&models.Flow{}, &models.FlowSession{}); err != nil {
				t.Fatal(err)
			}
			s := validTestFlow()
			switch kind {
			case "reserved_code":
				n := s.Nodes["start"]
				n.Options[0].Key = "0"
				s.Nodes["start"] = n
			case "cycle":
				n := s.Nodes["products"]
				n.Options = append(n.Options, flowOption{Key: "2", Label: "Kembali", Action: "goto", Target: "start"})
				s.Nodes["products"] = n
			case "shared_parent":
				s.Nodes["other"] = flowNode{Message: "Lainnya", Options: []flowOption{{Key: "1", Label: "Produk", Action: "goto", Target: "products"}}}
				n := s.Nodes["start"]
				n.Options = append(n.Options, flowOption{Key: "3", Label: "Lainnya", Action: "goto", Target: "other"})
				s.Nodes["start"] = n
			case "detached_menu":
				s.Nodes["lost"] = flowNode{Message: "Tidak terhubung"}
			}
			raw, _ := json.Marshal(s)
			w := workflowRequest(t, SaveFlow, gin.H{"enabled": true, "trigger": "menu", "structure": string(raw)}, gin.Params{{Key: "id", Value: "1"}})
			if w.Code != 400 {
				t.Fatalf("%s must be rejected before replacing the flow: %d %s", kind, w.Code, w.Body.String())
			}
		})
	}
}

func TestFlowConversationChoicesReturnExpectedOutcome(t *testing.T) {
	s := validTestFlow()
	f := models.Flow{Trigger: "menu", MatchType: "exact", DisplayMode: "auto", DelayMin: 3, DelayMax: 6}
	for _, tc := range []struct {
		name, current, input, next, reply string
		handled, handoff                  bool
	}{
		{"open", "", "menu", "start", "Pilih bantuan", true, false},
		{"submenu", "start", "1", "products", "Daftar produk", true, false},
		{"label", "start", "Produk", "products", "Daftar produk", true, false},
		{"reply_and_menu", "products", "1", "products", "Berikut katalog\n\nDaftar produk", true, false},
		{"back", "products", "0", "start", "Pilih bantuan", true, false},
		{"close_root", "start", "0", "", "Menu ditutup", true, false},
		{"exit", "products", "keluar", "", "menu ditutup", true, false},
		{"unknown_code", "products", "99", "products", "Pilihan belum dikenali", true, false},
		{"natural_question", "products", "Bagaimana cara belajar yang cocok untuk saya?", "", "", false, false},
		{"no_session", "", "1", "", "", false, false},
		{"handoff_message", "start", "2", "", "Diteruskan ke CS", true, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := advanceFlow(f, s, tc.current, tc.input, "")
			if got.nodeID != tc.next || got.handled != tc.handled || got.handoff != tc.handoff || !strings.Contains(got.reply, tc.reply) {
				t.Fatalf("unexpected conversation outcome: %+v", got)
			}
			if got.handled && (got.delayMin != 3 || got.delayMax != 6) {
				t.Fatalf("menu did not preserve the configured delivery delay: %+v", got)
			}
		})
	}
}

func TestFlowRuntimeMatchesEngineAndKeepsSessionsScoped(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.Flow{}, &models.FlowSession{}); err != nil {
		t.Fatal(err)
	}
	s := validTestFlow()
	raw, _ := json.Marshal(s)
	f := models.Flow{AgentID: 1, Enabled: true, Trigger: "menu", MatchType: "exact", DisplayMode: "auto", Structure: string(raw), DelayMin: 2, DelayMax: 4}
	if err := db.Create(&f).Error; err != nil {
		t.Fatal(err)
	}
	const sender = "628000000001"
	current := ""
	for _, input := range []struct{ text, action string }{
		{"menu", ""}, {"Produk", flowButtonID("start", s.Nodes["start"], "1")}, {"1", ""}, {"0", ""},
		{"Saya ingin informasi lebih lanjut", ""}, {"menu", ""}, {"2", ""},
	} {
		expected := advanceFlow(f, s, current, input.text, input.action)
		got := handleFlowMessage(1, sender, input.text, input.action)
		if !reflect.DeepEqual(got, expected.flowResult) {
			t.Fatalf("input=%s runtime=%+v engine=%+v", input.text, got, expected.flowResult)
		}
		current = expected.nodeID
		var sessions []models.FlowSession
		if err := db.Where("agent_id = ? AND sender = ?", 1, sender).Find(&sessions).Error; err != nil {
			t.Fatal(err)
		}
		if current == "" && len(sessions) != 0 {
			t.Fatal("natural text, exit, or handoff must end the session")
		}
		if current != "" && (len(sessions) != 1 || sessions[0].NodeID != current) {
			t.Fatalf("wrong persisted navigation state: %+v", sessions)
		}
	}
	if got := handleFlowMessage(2, sender, "menu", ""); got.handled {
		t.Fatal("another agent's flow must not run")
	}
	if got := handleFlowMessage(1, "628000000002", "1", ""); got.handled {
		t.Fatal("another customer's menu position must not leak")
	}
}

func TestFlowOldButtonsCannotChooseAnotherMenuOrChangedAction(t *testing.T) {
	s := validTestFlow()
	f := models.Flow{Trigger: "menu", MatchType: "exact", DisplayMode: "auto"}
	old := flowButtonID("start", s.Nodes["start"], "1")
	got := advanceFlow(f, s, "products", "Produk", old)
	if got.nodeID != "products" || strings.Contains(got.reply, "Berikut katalog") {
		t.Fatalf("old root button executed submenu choice: %+v", got)
	}
	changed := s.Nodes["start"]
	changed.Options[0] = flowOption{Key: "1", Label: "CS", Action: "handoff", Reply: "Pesan CS"}
	s.Nodes["start"] = changed
	got = advanceFlow(f, s, "start", "Produk", old)
	if got.handoff || got.nodeID != "start" {
		t.Fatalf("button from an older revision executed a new action: %+v", got)
	}
	for _, legacy := range []string{"flow:1", "flow:v2:bad", "flow:v2:!!!!:!!!!:bad"} {
		got = advanceFlow(f, s, "start", "CS", legacy)
		if got.handoff || got.nodeID != "start" {
			t.Fatalf("legacy/invalid button should refresh the menu: %+v", got)
		}
	}
}

func TestFlowExpiredSessionReopensOldButtonsWithoutExecutingThem(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.Flow{}, &models.FlowSession{}); err != nil {
		t.Fatal(err)
	}
	s := validTestFlow()
	raw, _ := json.Marshal(s)
	f := models.Flow{AgentID: 1, Enabled: true, Trigger: "menu", MatchType: "exact", DisplayMode: "auto", Structure: string(raw)}
	if err := db.Create(&f).Error; err != nil {
		t.Fatal(err)
	}
	if err := setFlowSession(1, "628000000001", "start"); err != nil {
		t.Fatal(err)
	}
	if err := db.Model(&models.FlowSession{}).Where("agent_id = ?", 1).Update("updated_at", time.Now().Add(-31*time.Minute)).Error; err != nil {
		t.Fatal(err)
	}
	got := handleFlowMessage(1, "628000000001", "CS", flowButtonID("start", s.Nodes["start"], "2"))
	if got.handoff || !strings.Contains(got.reply, "Sesi menu sudah berakhir") {
		t.Fatalf("expired button executed handoff: %+v", got)
	}
}

func TestFlowPreviewHasNoSessionHandoffOrMessageWrites(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.Flow{}, &models.FlowSession{}); err != nil {
		t.Fatal(err)
	}
	s := validTestFlow()
	raw, _ := json.Marshal(s)
	f := models.Flow{Trigger: "menu", MatchType: "exact", DisplayMode: "auto", Structure: string(raw), DelayMin: 3, DelayMax: 6}
	for _, input := range []struct{ node, text string }{{"", "menu"}, {"start", "1"}, {"start", "2"}, {"products", "Apa saja syaratnya?"}} {
		w := workflowRequest(t, PreviewFlow, gin.H{"config": f, "node_id": input.node, "text": input.text}, gin.Params{{Key: "id", Value: "1"}})
		if w.Code != 200 {
			t.Fatalf("preview failed: %d %s", w.Code, w.Body.String())
		}
		var response struct {
			Data struct {
				Reply   string `json:"reply"`
				NodeID  string `json:"node_id"`
				Handoff bool   `json:"handoff"`
				Handled bool   `json:"handled"`
			} `json:"data"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil {
			t.Fatal(err)
		}
		expected := advanceFlow(f, s, input.node, input.text, "")
		if response.Data.Reply != expected.reply || response.Data.NodeID != expected.nodeID || response.Data.Handoff != expected.handoff || response.Data.Handled != expected.handled {
			t.Fatalf("preview differs from runtime engine: %s", w.Body.String())
		}
	}
	for _, model := range []any{&models.Flow{}, &models.FlowSession{}, &models.Handoff{}, &models.ChatHistory{}} {
		var count int64
		if err := db.Model(model).Count(&count).Error; err != nil {
			t.Fatal(err)
		}
		if count != 0 {
			t.Fatalf("preview wrote %d rows of %T", count, model)
		}
	}
	w := workflowRequest(t, PreviewFlow, gin.H{"config": f, "text": "menu"}, gin.Params{{Key: "id", Value: "999"}})
	if w.Code != 404 {
		t.Fatalf("preview must enforce access to the agent: %d", w.Code)
	}
}

func TestFlowSaveInvalidatesOnlyChangedAgentSessions(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.Flow{}, &models.FlowSession{}); err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(validTestFlow())
	body := gin.H{"enabled": true, "trigger": "menu", "match_type": "exact", "display_mode": "auto", "structure": string(raw), "delay_min": 0, "delay_max": 0}
	params := gin.Params{{Key: "id", Value: "1"}}
	if w := workflowRequest(t, SaveFlow, body, params); w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	for _, id := range []uint{1, 2} {
		if err := setFlowSession(id, "628000000001", "products"); err != nil {
			t.Fatal(err)
		}
	}
	body["delay_min"], body["delay_max"] = 3, 6
	if w := workflowRequest(t, SaveFlow, body, params); w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	var count int64
	db.Model(&models.FlowSession{}).Count(&count)
	if count != 2 {
		t.Fatal("changing only the delay should preserve conversations")
	}
	body["trigger"] = "bantuan"
	if w := workflowRequest(t, SaveFlow, body, params); w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	var sessions []models.FlowSession
	db.Find(&sessions)
	if len(sessions) != 1 || sessions[0].AgentID != 2 {
		t.Fatalf("only edited agent sessions must be reset: %+v", sessions)
	}
}

func TestFlowStorageFailureIsNotAnEmptyConfiguration(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.Callback().Query().Before("gorm:query").Register("flow-query-error", func(tx *gorm.DB) {
		if tx.Statement.Table == "flows" {
			tx.AddError(errors.New("injected storage failure"))
		}
	}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Callback().Query().Remove("flow-query-error") })
	w := workflowRequest(t, GetFlow, nil, gin.Params{{Key: "id", Value: "1"}})
	if w.Code != 500 {
		t.Fatalf("storage failure must not look like an empty flow: %d %s", w.Code, w.Body.String())
	}
}

func TestFlowPrefixRequiresCompleteTriggerWord(t *testing.T) {
	if matchTrigger("menuju toko", "menu", "prefix") {
		t.Fatal("menuju is not the menu trigger")
	}
	if !matchTrigger("menu produk", "menu", "prefix") {
		t.Fatal("a complete trigger at the start should match")
	}
}

func TestExplicitFlowNavigationPreservesCollectionDraft(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.Flow{}, &models.FlowSession{}, &models.ProductCheckoutSession{}, &models.AIFormSession{}); err != nil {
		t.Fatal(err)
	}
	const sender = "6285727324034"
	checkout := models.ProductCheckoutSession{AgentID: 1, Sender: sender, Status: "collecting", ExpiresAt: time.Now().Add(time.Hour)}
	if err := db.Create(&checkout).Error; err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(validTestFlow())
	f := models.Flow{AgentID: 1, Enabled: true, Trigger: "menu", MatchType: "exact", DisplayMode: "text", Structure: string(raw)}
	if err := db.Create(&f).Error; err != nil {
		t.Fatal(err)
	}
	if got := handleFlowBeforeCollection(1, sender, "menu", ""); !got.handled || !strings.Contains(got.reply, "Pilih bantuan") {
		t.Fatal("explicit trigger lost to checkout")
	}
	if got := handleFlowBeforeCollection(1, sender, "1", ""); !got.handled || !strings.Contains(got.reply, "Daftar produk") {
		t.Fatal("menu choice lost to checkout")
	}
	db.First(&checkout, checkout.ID)
	if checkout.Status != "collecting" {
		t.Fatal("opening menu discarded order draft")
	}
	if got := handleFlowBeforeCollection(1, sender, "Saya mau lanjut pesanan", ""); got.handled {
		t.Fatal("free-form question trapped inside menu")
	}
	handleFlowBeforeCollection(1, sender, "menu", "")
	if got := handleFlowBeforeCollection(1, sender, "Beli", "product:1:buy"); got.handled {
		t.Fatal("product button intercepted")
	}
	var count int64
	db.Model(&models.FlowSession{}).Where("agent_id = ? AND sender = ?", 1, sender).Count(&count)
	if count != 0 {
		t.Fatal("explicit product action left stale menu navigation active")
	}
}
