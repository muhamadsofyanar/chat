// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"context"
	"errors"
	"fmt"
	"sync"
)

// An Eino step is a graph-node execution, not a provider request. Planning,
// unchecked-answer recovery, evidence review and verdict repair all share this
// per-turn ceiling. The graph also reserves an application-only finalization
// node. This is an application guard, not a latency or cost SLO.
const maxAgentModelCalls = 16

var errAgentModelBudget = errors.New("model_call_budget_exhausted")

// Shared by the unbound evidence reviewer and every WithTools model clone for
// one customer turn. Failed provider attempts also consume a slot; rebinding
// tools and nested review/recovery must not reset the allowance.
type agentModelBudget struct {
	mu    sync.Mutex
	calls int
}

func (b *agentModelBudget) reserve(ctx context.Context) (int, error) {
	if b == nil {
		return 0, ctx.Err()
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return b.calls, err
	}
	if b.calls >= maxAgentModelCalls {
		return b.calls, errAgentModelBudget
	}
	b.calls++
	return b.calls, nil
}

func (b *agentModelBudget) count() int {
	if b == nil {
		return 0
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.calls
}

// Preserve only safe, recognizable causes. A raw provider error can contain
// request content or a URL, so it is never included in this public message.
func safeAgentRuntimeError(err error) error {
	const message = "agent belum bisa menyelesaikan pemeriksaan"
	for _, cause := range []error{context.Canceled, context.DeadlineExceeded, errAgentModelBudget} {
		if errors.Is(err, cause) {
			return fmt.Errorf("%s: %w", message, cause)
		}
	}
	return errors.New(message)
}
