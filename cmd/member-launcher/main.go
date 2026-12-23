// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

// ChatLoop's desktop launcher runs the prebuilt server and its private
// MariaDB instance. It does not need Node.js, Go, XAMPP, or administrator rights
// on the member's computer.
package main

import (
	"bytes"
	"context"
	"crypto/rand"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html/template"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/joho/godotenv"
)

const (
	controlAddress = "127.0.0.1:13330"
	appAddress     = "127.0.0.1:13303"
	dbAddress      = "127.0.0.1:13306"
)

type runtimeConfig struct {
	DBPassword string `json:"db_password"`
}

type launcher struct {
	root, data, csrf string
	mu               sync.Mutex
	runMu            sync.Mutex
	status, problem  string
	ready, busy      bool
	dbOwned          bool
	db, server       *exec.Cmd
	dbDone, srvDone  chan struct{}
	serverInput      io.WriteCloser
	stop             chan struct{}
	stopOnce         sync.Once
	work             sync.WaitGroup
	sourceParent     bool
}

func main() {
	if runtime.GOOS != "windows" && runtime.GOOS != "darwin" {
		fmt.Fprintln(os.Stderr, "Launcher ChatLoop tersedia untuk Windows dan macOS.")
		os.Exit(1)
	}
	exe, err := os.Executable()
	if err != nil {
		os.Exit(1)
	}
	data := os.Getenv("CHATLOOP_MEMBER_DATA_DIR")
	if data == "" {
		if runtime.GOOS == "darwin" {
			dir, err := os.UserConfigDir()
			if err != nil {
				fmt.Fprintln(os.Stderr, "Folder pengguna tidak tersedia.")
				os.Exit(1)
			}
			data = filepath.Join(dir, "ChatLoop", "Local")
		} else {
			data = filepath.Join(os.Getenv("LOCALAPPDATA"), "ChatLoop")
		}
	}
	if !filepath.IsAbs(data) {
		fmt.Fprintln(os.Stderr, "Folder data ChatLoop tidak ditemukan.")
		os.Exit(1)
	}
	if err := os.MkdirAll(filepath.Join(data, "logs"), 0700); err != nil {
		fmt.Fprintln(os.Stderr, "Folder data ChatLoop tidak bisa dibuat:", err)
		os.Exit(1)
	}
	csrf, err := secretHex(24)
	if err != nil {
		os.Exit(1)
	}
	a := newLauncher(filepath.Dir(exe), data, csrf)
	listener, err := net.Listen("tcp", controlAddress)
	if err != nil {
		if existingLauncher() {
			openBrowser("http://" + controlAddress + "/open")
			return
		}
		fmt.Fprintln(os.Stderr, "Port kontrol ChatLoop sudah dipakai aplikasi lain.")
		os.Exit(1)
	}
	unlock, err := lockDesktopRuntime()
	if err != nil {
		_ = listener.Close()
		fmt.Fprintln(os.Stderr, "Tunggu pemasangan atau penutupan ChatLoop selesai.")
		os.Exit(1)
	}
	defer unlock()
	server := &http.Server{Handler: a.routes(), ReadHeaderTimeout: 5 * time.Second}
	go func() { _ = server.Serve(listener) }()
	if a.sourceParent || os.Getenv("CHATLOOP_DESKTOP_PARENT") == "1" {
		go a.watchSourceParent(os.Stdin)
	}
	a.async(a.start)
	openBrowser("http://" + controlAddress + "/open")
	<-a.stop
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	_ = server.Shutdown(ctx)
	a.work.Wait()
	a.shutdown()
}

func newLauncher(root, data, csrf string) *launcher {
	// The browser can arrive before the startup goroutine. An existing
	// installation must show progress immediately, not an activation form.
	return &launcher{root: root, data: data, csrf: csrf, stop: make(chan struct{}), status: "Membuka ChatLoop…", busy: true, sourceParent: os.Getenv("CHATLOOP_SOURCE_PARENT") == "1"}
}

