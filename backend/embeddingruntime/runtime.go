// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

// Package embeddingruntime manages the local model independently of WhatsApp.
package embeddingruntime

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"wa-assistant/backend/processutil"
)

const Model = "google/embeddinggemma-2"
const Signature = "embeddinggemma-2:onnx-q8:daa72c512439:retrieval-v1:768"

//go:embed assets/package.json assets/package-lock.json assets/worker.mjs
var assets embed.FS

type Info struct {
	Model      string `json:"model"`
	State      string `json:"state"`
	Message    string `json:"message"`
	Dimensions int    `json:"dimensions"`
	Local      bool   `json:"local"`
}

var status = struct {
	sync.RWMutex
	info Info
}{info: Info{Model: Model, State: "idle", Message: standbyMessage, Dimensions: 768, Local: true}}

func Status() Info { status.RLock(); defer status.RUnlock(); return status.info }
func setState(state, message string) {
	status.Lock()
	status.info.State, status.info.Message = state, message
	status.Unlock()
}

// Run restarts a failed worker and always ends with its parent context. The
// callbacks attach/detach the private loopback client; no public port is used.
func Run(ctx context.Context, ready func(baseURL, token string), stopped func()) {
	for ctx.Err() == nil {
		setState("preparing", "Menyiapkan mesin pencarian lokal. Instalasi pertama memerlukan internet.")
		err := runOnce(ctx, ready)
		stopped()
		if ctx.Err() != nil {
			setState("stopped", "Pencarian lokal berhenti.")
			return
		}
		setState("error", workerErrorMessage(err, "Sistem akan mencoba lagi otomatis."))
		timer := time.NewTimer(30 * time.Second)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}

func workerErrorMessage(err error, retry string) string {
	if err != nil && strings.Contains(err.Error(), "unsupported platform") {
		return "Embedding lokal memerlukan Windows x64, macOS, atau Linux glibc x64/ARM64."
	}
	return "Pencarian lokal belum siap. Periksa koneksi internet dan ruang penyimpanan. " + retry
}

func runOnce(ctx context.Context, ready func(string, string)) error {
	root := os.Getenv("CHATLOOP_EMBEDDING_DIR")
	if root == "" {
		root = filepath.Join("data", "embeddinggemma-2")
	}
	root, err := filepath.Abs(root)
	if err != nil {
		return err
	}
	if err = os.MkdirAll(root, 0700); err != nil {
		return err
	}
	setupCtx, cancel := context.WithTimeout(ctx, 20*time.Minute)
	defer cancel()
	node, npm, err := provisionNode(setupCtx, root)
	if err != nil {
		return err
	}
	directory, err := provisionDependencies(setupCtx, root, node, npm)
	if err != nil {
		return err
	}
	script, err := provisionWorker(directory)
	if err != nil {
		return err
	}
	secret := make([]byte, 32)
	if _, err = rand.Read(secret); err != nil {
		return err
	}
	token := hex.EncodeToString(secret)
	cmd := processutil.CommandContext(ctx, node, script)
	cmd.Dir = directory
	cmd.Env = append(runtimeEnv(node), "CHATLOOP_EMBEDDING_TOKEN="+token, "CHATLOOP_EMBEDDING_CACHE="+filepath.Join(root, "models"))
	cmd.Stderr = io.Discard
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	if err = cmd.Start(); err != nil {
		_ = stdin.Close()
		return err
	}
	done := make(chan struct{})
	var waitErr error
	defer func() {
		_ = stdin.Close()
		_ = cmd.Process.Kill()
		<-done
	}()
	ports := make(chan int, 1)
	go func() {
		scanner := bufio.NewScanner(stdout)
		for scanner.Scan() {
			var event struct {
				State, Model     string
				Port, Dimensions int
			}
			if json.Unmarshal(scanner.Bytes(), &event) != nil {
				continue
			}
			if event.State == "loading" {
				setState("loading", "Memuat EmbeddingGemma 2. Unduhan model hanya diperlukan pada penggunaan pertama.")
			}
			if event.State == "ready" && event.Model == Model && event.Dimensions == 768 && event.Port > 0 && event.Port < 65536 {
				select {
				case ports <- event.Port:
				default:
				}
			}
		}
		waitErr = cmd.Wait()
		close(done)
	}()
	select {
	case <-setupCtx.Done():
		return setupCtx.Err()
	case <-done:
		return fmt.Errorf("embedding worker ended: %v", waitErr)
	case port := <-ports:
		setState("ready", "EmbeddingGemma 2 aktif di mesin ini, tanpa API key embedding.")
		ready(fmt.Sprintf("http://127.0.0.1:%d/v1", port), token)
	}
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-done:
		return fmt.Errorf("embedding worker ended: %v", waitErr)
	}
}

