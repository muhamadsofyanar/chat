package services

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/cloudwego/eino/components/model"
	"github.com/cloudwego/eino/components/tool"
	"github.com/cloudwego/eino/components/tool/utils"
	"github.com/cloudwego/eino/schema"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

func agenticTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	db, err := gorm.Open(sqlite.New(sqlite.Config{DriverName: "sqlite", DSN: "file:" + t.Name() + "?mode=memory&cache=shared&_time_format=sqlite"}), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	sqlDB, _ := db.DB()
	sqlDB.SetMaxOpenConns(1)
	t.Cleanup(func() { sqlDB.Close() })
	if err := db.AutoMigrate(&models.ChatHistory{}, &models.ConversationMemory{}, &models.Knowledge{}, &models.ProductOrder{}); err != nil {
		t.Fatal(err)
	}
	old := database.DB
	database.DB = db
	t.Cleanup(func() { database.DB = old; InvalidateKB(1) })
	return db
}

func TestRecentChatContextBoundedScopedAndOrdered(t *testing.T) {
	db := agenticTestDB(t)
	now := time.Now().Truncate(time.Second)
	rows := []models.ChatHistory{
		{AgentID: 1, Sender: "a", Message: "kedua", WAMsgID: "2", CreatedAt: now},
		{AgentID: 1, Sender: "a", Message: "pertama", WAMsgID: "1", CreatedAt: now.Add(-time.Hour)},
		{AgentID: 2, Sender: "a", Message: "rahasia akun", CreatedAt: now},
		{AgentID: 1, Sender: "b", Message: "rahasia pelanggan", CreatedAt: now},
		{AgentID: 1, Sender: "a", Message: "dicabut", Revoked: true, CreatedAt: now},
		{AgentID: 1, Sender: "a", Message: "terbaru", WAMsgID: "current", CreatedAt: now.Add(time.Second)},
	}
	if err := db.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	got, err := LoadRecentChatContext(context.Background(), db, 1, "a", []string{"current"})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0].Message != "pertama" || got[1].Message != "kedua" {
		t.Fatalf("konteks tidak benar: %+v", got)
	}
	huge := SelectChatContext([]models.ChatHistory{{Message: strings.Repeat("🙂", 10000)}}, 100)
	if len(huge) != 1 || len(huge[0].Message) > 68 {
		t.Fatal("pesan besar melampaui budget")
	}
}

func TestAgentHistoryToolsEnforceServerScopeAndDryRun(t *testing.T) {
	db := agenticTestDB(t)
	rows := []models.ChatHistory{{AgentID: 1, Sender: "a", Message: "pesanan milik A"}, {AgentID: 1, Sender: "b", Message: "pesanan rahasia B"}, {AgentID: 2, Sender: "a", Message: "pesanan rahasia tenant"}}
	if err := db.Create(&rows).Error; err != nil {
		t.Fatal(err)
	}
	for _, dry := range []bool{false, true} {
		state := &agentTurnState{}
		tools, err := makeAgentTools(1, ChatOptions{Sender: "a", DryRun: dry}, state)
		if err != nil {
			t.Fatal(err)
		}
		for _, base := range tools {
			info, _ := base.Info(context.Background())
			if info.Name != "search_chat_history" {
				continue
			}
			out, err := base.(tool.InvokableTool).InvokableRun(context.Background(), `{"query":"pesanan","sender":"b","agent_id":2}`)
			if err != nil {
				t.Fatal(err)
			}
			if strings.Contains(out, "rahasia") {
				t.Fatalf("scope bocor: %s", out)
			}
			if !dry && !strings.Contains(out, "milik A") {
				t.Fatalf("riwayat sendiri tidak ditemukan: %s", out)
			}
			if dry && strings.Contains(out, "milik A") {
				t.Fatal("simulator membaca pelanggan nyata")
			}
		}
	}
}

type scriptedAgentModel struct {
	loop    bool
	timeout bool
	bound   bool
}

func (m *scriptedAgentModel) WithTools(t []*schema.ToolInfo) (model.ToolCallingChatModel, error) {
	copy := *m
	copy.bound = len(t) > 0
	return &copy, nil
}
func (m *scriptedAgentModel) Stream(context.Context, []*schema.Message, ...model.Option) (*schema.StreamReader[*schema.Message], error) {
	return nil, errors.New("unused")
}
func (m *scriptedAgentModel) Generate(ctx context.Context, in []*schema.Message, _ ...model.Option) (*schema.Message, error) {
	if m.timeout {
		<-ctx.Done()
		return nil, ctx.Err()
	}
	if !m.bound {
		return nil, errors.New("tools not bound")
	}
	if !m.loop && in[len(in)-1].Role == schema.Tool {
		if !strings.Contains(in[len(in)-1].Content, "75000") {
			return nil, errors.New("tool result missing")
		}
		return schema.AssistantMessage("Harga Rp75.000.", nil), nil
	}
	return schema.AssistantMessage("", []schema.ToolCall{{ID: "lookup", Type: "function", Function: schema.FunctionCall{Name: "lookup", Arguments: `{"query":"kaos"}`}}}), nil
}

