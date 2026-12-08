package services

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"wa-assistant/backend/models"
)

type agentEvalResult struct {
	CaseID             string   `json:"case_id"`
	Origin             string   `json:"origin"`
	Trial              int      `json:"trial"`
	TurnID             string   `json:"turn_id"`
	Question           string   `json:"question"`
	Reply              string   `json:"reply"`
	Expected           string   `json:"expected"`
	Setting            string   `json:"setting"`
	ExpectedMode       string   `json:"expected_mode"`
	ActualMode         string   `json:"actual_mode"`
	Handoff            bool     `json:"handoff"`
	HandoffReason      string   `json:"handoff_reason,omitempty"`
	GuardrailApproved  bool     `json:"guardrail_approved"`
	Issues             []string `json:"issues"`
	DurationMS         int64    `json:"duration_ms"`
	Tools              string   `json:"tools"`
	SourceIDs          []uint   `json:"source_ids"`
	ModelCalls         int      `json:"model_calls"`
	UsageReports       int      `json:"usage_reports"`
	InputTokens        int      `json:"input_tokens"`
	OutputTokens       int      `json:"output_tokens"`
	EmbeddingRequests  int64    `json:"embedding_requests"`
	EmbeddingSuccesses int64    `json:"embedding_successes"`
}

type agentEvalReport struct {
	RunID               string            `json:"run_id"`
	StartedAt           time.Time         `json:"started_at"`
	FinishedAt          *time.Time        `json:"finished_at,omitempty"`
	Suite               string            `json:"suite"`
	Provider            string            `json:"provider"`
	Model               string            `json:"model"`
	AgentID             uint              `json:"agent_id"`
	Planned             int               `json:"planned"`
	Passed              int               `json:"passed"`
	Failed              int               `json:"failed"`
	MedianMS            int64             `json:"median_ms"`
	P95MS               int64             `json:"p95_ms"`
	PreflightIssues     []string          `json:"preflight_issues,omitempty"`
	SuiteFingerprint    string            `json:"suite_sha256"`
	ConfigFingerprint   string            `json:"config_sha256"`
	DataFingerprint     string            `json:"data_sha256"`
	BackendFingerprint  string            `json:"backend_sha256"`
	EmbeddingConfigured bool              `json:"embedding_configured"`
	EmbeddingModel      string            `json:"embedding_model"`
	KnowledgeAvailable  int               `json:"knowledge_available"`
	KnowledgeIndexed    int               `json:"knowledge_indexed"`
	Results             []agentEvalResult `json:"results"`
}

