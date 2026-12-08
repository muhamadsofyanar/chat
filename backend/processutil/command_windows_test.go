package processutil

import (
	"context"
	"fmt"
	"os"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestWindowsWorkerHasNoConsole(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	cmd := CommandContext(ctx, os.Args[0], "-test.run=^TestWindowsConsoleHelper$")
	cmd.Env = append(os.Environ(), "CHATLOOP_WINDOWS_CONSOLE_HELPER=1")
	output, err := cmd.CombinedOutput()
	if err != nil || strings.TrimSpace(string(output)) != "console=0" {
		t.Fatalf("worker has a console or lost output: %v, %q", err, output)
	}
}

func TestWindowsConsoleHelper(t *testing.T) {
	if os.Getenv("CHATLOOP_WINDOWS_CONSOLE_HELPER") != "1" {
		return
	}
	window, _, _ := syscall.NewLazyDLL("kernel32.dll").NewProc("GetConsoleWindow").Call()
	fmt.Printf("console=%d", window)
	os.Exit(0)
}
