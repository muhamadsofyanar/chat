// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package main

import (
	"os/exec"
	"syscall"

	"golang.org/x/sys/windows"
)

// The per-session installer and the launcher must not replace files under
// each other. A second click opens the existing browser before reaching here.
func lockDesktopRuntime() (func(), error) {
	name, err := windows.UTF16PtrFromString(`Local\NgertiKode.ChatLoop.Desktop`)
	if err != nil {
		return nil, err
	}
	handle, err := windows.CreateMutex(nil, false, name)
	if err != nil {
		if handle != 0 {
			_ = windows.CloseHandle(handle)
		}
		return nil, err
	}
	return func() { _ = windows.CloseHandle(handle) }, nil
}

func configureBackgroundProcess(cmd *exec.Cmd) {
	// HideWindow hides startup UI; CREATE_NO_WINDOW also prevents a console
	// being allocated for CLI tools such as MariaDB and its health checks.
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
}