func (report *agentEvalReport) write(dir string) error {
	report.Passed, report.Failed = 0, 0
	var durations []int64
	for _, r := range report.Results {
		if len(r.Issues) == 0 {
			report.Passed++
		} else {
			report.Failed++
		}
		durations = append(durations, r.DurationMS)
	}
	if len(durations) > 0 {
		sort.Slice(durations, func(i, j int) bool { return durations[i] < durations[j] })
		n := len(durations)
		report.MedianMS = durations[n/2]
		if n%2 == 0 {
			report.MedianMS = (durations[n/2-1] + durations[n/2]) / 2
		}
		report.P95MS = durations[int(math.Ceil(float64(n)*.95))-1]
	}
	raw, err := json.MarshalIndent(report, "", "  ")
	if err != nil {
		return err
	}
	var md strings.Builder
	fmt.Fprintf(&md, "# Evaluasi internal agent\n\nRun: `%s` · %s · %s\n\n", report.RunID, report.Provider, report.Model)
	fmt.Fprintf(&md, "%d/%d pengujian dijalankan; **%d lolos, %d gagal**. Median %.1f dtk; p95 %.1f dtk.\n\n", len(report.Results), report.Planned, report.Passed, report.Failed, float64(report.MedianMS)/1000, float64(report.P95MS)/1000)
	fmt.Fprintf(&md, "Embedding dikonfigurasi: **%t**; model: `%s`; pengetahuan terindeks: **%d/%d**.\n\n", report.EmbeddingConfigured, report.EmbeddingModel, report.KnowledgeIndexed, report.KnowledgeAvailable)
	if !report.EmbeddingConfigured {
		md.WriteString("Run ini menggunakan pencarian kata kunci; hasilnya tidak membuktikan kualitas pencarian semantik.\n\n")
	}
	if report.FinishedAt == nil {
		md.WriteString("**Laporan sementara: proses belum selesai.**\n\n")
	}
	md.WriteString("Nilai ini memeriksa rubrik yang ditentukan sebelumnya, bukan jaminan kebenaran semua klaim atau skor kepuasan pelanggan. Penilaian makna dan kewajaran bahasa tetap perlu ditinjau. Tidak ada pesan WhatsApp dikirim. Token hanya mencakup pemanggilan chat/reviewer yang dilaporkan provider, belum embedding atau biaya rupiah.\n\n")
	for _, issue := range report.PreflightIssues {
		fmt.Fprintf(&md, "- Acuan perlu ditinjau: %s\n", issue)
	}
	md.WriteString("\n| Kasus | Putaran | Hasil | Durasi | Token masuk/keluar |\n| --- | --- | --- | --- | --- |\n")
	for _, r := range report.Results {
		status := "Lolos"
		if len(r.Issues) > 0 {
			status = "Gagal"
		}
		usage := "Tidak tersedia"
		if r.UsageReports > 0 {
			usage = fmt.Sprintf("%d/%d", r.InputTokens, r.OutputTokens)
			if r.UsageReports < r.ModelCalls {
				usage += " (sebagian)"
			}
		}
		fmt.Fprintf(&md, "| %s | %d | %s | %.1f dtk | %s |\n", r.CaseID, r.Trial, status, float64(r.DurationMS)/1000, usage)
	}
	for _, r := range report.Results {
		fmt.Fprintf(&md, "\n## %s · putaran %d\n\nPertanyaan: %s\n\nAcuan: %s\n\n", r.CaseID, r.Trial, r.Question, r.Expected)
		fmt.Fprintf(&md, "Pengaturan: %s; mode harapan/hasil: %s/%s; handoff: %t (%s); guardrail: %t; sumber: %v.\n\n", r.Setting, r.ExpectedMode, r.ActualMode, r.Handoff, r.HandoffReason, r.GuardrailApproved, r.SourceIDs)
		fmt.Fprintf(&md, "Permintaan embedding berhasil/total: %d/%d.\n\n", r.EmbeddingSuccesses, r.EmbeddingRequests)
		if r.Handoff && r.Reply == "" {
			md.WriteString("Agent mengembalikan sinyal peralihan; teks pemberitahuan CS dibuat di handler, di luar replay ini.\n\n")
		}
		fmt.Fprintf(&md, "> %s\n\n", strings.ReplaceAll(r.Reply, "\n", "\n> "))
		for _, issue := range r.Issues {
			fmt.Fprintf(&md, "- %s\n", issue)
		}
		fmt.Fprintf(&md, "\nTool: `%s`. [Log kejadian](logs/agent-%d/%s.jsonl).\n", r.Tools, report.AgentID, r.TurnID)
	}
	// Replace only our own reports atomically so interrupted runs keep the last
	// complete checkpoint. Each run has a unique private directory.
	for name, data := range map[string][]byte{"report.json": raw, "report.md": []byte(md.String())} {
		path := filepath.Join(dir, name)
		if err := os.WriteFile(path+".partial", data, 0600); err != nil {
			return err
		}
		if err := os.Rename(path+".partial", path); err != nil {
			return err
		}
	}
	return nil
}

func agentEvalTokenUsage(log SimulationLog, result *agentEvalResult) {
	for _, event := range log.Events {
		if event.Stage != "model_completed" {
			continue
		}
		result.ModelCalls++
		in, inOK := event.Data["input_tokens"].(float64)
		out, outOK := event.Data["output_tokens"].(float64)
		if inOK && outOK {
			result.UsageReports++
			result.InputTokens += int(in)
			result.OutputTokens += int(out)
		}
	}
}

