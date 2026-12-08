// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package license

import (
	"context"
	"log"
	"time"
)

// This tick verifies only local state. LMS renewals follow the signed schedule.
func StartHeartbeat(ctx context.Context, onInvalid func(string)) {
	go func() {
		defer releaseDeviceRuntime()
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if Heartbeat() {
					continue
				}
				stateMu.RLock()
				message, status := VerifyMessage, VerifyStatus
				stateMu.RUnlock()
				log.Printf("[license] Verifikasi dihentikan: %s", status)
				if onInvalid != nil {
					onInvalid(message)
				}
				return
			}
		}
	}()
}
