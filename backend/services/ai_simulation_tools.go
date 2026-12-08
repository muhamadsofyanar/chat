// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/cloudwego/eino/components/tool"
)

// Wrap actual invocations, including tool rejections and failed argument
// decoding. Do not invent progress stages or expose model reasoning text.
type simulationTool struct{ tool.InvokableTool }

func simulationTools(in []tool.BaseTool) []tool.BaseTool {
	for i, base := range in {
		if invoke, ok := base.(tool.InvokableTool); ok {
			in[i] = &simulationTool{invoke}
		}
	}
	return in
}

func simulationErrorCode(err error) string {
	if err == nil {
		return ""
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return "deadline_exceeded"
	}
	if errors.Is(err, context.Canceled) {
		return "request_cancelled"
	}
	for _, code := range []string{"provider_credit_exhausted", "provider_authentication_failed", "context_budget_exhausted", "tool_budget_exhausted", "model_call_budget_exhausted", "knowledge_unavailable", "knowledge_changed"} {
		if strings.Contains(err.Error(), code) {
			return code
		}
	}
	if strings.Contains(err.Error(), "402") {
		return "provider_credit_exhausted"
	}
	if strings.Contains(err.Error(), "401") {
		return "provider_authentication_failed"
	}
	return "execution_failed"
}

func (t *simulationTool) InvokableRun(ctx context.Context, args string, opts ...tool.Option) (string, error) {
	r, _ := ctx.Value(simulationRecorderKey{}).(*SimulationRecorder)
	if r == nil {
		return t.InvokableTool.InvokableRun(ctx, args, opts...)
	}
	info, err := t.Info(ctx)
	if err != nil {
		return "", err
	}
	startedData := map[string]any{"input_bytes": len(args)}
	if r.includeContent {
		var input any
		if json.Unmarshal([]byte(args), &input) != nil {
			input = "[invalid JSON arguments]"
		}
		startedData["input"] = input
	}
	RecordSimulationEvent(ctx, "tool_started", info.Name, "running", startedData)
	start := time.Now()
	out, err := t.InvokableTool.InvokableRun(ctx, args, opts...)
	data := map[string]any{"duration_ms": time.Since(start).Milliseconds(), "output_bytes": len(out)}
	status := "completed"
	if err != nil {
		status = "error"
		data["issue"] = simulationErrorCode(err)
	} else {
		var result map[string]any
		if json.Unmarshal([]byte(out), &result) == nil {
			if r.includeContent {
				data["output"] = result
			}
			if approved, ok := result["approved"].(bool); ok && !approved {
				status = "rejected"
				data["issue"] = result["issue"]
			}
			if issue, ok := result["issue"].(string); ok && (issue == "tool_budget_exhausted" || issue == "knowledge_unavailable" || issue == "knowledge_changed") {
				status = "rejected"
				data["issue"] = issue
			}
			if r.includeContent && result["notice"] != nil {
				data["notice"] = result["notice"]
			}
		} else {
			data["output"] = "[non-JSON tool result]"
		}
	}
	RecordSimulationEvent(ctx, "tool_completed", info.Name, status, data)
	return out, err
}