func runtimeEnv(node string) []string {
	var env []string
	for _, key := range []string{"HOME", "USERPROFILE", "LOCALAPPDATA", "SystemRoot", "SYSTEMROOT", "TEMP", "TMP", "TMPDIR", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "SSL_CERT_FILE"} {
		if value, ok := os.LookupEnv(key); ok {
			env = append(env, key+"="+value)
		}
	}
	env = append(env, "PATH="+filepath.Dir(node)+string(os.PathListSeparator)+os.Getenv("PATH"), "ONNXRUNTIME_NODE_INSTALL_CUDA=skip")
	return env
}

// Version the small JS entry point separately. Changing CPU limits or other
// worker logic must not reinstall hundreds of megabytes of native libraries.
func provisionWorker(directory string) (string, error) {
	source, err := assets.ReadFile("assets/worker.mjs")
	if err != nil {
		return "", err
	}
	digest := sha256.Sum256(source)
	path := filepath.Join(directory, fmt.Sprintf("worker-%x.mjs", digest[:8]))
	if existing, err := os.ReadFile(path); err == nil && bytes.Equal(existing, source) {
		return path, nil
	}
	file, err := os.CreateTemp(directory, ".worker-*")
	if err != nil {
		return "", err
	}
	defer os.Remove(file.Name())
	_, writeErr := file.Write(source)
	closeErr := file.Close()
	if writeErr != nil {
		return "", writeErr
	}
	if closeErr != nil {
		return "", closeErr
	}
	return path, os.Rename(file.Name(), path)
}

func provisionDependencies(ctx context.Context, root, node, npm string) (string, error) {
	lock, err := assets.ReadFile("assets/package-lock.json")
	if err != nil {
		return "", err
	}
	digest := sha256.Sum256(lock)
	destination := filepath.Join(root, fmt.Sprintf("runtime-%x", digest[:8]))
	if _, err := os.Stat(filepath.Join(destination, ".ready")); err == nil {
		return destination, nil
	}
	// Older runtime directories were keyed by both the lockfile and worker.
	// Reuse an intact install with identical pinned dependencies in place.
	entries, err := os.ReadDir(root)
	if err != nil {
		return "", err
	}
	for _, entry := range entries {
		if !entry.IsDir() || !strings.HasPrefix(entry.Name(), "runtime-") {
			continue
		}
		dir := filepath.Join(root, entry.Name())
		if _, err := os.Stat(filepath.Join(dir, ".ready")); err != nil {
			continue
		}
		previous, err := os.ReadFile(filepath.Join(dir, "package-lock.json"))
		if err != nil || !bytes.Equal(previous, lock) {
			continue
		}
		worker, err := os.ReadFile(filepath.Join(dir, "worker.mjs"))
		if err != nil {
			continue
		}
		legacy := sha256.Sum256(append(previous, worker...))
		if entry.Name() != fmt.Sprintf("runtime-%x", legacy[:8]) {
			continue
		}
		if info, err := os.Stat(filepath.Join(dir, "node_modules", "@huggingface", "transformers")); err == nil && info.IsDir() {
			return dir, nil
		}
	}
	stage, err := os.MkdirTemp(root, ".install-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(stage)
	for _, name := range []string{"package.json", "package-lock.json"} {
		data, err := assets.ReadFile("assets/" + name)
		if err != nil {
			return "", err
		}
		if err = os.WriteFile(filepath.Join(stage, name), data, 0600); err != nil {
			return "", err
		}
	}
	cmd := processutil.CommandContext(ctx, node, npm, "ci", "--omit=dev", "--no-audit", "--no-fund", "--registry=https://registry.npmjs.org")
	cmd.Dir, cmd.Env = stage, append(runtimeEnv(node), "npm_config_cache="+filepath.Join(root, "npm-cache"))
	if err = cmd.Run(); err != nil {
		return "", fmt.Errorf("embedding dependency installation: %w", err)
	}
	if err = os.WriteFile(filepath.Join(stage, ".ready"), []byte("1"), 0600); err != nil {
		return "", err
	}
	if err = os.Rename(stage, destination); err != nil {
		if _, readyErr := os.Stat(filepath.Join(destination, ".ready")); readyErr != nil {
			return "", err
		}
	}
	return destination, nil
}