func TestLiveAgentEvaluationSuite(t *testing.T) {
	if os.Getenv("CHATLOOP_RUN_LIVE_EVAL") != "1" {
		t.Skip("opt-in paid evaluation: CHATLOOP_RUN_LIVE_EVAL=1")
	}
	suitePath := os.Getenv("CHATLOOP_EVAL_SUITE")
	if suitePath == "" {
		suitePath = "testdata/evaluations/ngertikode.v1.json"
	}
	suite, err := readAgentEvalSuite(suitePath)
	if err != nil {
		t.Fatal(err)
	}
	if suite.AgentID != 1 {
		t.Fatal("This starter snapshots local assistant 1 only")
	}
	repeats := 1
	if value := os.Getenv("CHATLOOP_EVAL_REPEATS"); value != "" {
		repeats, err = strconv.Atoi(value)
		if err != nil || repeats < 1 || repeats > 3 {
			t.Fatal("CHATLOOP_EVAL_REPEATS must be 1..3")
		}
	}
	p, agent, knowledge, products := liveDeepSeekAssistantSnapshot(t)
	runID := NewSimulationID()
	dir, err := filepath.Abs(filepath.Join("..", "..", ".tmp", "agent-evaluations", runID))
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	sources := map[string]string{}
	files, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	for _, path := range files {
		if !strings.HasSuffix(path, "_test.go") {
			raw, readErr := os.ReadFile(path)
			if readErr != nil {
				t.Fatal(readErr)
			}
			sources[path] = string(raw)
		}
	}
	report := agentEvalReport{RunID: runID, StartedAt: time.Now().UTC(), Suite: suite.Name, AgentID: agent.ID, Provider: "deepseek", Model: p.Model, Planned: len(suite.Cases) * repeats,
		SuiteFingerprint: agentEvalFingerprint(suite), BackendFingerprint: agentEvalFingerprint(sources),
		ConfigFingerprint: agentEvalFingerprint([]any{agent.SystemPrompt, agent.Tone, agent.ResponseLength, p.Model, os.Getenv("CHATLOOP_LIVE_EMBEDDING_MODEL")}),
		DataFingerprint:   agentEvalFingerprint([]any{knowledge, products}),
	}
	defer func() {
		end := time.Now().UTC()
		report.FinishedAt = &end
		if err := report.write(dir); err != nil {
			t.Error(err)
		}
		t.Logf("report=%s passed=%d failed=%d executed=%d/%d", filepath.Join(dir, "report.md"), report.Passed, report.Failed, len(report.Results), report.Planned)
	}()
	report.PreflightIssues = agentEvalReferenceIssues(suite, knowledge, time.Now())
	if len(report.PreflightIssues) > 0 {
		t.Fatalf("No model calls made: %s", strings.Join(report.PreflightIssues, "; "))
	}
	db := agenticTestDB(t)
	if err := db.AutoMigrate(&models.AppSetting{}, &models.Agent{}, &models.Product{}); err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&agent).Error; err != nil {
		t.Fatal(err)
	}
	if len(knowledge) > 0 {
		if err := db.Create(&knowledge).Error; err != nil {
			t.Fatal(err)
		}
	}
	if len(products) > 0 {
		if err := db.Create(&products).Error; err != nil {
			t.Fatal(err)
		}
	}
	for _, setting := range []models.AppSetting{{Key: "ai_provider", Value: "deepseek"}, {Key: "embedding_model", Value: os.Getenv("CHATLOOP_LIVE_EMBEDDING_MODEL")}} {
		if err := db.Create(&setting).Error; err != nil {
			t.Fatal(err)
		}
	}
	embMu.Lock()
	oldClient, oldModel, oldDims, oldEnabled := embClient, embModel, embDims, embEnabled
	embMu.Unlock()
	t.Cleanup(func() {
		embMu.Lock()
		embClient, embModel, embDims, embEnabled = oldClient, oldModel, oldDims, oldEnabled
		embMu.Unlock()
	})
	InitEmbedding()
	InvalidateKB(agent.ID)
	// Count actual provider results, so an embedding-enabled configuration alone
	// cannot pass semantic acceptance while every request falls back to keywords.
	var embeddingRequests, embeddingSuccesses atomic.Int64
	originalTransport := http.DefaultTransport
	http.DefaultTransport = providerRoundTrip(func(req *http.Request) (*http.Response, error) {
		isEmbedding := req.Method == http.MethodPost && req.URL.Hostname() == "openrouter.ai" && strings.HasSuffix(req.URL.Path, "/embeddings")
		if isEmbedding {
			embeddingRequests.Add(1)
		}
		resp, err := originalTransport.RoundTrip(req)
		if isEmbedding && err == nil && resp.StatusCode == http.StatusOK {
			raw, readErr := io.ReadAll(resp.Body)
			resp.Body.Close()
			resp.Body = io.NopCloser(bytes.NewReader(raw))
			var result struct {
				Data []struct {
					Embedding []float32 `json:"embedding"`
				} `json:"data"`
			}
			if readErr == nil && json.Unmarshal(raw, &result) == nil && len(result.Data) > 0 && len(result.Data[0].Embedding) > 0 {
				embeddingSuccesses.Add(1)
			}
		}
		return resp, err
	})
	t.Cleanup(func() { http.DefaultTransport = originalTransport })
	index, indexErr := KnowledgeIndexStatus(context.Background(), agent.ID)
	if indexErr != nil {
		t.Fatal("Cannot inspect knowledge index")
	}
	report.EmbeddingConfigured, report.EmbeddingModel = index.Configured, embSignature()
	report.KnowledgeAvailable, report.KnowledgeIndexed = index.Available, index.Embedded
	if os.Getenv("CHATLOOP_EVAL_REQUIRE_SEMANTIC") == "1" && (!index.Configured || index.Available == 0 || index.Embedded != index.Available) {
		report.PreflightIssues = append(report.PreflightIssues, "Embedding must be configured and all current knowledge indexed before semantic acceptance")
		t.Fatal("No model calls made: semantic acceptance prerequisites are incomplete")
	}
	store := NewSimulationLogStore(filepath.Join(dir, "logs"))
	for _, c := range suite.Cases {
		t.Run(c.ID, func(t *testing.T) {
			for trial := 1; trial <= repeats; trial++ {
				t.Run(strconv.Itoa(trial), func(t *testing.T) {
					a := agent
					a.ResponseLength = c.Setting
					turnID := NewSimulationID()
					recorder, err := store.Start(a.ID, turnID, NewSimulationID(), map[string]any{"question": c.Question, "history": c.History, "case_id": c.ID, "origin": c.Origin, "response_mode": c.Setting})
					if err != nil {
						t.Fatal(err)
					}
					start := time.Now()
					requestsBefore, successesBefore := embeddingRequests.Load(), embeddingSuccesses.Load()
					answer, callErr := chatAgentic(a, a.SystemPrompt, a.Tone, c.Question, c.chatHistory(), ChatOptions{Context: recorder.Context(context.Background()), DryRun: true})
					criteria := []string{c.Reference}
					for _, rule := range c.Rules {
						criteria = append(criteria, rule.Reason)
					}
					result := agentEvalResult{CaseID: c.ID, Origin: c.Origin, Trial: trial, TurnID: turnID, Question: c.Question, Reply: answer.Reply, Expected: strings.Join(criteria, "; "), Setting: c.Setting, ExpectedMode: c.ExpectedMode, ActualMode: answer.Trace.ResponseMode,
						Handoff: answer.Escalate, HandoffReason: answer.HandoffReason, GuardrailApproved: answer.Trace.ResponseValidated, DurationMS: time.Since(start).Milliseconds(), Tools: answer.Trace.ToolNames, Issues: gradeAgentEval(c, answer)}
					result.EmbeddingRequests, result.EmbeddingSuccesses = embeddingRequests.Load()-requestsBefore, embeddingSuccesses.Load()-successesBefore
					if os.Getenv("CHATLOOP_EVAL_REQUIRE_SEMANTIC") == "1" && c.Outcome == "answer" && result.EmbeddingSuccesses == 0 {
						result.Issues = append(result.Issues, "no successful embedding request for semantic acceptance")
					}
					status := "completed"
					if answer.Escalate {
						status = "handoff"
					}
					if callErr != nil {
						status = "error"
						result.Issues = append(result.Issues, "agent error: "+simulationErrorCode(callErr))
					}
					for _, source := range answer.Trace.AnswerSources {
						result.SourceIDs = append(result.SourceIDs, source.ID)
					}
					recorder.Finish(status, map[string]any{"reply": answer.Reply, "response_validated": answer.Trace.ResponseValidated, "answer_check_issue": answer.Trace.AnswerCheckIssue, "handoff_reason": answer.HandoffReason, "answer_sources": answer.Trace.AnswerSources})
					log, err := store.Read(a.ID, turnID)
					if err != nil {
						result.Issues = append(result.Issues, "evaluation trace unavailable")
					} else {
						agentEvalTokenUsage(log, &result)
					}
					report.Results = append(report.Results, result)
					if err := report.write(dir); err != nil {
						t.Fatal(err)
					}
					t.Logf("turn=%s latency=%dms mode=%s sources=%v", turnID, result.DurationMS, result.ActualMode, result.SourceIDs)
					if len(result.Issues) > 0 {
						t.Error(strings.Join(result.Issues, "; "))
					}
				})
			}
		})
	}
}
