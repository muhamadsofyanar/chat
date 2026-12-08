package main

import (
	"context"
	"fmt"
	"os"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestWindowsChildRunsWithoutConsoleAndKeepsOutput(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	cmd := backgroundCommandContext(ctx, os.Args[0], "-test.run=^TestWindowsConsoleHelper$")
	cmd.Env = append(os.Environ(), "CHATLOOP_CONSOLE_HELPER=1")
	output, err := cmd.CombinedOutput()
	if err != nil || strings.TrimSpace(string(output)) != "console=0" {
		t.Fatalf("child should have no console and retain redirected output: %v, %q", err, output)
	}
}

func TestWindowsConsoleHelper(t *testing.T) {
	if os.Getenv("CHATLOOP_CONSOLE_HELPER") != "1" {
		return
	}
	getConsoleWindow := syscall.NewLazyDLL("kernel32.dll").NewProc("GetConsoleWindow")
	window, _, _ := getConsoleWindow.Call()
	fmt.Printf("console=%d", window)
	os.Exit(0)
}
