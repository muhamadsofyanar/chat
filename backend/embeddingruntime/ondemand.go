// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package embeddingruntime

import (
	"context"
	"errors"
	"os"
	"sync"
	"time"
)

type Endpoint struct{ BaseURL, Token string }

// OnDemand shares worker startup across callers. Each caller holds a lease
// through inference so idle shutdown cannot interrupt an active request.
type OnDemand struct {
	parent  context.Context
	idle    time.Duration
	run     func(context.Context, func(string, string)) error
	onReady func()

	mu         sync.Mutex
	disabled   bool
	current    *workerSession
	retryAfter time.Time
}

type workerSession struct {
	ctx         context.Context
	cancel      context.CancelFunc
	ready, done chan struct{}
	endpoint    Endpoint
	err         error
	users       int
	timer       *time.Timer
}

const standbyMessage = "Model akan dimuat saat pencarian atau pengindeksan membutuhkannya."

func NewOnDemand(ctx context.Context, onReady func()) *OnDemand {
	idle, err := time.ParseDuration(os.Getenv("CHATLOOP_EMBEDDING_IDLE_TIMEOUT"))
	if err != nil || idle <= 0 {
		idle = time.Minute
	}
	setState("idle", standbyMessage)
	return &OnDemand{parent: ctx, idle: idle, run: runOnce, onReady: onReady}
}

func (m *OnDemand) Enabled() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return !m.disabled
}

// A manual opt-out stops downloads and inference too. Callers fall back to
// keywords. Re-enabling stays lazy and Acquire waits for the old process to exit.
func (m *OnDemand) SetEnabled(enabled bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if enabled == !m.disabled {
		return
	}
	m.disabled = !enabled
	if m.disabled {
		if m.current != nil {
			m.current.cancel()
		}
		setState("disabled", "Pencarian menggunakan kata kunci.")
	} else {
		m.retryAfter = time.Time{}
		setState("idle", standbyMessage)
	}
}

func (m *OnDemand) Acquire(ctx context.Context) (Endpoint, func(), error) {
	for {
		if err := ctx.Err(); err != nil {
			return Endpoint{}, nil, err
		}
		m.mu.Lock()
		if m.disabled {
			m.mu.Unlock()
			return Endpoint{}, nil, errors.New("pencarian berdasarkan makna nonaktif")
		}
		if err := m.parent.Err(); err != nil {
			m.mu.Unlock()
			return Endpoint{}, nil, err
		}
		s := m.current
		if s == nil {
			if time.Now().Before(m.retryAfter) {
				m.mu.Unlock()
				return Endpoint{}, nil, errors.New("mesin pencarian lokal belum siap")
			}
			workerCtx, cancel := context.WithCancel(m.parent)
			s = &workerSession{ctx: workerCtx, cancel: cancel, ready: make(chan struct{}), done: make(chan struct{})}
			m.current = s
			setState("preparing", "Menyiapkan mesin pencarian lokal. Instalasi pertama memerlukan internet.")
			go m.serve(s)
		} else if s.ctx.Err() != nil {
			// Let the old OS process exit before starting another against the same cache.
			m.mu.Unlock()
			select {
			case <-ctx.Done():
				return Endpoint{}, nil, ctx.Err()
			case <-s.done:
				continue
			}
		}
		s.users++
		if s.timer != nil {
			s.timer.Stop()
			s.timer = nil
		}
		m.mu.Unlock()
		var err error
		select {
		case <-s.ready:
			if err = ctx.Err(); err == nil {
				err = s.ctx.Err()
			}
			if err == nil {
				return s.endpoint, sync.OnceFunc(func() { m.release(s) }), nil
			}
		case <-s.done:
			err = s.err
		case <-ctx.Done():
			err = ctx.Err()
		}
		m.release(s)
		return Endpoint{}, nil, err
	}
}

func (m *OnDemand) serve(s *workerSession) {
	err := m.run(s.ctx, func(url, token string) {
		m.mu.Lock()
		if s.ctx.Err() != nil {
			m.mu.Unlock()
			return
		}
		s.endpoint = Endpoint{BaseURL: url, Token: token}
		close(s.ready)
		m.armIdleTimer(s)
		m.mu.Unlock()
		if m.onReady != nil {
			m.onReady()
		}
	})
	m.mu.Lock()
	defer m.mu.Unlock()
	switch {
	case m.disabled:
		err = context.Canceled
		setState("disabled", "Pencarian menggunakan kata kunci.")
	case m.parent.Err() != nil:
		err = m.parent.Err()
		setState("stopped", "Pencarian lokal berhenti.")
	case s.ctx.Err() != nil:
		err = s.ctx.Err()
		setState("idle", standbyMessage)
	default:
		if err == nil {
			err = errors.New("proses embedding berhenti")
		}
		m.retryAfter = time.Now().Add(30 * time.Second)
		setState("error", workerErrorMessage(err, "Permintaan berikutnya dapat mencoba lagi setelah jeda singkat."))
	}
	s.cancel()
	if s.timer != nil {
		s.timer.Stop()
	}
	s.err = err
	m.current = nil
	close(s.done)
}

func (m *OnDemand) release(s *workerSession) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s.users--
	m.armIdleTimer(s)
}

// Called with m.mu held. Finish a first-time download even if the initiating
// search timed out. Once ready, an unused worker gets the same idle deadline.
func (m *OnDemand) armIdleTimer(s *workerSession) {
	if m.current != s || s.users != 0 || s.endpoint.BaseURL == "" || s.ctx.Err() != nil {
		return
	}
	var timer *time.Timer
	timer = time.AfterFunc(m.idle, func() {
		m.mu.Lock()
		defer m.mu.Unlock()
		if m.current == s && s.timer == timer && s.users == 0 {
			s.cancel()
		}
	})
	s.timer = timer
}