// The source launcher owns this pipe. Closing the terminal or pressing Ctrl+C
// requests the same orderly shutdown as the authenticated browser action.
func (a *launcher) watchSourceParent(input io.Reader) {
	_, _ = io.Copy(io.Discard, input)
	a.stopOnce.Do(func() { close(a.stop) })
}

func existingLauncher() bool {
	client := &http.Client{Timeout: time.Second}
	response, err := client.Get("http://" + controlAddress + "/ping")
	if err != nil {
		return false
	}
	defer response.Body.Close()
	return response.StatusCode == 200 && response.Header.Get("X-ChatLoop-Launcher") == "member-v1"
}

func openBrowser(address string) {
	if os.Getenv("CHATLOOP_OPEN_BROWSER") == "0" {
		return
	}
	var cmd *exec.Cmd
	if runtime.GOOS == "darwin" {
		cmd = backgroundCommand("/usr/bin/open", address)
	} else {
		cmd = backgroundCommand("rundll32.exe", "url.dll,FileProtocolHandler", address)
	}
	if cmd.Start() == nil {
		go func() { _ = cmd.Wait() }()
	}
}

func backgroundCommand(name string, args ...string) *exec.Cmd {
	return backgroundCommandContext(context.Background(), name, args...)
}

func backgroundCommandContext(ctx context.Context, name string, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, name, args...)
	configureBackgroundProcess(cmd)
	return cmd
}

func secretHex(size int) (string, error) {
	bytes := make([]byte, size)
	if _, err := rand.Read(bytes); err != nil {
		return "", err
	}
	return hex.EncodeToString(bytes), nil
}

func (a *launcher) async(action func()) {
	a.work.Add(1)
	go func() {
		defer a.work.Done()
		if !a.stopping() {
			action()
		}
	}()
}

func (a *launcher) stopping() bool {
	select {
	case <-a.stop:
		return true
	default:
		return false
	}
}

func memberEnvironment() []string {
	blocked := map[string]bool{
		"HOST": true, "PORT": true, "STATIC_DIR": true, "CHATLOOP_MEMBER_MODE": true,
		"JWT_SECRET": true, "SUPERADMIN_USERNAME": true, "SUPERADMIN_PASSWORD": true,
	}
	var clean []string
	for _, item := range os.Environ() {
		key, _, _ := strings.Cut(item, "=")
		upper := strings.ToUpper(key)
		if blocked[upper] || strings.HasPrefix(upper, "DB_") || strings.HasPrefix(upper, "LICENSE_") {
			continue
		}
		clean = append(clean, item)
	}
	return clean
}

func writePrivateAtomic(filename string, contents []byte) error {
	temporary := filename + "." + strings.ReplaceAll(time.Now().UTC().Format("20060102150405.000000000"), ".", "") + ".tmp"
	file, err := os.OpenFile(temporary, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	defer os.Remove(temporary)
	if _, err = file.Write(contents); err != nil {
		_ = file.Close()
		return err
	}
	if err = file.Sync(); err != nil {
		_ = file.Close()
		return err
	}
	if err = file.Close(); err != nil {
		return err
	}
	return os.Rename(temporary, filename)
}

func writePrivateExclusive(filename string, contents []byte) error {
	file, err := os.OpenFile(filename, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	if _, err = file.Write(contents); err == nil {
		err = file.Sync()
	}
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		_ = os.Remove(filename)
	}
	return err
}

func (a *launcher) set(status string, problem error, busy, ready bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.status, a.busy, a.ready = status, busy, ready
	a.problem = ""
	if problem != nil {
		a.problem = problem.Error()
	}
}

func (a *launcher) start() {
	a.set("Menyiapkan database lokal...", nil, true, false)
	if err := a.startDatabase(); err != nil {
		a.set("Database belum siap", err, false, false)
		return
	}
	installation, err := a.installation()
	if err != nil {
		a.set("Pengaturan belum dapat dibaca", err, false, false)
		return
	}
	if installation.Configured {
		if !installation.LicenseSaved {
			a.set("Lisensi belum tersimpan", errors.New("Buka Ganti lisensi untuk memasukkan key Anda."), false, false)
			return
		}
		a.startServer()
		return
	}
	a.set("Pengaturan pertama", nil, false, false)
}

// Claim the operation before I/O so double clicks cannot start two processes.
func (a *launcher) begin(status string) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.busy || a.ready || a.stopping() {
		return false
	}
	a.status, a.problem, a.busy = status, "", true
	return true
}

