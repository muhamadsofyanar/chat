package license

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestLMSProtocolIntegration(t *testing.T) {
	root := os.Getenv("CHATLOOP_CONTRACT_BRIDGE_DIR")
	if root == "" {
		t.Skip("cross-repository fixture not requested")
	}
	data, err := os.ReadFile(filepath.Join(root, "ready.json"))
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		URL        string `json:"url"`
		PublicKey  string `json:"public_key"`
		LicenseKey string `json:"license_key"`
	}
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	setupLeaseFixture(t)
	PinnedLicenseAPIURL, PinnedLicenseSigningPublicKey = fixture.URL, fixture.PublicKey
	t.Setenv("LICENSE_KEY", fixture.LicenseKey)
	if !Verify() {
		t.Fatalf("real LMS controller rejected client: %s %s", VerifyStatus, VerifyMessage)
	}
	if !Heartbeat() {
		t.Fatalf("signed LMS cache rejected: %s", VerifyMessage)
	}
	machine, _, _ := machineFingerprints()
	hardware, _ := hardwareFingerprint()
	if err := withDeviceState(machine, hardware, func(s *deviceState, save func() error) error { s.Lease = SignedChatLoopLease{}; return save() }); err != nil {
		t.Fatal(err)
	}
	if !Verify() {
		t.Fatalf("real LMS renewal/counter rejected: %s %s", VerifyStatus, VerifyMessage)
	}
	if err := os.WriteFile(filepath.Join(root, "done"), []byte("verified"), 0600); err != nil {
		t.Fatal(err)
	}
}
