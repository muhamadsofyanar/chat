// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

//go:build !linux && !darwin && !windows

package handlers

import "errors"

func diskCapacity(string) (uint64, uint64, error) { return 0, 0, errors.ErrUnsupported }
