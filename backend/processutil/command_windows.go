// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package processutil

import (
	"os/exec"
	"syscall"
)

func configure(cmd *exec.Cmd) {
	// HideWindow alone does not prevent Windows from allocating a new console
	// when the GUI backend launches Node, npm or a media command.
	const createNoWindow = 0x08000000
	cmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: createNoWindow,
	}
}
