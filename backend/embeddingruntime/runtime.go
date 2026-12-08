// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

// Package embeddingruntime manages the local model independently of WhatsApp.
package embeddingruntime

import (
	"bufio"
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
}{info: Info{Model: Model, State: "starting", Message: "Menyiapkan pencarian pengetahuan lokal.", Dimensions: 768, Local: true}}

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
		message := "Pencarian lokal belum siap. Sistem mencoba lagi otomatis; periksa koneksi internet dan ruang penyimpanan."
		if err != nil && strings.Contains(err.Error(), "unsupported platform") {
			message = "Embedding lokal memerlukan Windows x64, macOS, atau Linux glibc x64/ARM64."
		}
		setState("error", message)
		timer := time.NewTimer(30 * time.Second)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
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
	secret := make([]byte, 32)
	if _, err = rand.Read(secret); err != nil {
		return err
	}
	token := hex.EncodeToString(secret)
	cmd := processutil.CommandContext(ctx, node, filepath.Join(directory, "worker.mjs"))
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
	defer stdin.Close()
	if err = cmd.Start(); err != nil {
		return err
	}
	defer cmd.Process.Kill()
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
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
	}()
	select {
	case <-setupCtx.Done():
		return setupCtx.Err()
	case err = <-done:
		return fmt.Errorf("embedding worker ended: %v", err)
	case port := <-ports:
		ready(fmt.Sprintf("http://127.0.0.1:%d/v1", port), token)
		setState("ready", "EmbeddingGemma 2 aktif di mesin ini, tanpa API key embedding.")
	}
	select {
	case <-ctx.Done():
		return ctx.Err()
	case err = <-done:
		return fmt.Errorf("embedding worker ended: %v", err)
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

func provisionDependencies(ctx context.Context, root, node, npm string) (string, error) {
	lock, err := assets.ReadFile("assets/package-lock.json")
	if err != nil {
		return "", err
	}
	worker, _ := assets.ReadFile("assets/worker.mjs")
	digest := sha256.Sum256(append(lock, worker...))
	destination := filepath.Join(root, fmt.Sprintf("runtime-%x", digest[:8]))
	if _, err := os.Stat(filepath.Join(destination, ".ready")); err == nil {
		return destination, nil
	}
	stage, err := os.MkdirTemp(root, ".install-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(stage)
	for _, name := range []string{"package.json", "package-lock.json", "worker.mjs"} {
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