type installation struct {
	Configured, LicenseSaved bool
	Username                 string
}

func (a *launcher) installation() (installation, error) {
	result := installation{Username: "superadmin"}
	values, err := godotenv.Read(filepath.Join(a.data, ".env"))
	if os.IsNotExist(err) {
		return result, nil
	}
	result.Configured = true
	if err != nil {
		// Parser errors may include the original line and its secret value.
		return result, errors.New("Pengaturan lokal tidak bisa dibaca. Data tetap tersimpan; hubungi dukungan.")
	}
	if name := strings.TrimSpace(values["SUPERADMIN_USERNAME"]); name != "" {
		if !usernamePattern.MatchString(name) {
			return result, errors.New("Username pada pengaturan lokal tidak valid. Hubungi dukungan.")
		}
		result.Username = name
	}
	result.LicenseSaved = keyPattern.MatchString(strings.TrimSpace(values["LICENSE_KEY"]))
	return result, nil
}

func loginURL(username string) string {
	return "http://" + appAddress + "/login?" + url.Values{"local": {"1"}, "username": {username}}.Encode()
}

func (a *launcher) bundlePath(parts ...string) string {
	base := a.root
	if info, err := os.Stat(filepath.Join(base, "runtime")); err == nil && info.IsDir() {
		base = filepath.Join(base, "runtime")
	}
	// Keep compatibility with the original preview layout.
	return filepath.Join(append([]string{base}, parts...)...)
}

func (a *launcher) runtimePath() string { return filepath.Join(a.data, "runtime.json") }

func (a *launcher) loadOrCreateRuntime() (runtimeConfig, error) {
	var cfg runtimeConfig
	bytes, err := os.ReadFile(a.runtimePath())
	if err == nil {
		if json.Unmarshal(bytes, &cfg) != nil || !regexp.MustCompile(`^[a-f0-9]{64}$`).MatchString(cfg.DBPassword) {
			return cfg, errors.New("Konfigurasi database lokal rusak. Data tidak diubah; hubungi dukungan.")
		}
		return cfg, nil
	}
	if !os.IsNotExist(err) {
		return cfg, err
	}
	entries, err := os.ReadDir(filepath.Join(a.data, "mysql"))
	if err != nil && !os.IsNotExist(err) {
		return cfg, err
	}
	if err == nil && len(entries) != 0 {
		return cfg, errors.New("Data database sudah ada tanpa konfigurasi. Data tidak diubah; hubungi dukungan.")
	}
	cfg.DBPassword, err = secretHex(32)
	if err != nil {
		return cfg, err
	}
	bytes, _ = json.Marshal(cfg)
	if err := writePrivateExclusive(a.runtimePath(), bytes); err != nil {
		return cfg, err
	}
	return cfg, nil
}

func (a *launcher) vendorBin(name string) string {
	return a.bundlePath("mariadb", "bin", desktopBinary(name))
}

func desktopBinary(name string) string {
	if runtime.GOOS == "darwin" {
		return strings.TrimSuffix(name, ".exe")
	}
	return name
}

