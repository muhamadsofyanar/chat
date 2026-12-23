// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

//go:build !windows

package main

import "os/exec"

func configureBackgroundProcess(cmd *exec.Cmd) {}

func lockDesktopRuntime() (func(), error) { return func() {}, nil }
