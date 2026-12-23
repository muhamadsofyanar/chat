// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"golang.org/x/sys/windows"
	"path/filepath"
)

func diskCapacity(path string) (uint64, uint64, error) {
	abs, err := filepath.Abs(path)
	if err != nil {
		return 0, 0, err
	}
	p, err := windows.UTF16PtrFromString(abs)
	if err != nil {
		return 0, 0, err
	}
	var total, available uint64
	err = windows.GetDiskFreeSpaceEx(p, &available, &total, nil)
	return total, available, err
}
