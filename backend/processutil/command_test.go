package processutil

import (
	"bufio"
	"bytes"
	"context"
	"fmt"
	"io"
	"os"
	"strings"
	"testing"
	"time"
)

func TestWorkerPreservesPipesAndLiteralArguments(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	argument := `C:\folder with spaces\file & literal.txt`
	cmd := CommandContext(ctx, os.Args[0], "-test.run=^TestProcessHelper$", "--", argument)
	cmd.Env = append(os.Environ(), "CHATLOOP_PROCESS_HELPER=pipes")
	cmd.Stdin = strings.NewReader("worker input")
	var stdout, stderr bytes.Buffer
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	if err := cmd.Run(); err != nil {
		t.Fatal(err)
	}
	if stdout.String() != argument+"|worker input" || stderr.String() != "worker diagnostic" {
		t.Fatalf("worker streams changed: stdout=%q stderr=%q", stdout.String(), stderr.String())
	}
}

func TestWorkerStopsWhenContextIsCanceled(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	cmd := CommandContext(ctx, os.Args[0], "-test.run=^TestProcessHelper$")
	cmd.Env = append(os.Environ(), "CHATLOOP_PROCESS_HELPER=wait")
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	ready, err := bufio.NewReader(stdout).ReadString('\n')
	cancel()
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	select {
	case err := <-done:
		if err == nil {
			t.Error("canceled worker reported success")
		}
	case <-time.After(5 * time.Second):
		_ = cmd.Process.Kill()
		t.Fatal("worker remained alive after context cancellation")
	}
	if err != nil || ready != "ready\n" {
		t.Fatalf("worker did not start: %v, %q", err, ready)
	}
}

func TestProcessHelper(t *testing.T) {
	switch os.Getenv("CHATLOOP_PROCESS_HELPER") {
	case "pipes":
		input, err := io.ReadAll(os.Stdin)
		if err != nil {
			os.Exit(2)
		}
		fmt.Fprint(os.Stdout, os.Args[len(os.Args)-1]+"|"+string(input))
		fmt.Fprint(os.Stderr, "worker diagnostic")
		os.Exit(0)
	case "wait":
		fmt.Fprintln(os.Stdout, "ready")
		time.Sleep(time.Minute)
		os.Exit(3)
	}
}
