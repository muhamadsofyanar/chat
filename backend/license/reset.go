// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package license

import "errors"

// A copied bearer key must not release another device. Transfers require the
// authenticated owner's account and never delete the member's application data.
func Reset() error {
	return errors.New("pindahkan perangkat melalui menu Lisensi di akun LMS Anda; data aplikasi tidak perlu dihapus")
}