func TestEinoToolLoopLimitsAndCancellation(t *testing.T) {
	lookup, err := utils.InferTool("lookup", "harga produk", func(context.Context, agentToolInput) (map[string]int, error) {
		return map[string]int{"price": 75000}, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	msgs := []*schema.Message{schema.UserMessage("Harga kaos?")}
	out, err := executeEino(context.Background(), &scriptedAgentModel{}, []tool.BaseTool{lookup}, msgs)
	if err != nil || out.Content != "Harga Rp75.000." {
		t.Fatalf("loop gagal: %v %+v", err, out)
	}
	if _, err = executeEino(context.Background(), &scriptedAgentModel{loop: true}, []tool.BaseTool{lookup}, msgs); err == nil {
		t.Fatal("loop tanpa batas")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Millisecond)
	defer cancel()
	if _, err = executeEino(ctx, &scriptedAgentModel{timeout: true}, []tool.BaseTool{lookup}, msgs); err == nil {
		t.Fatal("deadline diabaikan")
	}
	state := &agentTurnState{}
	for i := 0; i < 6; i++ {
		if err := state.reserveTool("lookup"); err != nil {
			t.Fatal(err)
		}
	}
	if state.reserveTool("seventh") == nil {
		t.Fatal("budget tools diabaikan")
	}
}

func TestMemoryBackfillInvalidatesSummaryWithoutDeletingIt(t *testing.T) {
	db := agenticTestDB(t)
	mem := models.ConversationMemory{AgentID: 1, Sender: "a", Summary: "alamat terbaru", SummaryComplete: true}
	if err := db.Create(&mem).Error; err != nil {
		t.Fatal(err)
	}
	if !MemoryIsCurrent(mem) {
		t.Fatal("memori valid ditolak")
	}
	if err := InvalidateConversationMemory(db, 1, "a"); err != nil {
		t.Fatal(err)
	}
	db.First(&mem, mem.ID)
	if MemoryIsCurrent(mem) || mem.Summary != "alamat terbaru" || mem.HistoryRevision != 1 {
		t.Fatalf("invalidasi salah: %+v", mem)
	}
}

func TestResponseLengthRespectsExplicitCustomerPreference(t *testing.T) {
	base := selectAIResponsePolicy("harga?", "harga?", "", 1)
	if got := responsePolicyForLength(base, "detailed", "jawab singkat saja"); got.MaxRunes != 500 {
		t.Fatal(got)
	}
	if got := responsePolicyForLength(base, "short", "jelaskan secara detail"); got.MaxRunes != 2600 {
		t.Fatal(got)
	}
}

func TestAgentGroundingDoesNotUseHistoricalPricesAsCurrentFacts(t *testing.T) {
	state := &agentTurnState{chatEvidence: "Kemarin pelanggan menyebut harga Rp99.000"}
	if evidence := state.groundingEvidence("Berapa harga kaos sekarang?"); evidence != "" {
		t.Fatalf("harga lama menjadi fakta resmi: %s", evidence)
	}
	if evidence := state.groundingEvidence("Harga berapa yang saya sebut di chat kemarin?"); !strings.Contains(evidence, "99.000") {
		t.Fatal("bukti percakapan tidak tersedia untuk pertanyaan ingatan")
	}
	state.businessEvidence = "Harga katalog Rp75.000"
	if evidence := state.groundingEvidence("Harga yang saya sebut kemarin masih berlaku?"); evidence != state.businessEvidence {
		t.Fatal("permintaan validasi harga saat ini memakai bukti lama")
	}
}

func TestKnowledgeNumericConflictSurvivesNearDuplicateRemoval(t *testing.T) {
	items := []KBItem{
		{K: models.Knowledge{ID: 1, Question: "Berapa harga paket premium?", Answer: "Harga paket premium lengkap untuk semua pelanggan Rp75.000 per bulan.", Scope: "general", Source: "manual", CreatedAt: time.Now()}},
		{K: models.Knowledge{ID: 2, Question: "Berapa harga paket premium?", Answer: "Harga paket premium lengkap untuk semua pelanggan Rp99.000 per bulan.", Scope: "general", Source: "manual", CreatedAt: time.Now()}},
	}
	_, mode, _ := selectKnowledgeAdvancedContext(context.Background(), "Berapa harga paket premium?", items)
	if !strings.Contains(mode, "conflict") {
		t.Fatalf("konflik hilang saat dedupe: %s", mode)
	}
}

func TestHistoryKeepsInboundButExcludesUnsentOutboundReply(t *testing.T) {
	db := agenticTestDB(t)
	row := models.ChatHistory{AgentID: 1, Sender: "a", Message: "Alamat saya Bandung", Reply: "Pesanan sudah dikirim", DeliveryStatus: "pending_retry", CreatedAt: time.Now()}
	if err := db.Create(&row).Error; err != nil {
		t.Fatal(err)
	}
	rows, err := LoadRecentChatContext(context.Background(), db, 1, "a", nil)
	if err != nil || len(rows) != 1 || rows[0].Message != row.Message || rows[0].Reply != "" {
		t.Fatalf("konteks kirim gagal: %+v %v", rows, err)
	}
	state := &agentTurnState{}
	state.historyResult([]models.ChatHistory{row})
	if strings.Contains(state.chatEvidence, row.Reply) || !strings.Contains(state.chatEvidence, row.Message) {
		t.Fatal("history tool menyertakan jawaban yang belum terkirim")
	}
}