func (a *launcher) startDatabase() error {
	for _, file := range []string{a.vendorBin("mariadbd.exe"), a.vendorBin("mariadb-install-db.exe"), a.vendorBin("mariadb.exe"), a.vendorBin("mariadb-admin.exe")} {
		if _, err := os.Stat(file); err != nil {
			return errors.New("Paket database belum lengkap. Pasang ulang ChatLoop.")
		}
	}
	cfg, err := a.loadOrCreateRuntime()
	if err != nil {
		return err
	}
	dbData := filepath.Join(a.data, "mysql")
	clientConfig := fmt.Sprintf("[client]\nuser=root\npassword=%s\nhost=127.0.0.1\nport=13306\nprotocol=tcp\n", cfg.DBPassword)
	if err := writePrivateAtomic(filepath.Join(a.data, "db-client.ini"), []byte(clientConfig)); err != nil {
		return err
	}
	if portBusy(dbAddress) {
		if a.databaseDataDirMatches(dbData) {
			a.mu.Lock()
			a.dbOwned = true // Recover our DB after an interrupted launcher session.
			a.mu.Unlock()
			return nil
		}
		return errors.New("Port database 13306 sedang dipakai aplikasi lain. Tutup aplikasi itu, lalu buka ChatLoop lagi.")
	}
	if _, err := os.Stat(filepath.Join(dbData, "mysql")); err != nil {
		if !os.IsNotExist(err) {
			return err
		}
		entries, readErr := os.ReadDir(dbData)
		if readErr == nil && len(entries) > 0 {
			return errors.New("Inisialisasi database sebelumnya belum selesai. Data tidak diubah; hubungi dukungan.")
		}
		if err := a.initializeDatabase(dbData, cfg.DBPassword); err != nil {
			return errors.New("Database lokal gagal disiapkan. Periksa ruang disk dan izin folder.")
		}
	}
	if a.stopping() {
		return errors.New("ChatLoop sedang dihentikan.")
	}
	logFile, err := os.OpenFile(filepath.Join(a.data, "logs", "database.log"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	args := []string{"--no-defaults", "--basedir=" + a.bundlePath("mariadb"), "--datadir=" + dbData, "--bind-address=127.0.0.1", "--port=13306", "--character-set-server=utf8mb4", "--collation-server=utf8mb4_unicode_ci"}
	if runtime.GOOS == "darwin" {
		args = append(args, "--skip-name-resolve", "--socket=./chatloop.sock", "--pid-file=chatloop.pid", "--lc-messages-dir="+a.bundlePath("mariadb", "share", "mysql"), "--plugin-dir="+a.bundlePath("mariadb", "lib", "plugin"))
	} else {
		args = append(args, "--console")
	}
	cmd := backgroundCommand(a.vendorBin("mariadbd.exe"), args...)
	cmd.Dir, cmd.Stdout, cmd.Stderr = a.bundlePath("mariadb"), logFile, logFile
	if err := cmd.Start(); err != nil {
		_ = logFile.Close()
		return errors.New("Server database lokal gagal dibuka.")
	}
	a.mu.Lock()
	a.db, a.dbDone, a.dbOwned = cmd, make(chan struct{}), true
	done := a.dbDone
	a.mu.Unlock()
	go func() { _ = cmd.Wait(); _ = logFile.Close(); close(done) }()
	deadline := time.Now().Add(45 * time.Second)
	for time.Now().Before(deadline) {
		if a.databaseReady() {
			return nil
		}
		select {
		case <-a.stop:
			return errors.New("ChatLoop sedang dihentikan.")
		case <-done:
			return errors.New("Database berhenti saat mulai. Periksa log database lokal.")
		case <-time.After(500 * time.Millisecond):
		}
	}
	return errors.New("Database belum merespons dalam 45 detik. Periksa log database lokal.")
}

func (a *launcher) databaseReady() bool {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	cmd := backgroundCommandContext(ctx, a.vendorBin("mariadb.exe"), "--defaults-file="+filepath.Join(a.data, "db-client.ini"), "--batch", "--skip-column-names", "-e", "SELECT 1")
	output, err := cmd.Output()
	return err == nil && strings.TrimSpace(string(output)) == "1"
}

func (a *launcher) databaseDataDirMatches(expected string) bool {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	cmd := backgroundCommandContext(ctx, a.vendorBin("mariadb.exe"), "--defaults-file="+filepath.Join(a.data, "db-client.ini"), "--batch", "--skip-column-names", "-e", "SELECT @@datadir")
	output, err := cmd.Output()
	return err == nil && strings.EqualFold(filepath.Clean(strings.TrimSpace(string(output))), filepath.Clean(expected))
}

func portBusy(address string) bool {
	conn, err := net.DialTimeout("tcp", address, 250*time.Millisecond)
	if err != nil {
		return false
	}
	_ = conn.Close()
	return true
}

func (a *launcher) startServer() {
	a.runMu.Lock()
	defer a.runMu.Unlock()
	if a.stopping() {
		return
	}
	a.mu.Lock()
	ready := a.ready
	a.mu.Unlock()
	if ready {
		return
	}
	a.set("Membuka ChatLoop...", nil, true, false)
	if portBusy(appAddress) {
		a.set("Aplikasi belum siap", errors.New("Port aplikasi 13303 sedang dipakai. Tutup aplikasi lain yang memakainya."), false, false)
		return
	}
	backend := a.bundlePath(desktopBinary("chatloop-server.exe"))
	if _, err := os.Stat(backend); err != nil {
		a.set("Aplikasi belum siap", errors.New("Program ChatLoop belum lengkap. Pasang ulang ChatLoop."), false, false)
		return
	}
	logFile, err := os.OpenFile(filepath.Join(a.data, "logs", "server.log"), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
	if err != nil {
		a.set("Aplikasi belum siap", err, false, false)
		return
	}
	cmd := backgroundCommand(backend)
	cmd.Dir, cmd.Stdout, cmd.Stderr = a.data, logFile, logFile
	cmd.Env = append(memberEnvironment(),
		"CHATLOOP_MEMBER_MODE=1", "HOST=127.0.0.1", "PORT=13303",
		"STATIC_DIR="+a.bundlePath("frontend", "dist"),
		"DB_PATH="+filepath.Join(a.data, "wa-assistant.db"),
		"LICENSE_MACHINE_ID_PATH="+filepath.Join(a.data, "data", ".license-machine-id"),
	)
	input, err := cmd.StdinPipe()
	if err != nil {
		_ = logFile.Close()
		a.set("Aplikasi belum siap", errors.New("Program ChatLoop gagal dijalankan."), false, false)
		return
	}
	if err := cmd.Start(); err != nil {
		_ = input.Close()
		_ = logFile.Close()
		a.set("Aplikasi belum siap", errors.New("Program ChatLoop gagal dijalankan."), false, false)
		return
	}
	a.mu.Lock()
	a.server, a.serverInput, a.srvDone = cmd, input, make(chan struct{})
	done := a.srvDone
	a.mu.Unlock()
	go func() {
		_ = cmd.Wait()
		_ = logFile.Close()
		a.mu.Lock()
		if a.server == cmd {
			a.ready, a.busy = false, false
			a.status = "Aplikasi berhenti"
			a.problem = "Periksa lisensi atau koneksi database. Log tersimpan di folder data ChatLoop."
		}
		a.mu.Unlock()
		close(done)
	}()
	client := &http.Client{Timeout: time.Second}
	deadline := time.Now().Add(90 * time.Second)
	for time.Now().Before(deadline) {
		response, err := client.Get("http://" + appAddress + "/")
		if err == nil {
			_ = response.Body.Close()
			if response.StatusCode == 200 {
				a.set("ChatLoop siap digunakan.", nil, false, true)
				return
			}
		}
		select {
		case <-a.stop:
			return
		case <-done:
			return
		case <-time.After(500 * time.Millisecond):
		}
	}
	_ = input.Close()
	select {
	case <-done:
	case <-time.After(12 * time.Second):
		_ = cmd.Process.Kill()
	}
	a.set("Aplikasi belum siap", errors.New("ChatLoop belum merespons dalam 90 detik. Periksa log aplikasi."), false, false)
}

func (a *launcher) shutdown() {
	a.mu.Lock()
	input, serverDone, server := a.serverInput, a.srvDone, a.server
	dbDone, db, dbOwned := a.dbDone, a.db, a.dbOwned
	a.server = nil
	a.mu.Unlock()
	if input != nil {
		_ = input.Close() // backend drains work and shuts down through appCtx
	}
	if serverDone != nil {
		select {
		case <-serverDone:
		case <-time.After(12 * time.Second):
			if server != nil && server.Process != nil {
				_ = server.Process.Kill()
			}
		}
	}
	if dbOwned {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		cmd := backgroundCommandContext(ctx, a.vendorBin("mariadb-admin.exe"), "--defaults-file="+filepath.Join(a.data, "db-client.ini"), "shutdown")
		_, _ = cmd.Output()
		cancel()
	}
	if dbDone != nil {
		select {
		case <-dbDone:
		case <-time.After(5 * time.Second):
			if db != nil && db.Process != nil {
				_ = db.Process.Kill()
			}
		}
	}
}

var keyPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{6,128}$`)
var usernamePattern = regexp.MustCompile(`^[A-Za-z0-9_.-]{3,64}$`)
var passwordPattern = regexp.MustCompile(`^[A-Za-z0-9!@._-]{12,72}$`)

func initialEnv(license, username, password, dbPassword string) (string, error) {
	if !keyPattern.MatchString(license) {
		return "", errors.New("Format lisensi belum valid.")
	}
	if !usernamePattern.MatchString(username) {
		return "", errors.New("Username perlu 3–64 huruf, angka, titik, garis bawah, atau tanda minus.")
	}
	if !passwordPattern.MatchString(password) {
		return "", errors.New("Password admin perlu 12–72 karakter; gunakan huruf, angka, atau simbol umum tanpa spasi.")
	}
	lower := strings.ToLower(password)
	if lower == "superadmin123" || lower == "password1234" || strings.HasPrefix(lower, "changeme") || strings.HasPrefix(lower, "change-me") {
		return "", errors.New("Gunakan password unik, bukan password bawaan seperti superadmin123.")
	}
	jwt, err := secretHex(32)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("DB_HOST=127.0.0.1\nDB_PORT=13306\nDB_USER=root\nDB_PASS=%s\nDB_NAME=db_wa_blast\nJWT_SECRET=%s\nSUPERADMIN_USERNAME=%s\nSUPERADMIN_PASSWORD=%s\nLICENSE_KEY=%s\n", dbPassword, jwt, username, password, license), nil
}

func replaceLicense(contents, license string) (string, error) {
	if !keyPattern.MatchString(license) {
		return "", errors.New("Format lisensi belum valid.")
	}
	lines := strings.Split(contents, "\n")
	found := false
	for i, line := range lines {
		if strings.HasPrefix(line, "LICENSE_KEY=") {
			lines[i] = "LICENSE_KEY=" + license
			found = true
		}
	}
	if !found {
		return "", errors.New("Konfigurasi lisensi tidak ditemukan. Data tidak diubah.")
	}
	return strings.Join(lines, "\n"), nil
}

func (a *launcher) authorizePost(r *http.Request) bool {
	if r.Method != http.MethodPost || r.Host != controlAddress {
		return false
	}
	if origin := r.Header.Get("Origin"); origin != "" && origin != "http://"+controlAddress {
		return false
	}
	return r.ParseForm() == nil && r.FormValue("csrf") == a.csrf
}

func (a *launcher) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/ping", func(w http.ResponseWriter, r *http.Request) {
		if r.Host != controlAddress {
			http.Error(w, "Host tidak valid", 403)
			return
		}
		w.Header().Set("X-ChatLoop-Launcher", "member-v1")
		_, _ = io.WriteString(w, "ok")
	})
	mux.HandleFunc("/", a.page)
	mux.HandleFunc("/open", a.page)
	mux.HandleFunc("/diagnostics", a.diagnostics)
	mux.HandleFunc("/setup", a.setup)
	mux.HandleFunc("/license", a.license)
	mux.HandleFunc("/retry", a.retry)
	mux.HandleFunc("/stop", a.stopServer)
	return mux
}

//go:embed page.html
var pageHTML string

var pageTemplate = template.Must(template.New("page").Parse(pageHTML))

func (a *launcher) page(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet || r.Host != controlAddress {
		http.Error(w, "Permintaan tidak valid", 403)
		return
	}
	if r.URL.Path != "/" && r.URL.Path != "/open" {
		http.NotFound(w, r)
		return
	}
	a.renderPage(w, r, http.StatusOK)
}

func (a *launcher) renderPage(w http.ResponseWriter, r *http.Request, statusCode int) {
	a.mu.Lock()
	view := struct {
		Status, Problem, CSRF, Username, DashboardURL, LicenseInput string
		Ready, Busy, Configured, LicenseSaved, CanSetup             bool
	}{Status: a.status, Problem: a.problem, CSRF: a.csrf, Ready: a.ready, Busy: a.busy, CanSetup: a.dbOwned}
	a.mu.Unlock()
	installation, err := a.installation()
	view.Configured, view.LicenseSaved, view.Username = installation.Configured, installation.LicenseSaved, installation.Username
	if err != nil {
		view.Problem = err.Error()
	}
	view.DashboardURL = loginURL(view.Username)
	w.Header().Set("Cache-Control", "no-store")
	// no-referrer makes browser form navigations send Origin: null, which
	// authorizePost correctly rejects. Keep the origin for local forms while
	// withholding referrers when navigating away from the control page.
	w.Header().Set("Referrer-Policy", "same-origin")
	if view.Ready && err == nil && r.URL.Path == "/open" {
		http.Redirect(w, r, view.DashboardURL, http.StatusSeeOther)
		return
	}
	if statusCode == http.StatusUnprocessableEntity && r.URL.Path == "/setup" {
		view.Username, view.LicenseInput = r.FormValue("username"), r.FormValue("license")
	}
	// Template field names are a string-based interface. Keep explicit keys so
	// obfuscating Go identifiers cannot break first setup, retry, or CSRF forms.
	fields := map[string]any{
		"Status": view.Status, "Problem": view.Problem, "CSRF": view.CSRF,
		"Username": view.Username, "DashboardURL": view.DashboardURL, "LicenseInput": view.LicenseInput,
		"Ready": view.Ready, "Busy": view.Busy, "Configured": view.Configured,
		"LicenseSaved": view.LicenseSaved, "CanSetup": view.CanSetup,
	}
	var page bytes.Buffer
	if err := pageTemplate.Execute(&page, fields); err != nil {
		http.Error(w, "Halaman belum dapat ditampilkan. Buka kembali ChatLoop.", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'")
	w.WriteHeader(statusCode)
	_, _ = w.Write(page.Bytes())
}

func (a *launcher) diagnostics(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet || r.Host != controlAddress || r.URL.Query().Get("token") != a.csrf {
		http.Error(w, "Permintaan tidak valid", 403)
		return
	}
	a.mu.Lock()
	status, problem, ready, busy := a.status, a.problem, a.ready, a.busy
	a.mu.Unlock()
	_, envError := os.Stat(filepath.Join(a.data, ".env"))
	_, stateError := os.Stat(a.runtimePath())
	_, dbError := os.Stat(filepath.Join(a.data, "mysql", "mysql"))
	_, staticError := os.Stat(a.bundlePath("frontend", "dist", "index.html"))
	_, vendorError := os.Stat(a.vendorBin("mariadbd.exe"))
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Content-Disposition", "attachment; filename=chatloop-diagnostik.txt")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = fmt.Fprintf(w, "ChatLoop lokal\nWaktu: %s\nOS: %s/%s\nStatus: %s\nMasalah: %s\nSiap: %t\nSedang memulai: %t\nKonfigurasi ada: %t\nIdentitas database ada: %t\nData database ada: %t\nFrontend ada: %t\nProgram database ada: %t\nPort aplikasi dipakai: %t\nPort database dipakai: %t\n", time.Now().UTC().Format(time.RFC3339), runtime.GOOS, runtime.GOARCH, status, problem, ready, busy, envError == nil, stateError == nil, dbError == nil, staticError == nil, vendorError == nil, portBusy(appAddress), portBusy(dbAddress))
}

func (a *launcher) setup(w http.ResponseWriter, r *http.Request) {
	if !a.authorizePost(r) {
		http.Error(w, "Permintaan tidak valid", 403)
		return
	}
	if saved, err := a.installation(); saved.Configured || err != nil {
		http.Redirect(w, r, "/open", http.StatusSeeOther)
		return
	}
	if !a.begin("Menyimpan pengaturan…") {
		http.Redirect(w, r, "/open", http.StatusSeeOther)
		return
	}
	a.mu.Lock()
	dbOwned := a.dbOwned
	a.mu.Unlock()
	if !dbOwned || !a.databaseReady() {
		a.set("Database belum siap", errors.New("Tunggu database siap sebelum menyimpan pengaturan."), false, false)
		a.renderPage(w, r, http.StatusUnprocessableEntity)
		return
	}
	if r.FormValue("password") != r.FormValue("confirm") {
		a.set("Pengaturan belum tersimpan", errors.New("Ulangan password berbeda."), false, false)
		a.renderPage(w, r, http.StatusUnprocessableEntity)
		return
	}
	cfg, err := a.loadOrCreateRuntime()
	if err == nil {
		var contents string
		contents, err = initialEnv(strings.TrimSpace(r.FormValue("license")), strings.TrimSpace(r.FormValue("username")), r.FormValue("password"), cfg.DBPassword)
		if err == nil {
			err = writePrivateExclusive(filepath.Join(a.data, ".env"), []byte(contents))
		}
	}
	if err != nil {
		a.set("Pengaturan belum tersimpan", err, false, false)
		a.renderPage(w, r, http.StatusUnprocessableEntity)
		return
	} else {
		a.set("Membuka ChatLoop...", nil, true, false)
		a.async(a.startServer)
	}
	http.Redirect(w, r, "/open", http.StatusSeeOther)
}

func (a *launcher) license(w http.ResponseWriter, r *http.Request) {
	if !a.authorizePost(r) {
		http.Error(w, "Permintaan tidak valid", 403)
		return
	}
	if !a.begin("Menyimpan lisensi…") {
		http.Redirect(w, r, "/open", http.StatusSeeOther)
		return
	}
	path := filepath.Join(a.data, ".env")
	bytes, err := os.ReadFile(path)
	if err == nil {
		var updated string
		updated, err = replaceLicense(string(bytes), strings.TrimSpace(r.FormValue("license")))
		if err == nil {
			err = writePrivateAtomic(path, []byte(updated))
		}
	}
	if err != nil {
		a.set("Lisensi belum disimpan", err, false, false)
	} else {
		a.set("Membuka ChatLoop...", nil, true, false)
		a.async(a.start)
	}
	http.Redirect(w, r, "/open", http.StatusSeeOther)
}

func (a *launcher) retry(w http.ResponseWriter, r *http.Request) {
	if !a.authorizePost(r) {
		http.Error(w, "Permintaan tidak valid", 403)
		return
	}
	if a.begin("Membuka ChatLoop…") {
		a.async(a.start)
	}
	http.Redirect(w, r, "/open", http.StatusSeeOther)
}

func (a *launcher) stopServer(w http.ResponseWriter, r *http.Request) {
	if !a.authorizePost(r) {
		http.Error(w, "Permintaan tidak valid", 403)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	reopen := "klik dua kali <strong>ChatLoop.exe</strong>"
	if runtime.GOOS == "darwin" {
		reopen = "buka <strong>ChatLoop</strong> dari folder Aplikasi"
	}
	if a.sourceParent {
		reopen = "jalankan <strong>npm.cmd start</strong> pada folder source"
	}
	_, _ = fmt.Fprintf(w, `<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ChatLoop</title><body style="font:16px system-ui;max-width:480px;margin:60px auto;padding:20px"><h1>ChatLoop sedang ditutup</h1><p>Anda boleh menutup halaman ini.</p><p>Untuk membuka kembali, %s. Lisensi dan akun Anda tetap tersimpan.</p></body></html>`, reopen)
	a.stopOnce.Do(func() { close(a.stop) })
}
