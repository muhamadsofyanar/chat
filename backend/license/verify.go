// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package license

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"
	"wa-assistant/backend/config"
)

const (
	StatusActive           = "active"
	StatusRevoked          = "revoked"
	StatusExpired          = "expired"
	StatusMachineMismatch  = "machine_mismatch"
	StatusMachineLimit     = "machine_limit_reached"
	StatusNotFound         = "not_found"
	StatusNetworkError     = "network_error"
	StatusRateLimited      = "rate_limited"
	StatusServerError      = "server_error"
	StatusUnauthorized     = "unauthorized"
	StatusInvalidRequest   = "invalid_request"
	StatusGraceExpired     = "offline_grace_expired"
	StatusInvalidSignature = "invalid_signature"
	maximumLeaseAge        = 48 * time.Hour
)

// Official trust is embedded, never loaded from member .env. License signing
// is independent from a Windows publisher/Authenticode certificate.
var (
	PinnedLicenseAPIURL           = "https://api.ngertikode.id"
	PinnedLicenseSigningPublicKey = ""
	stateMu                       sync.RWMutex
	verificationMu                sync.Mutex
	VerifyResult                  bool
	VerifyMessage                 string
	VerifyStatus                  string
	VerifyPackageType             string
	nextOnlineCheck               time.Time
	monotonicLeaseDeadline        time.Time
	activeLeaseSignature          string
	licenseHTTPClient             = &http.Client{Timeout: 15 * time.Second, CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
		return errors.New("license redirects are not allowed")
	}}
)

type successWrapper struct {
	Success bool                 `json:"success"`
	Message string               `json:"message"`
	Data    *SignedChatLoopLease `json:"data"`
}

// Restarting does not contact LMS before the signed renewal time.
func Verify() bool    { return verifyCurrentLicense() }
func Heartbeat() bool { return verifyCurrentLicense() }

func verifyCurrentLicense() bool {
	verificationMu.Lock()
	defer verificationMu.Unlock()
	key := strings.TrimSpace(config.Env("LICENSE_KEY", ""))
	if key == "" {
		setVerificationState(false, "no_key", "Isi lisensi dari akun LMS Anda", "")
		return false
	}
	if _, err := decodeEd25519PublicKey(PinnedLicenseSigningPublicKey); err != nil {
		setVerificationState(false, StatusInvalidSignature, "Paket aplikasi belum memiliki kunci verifikasi resmi. Gunakan paket ChatLoop terbaru", "")
		return false
	}
	machine, legacy, err := machineFingerprints()
	if err != nil {
		setVerificationState(false, "device_error", "Identitas instalasi tidak dapat dibaca: "+err.Error(), "")
		return false
	}
	if err := acquireDeviceRuntime(machine); err != nil {
		setVerificationState(false, "device_in_use", err.Error(), "")
		return false
	}
	hardware, err := hardwareFingerprint()
	if err != nil {
		setVerificationState(false, "device_error", "Identitas perangkat tidak dapat dibaca: "+err.Error(), "")
		return false
	}
	now := time.Now()
	valid := false
	err = withDeviceState(machine, hardware, func(state *deviceState, save func() error) error {
		privateKey := ed25519.NewKeyFromSeed(state.Seed)
		public := base64.RawStdEncoding.EncodeToString(privateKey.Public().(ed25519.PublicKey))
		expected := ChatLoopLicenseRequest{LicenseKey: key, MachineHash: machine, HardwareFingerprint: hardware, DevicePublicKey: public}
		cached, cacheErr := verifyLease(state.Lease, expected, now, false)
		clockRollback := state.LastSeenAt > now.Add(2*time.Minute).Unix()
		stateMu.RLock()
		due, deadline, activeSignature := nextOnlineCheck, monotonicLeaseDeadline, activeLeaseSignature
		stateMu.RUnlock()
		if activeSignature == state.Lease.Signature && !deadline.IsZero() && !now.Before(deadline) {
			cacheErr = errors.New("lease elapsed")
		}
		state.LastSeenAt = max(state.LastSeenAt, now.Unix())
		if cacheErr == nil && cached.Valid && !clockRollback {
			if now.Unix() < cached.RefreshAfter || (!due.IsZero() && now.Before(due)) || (now.Unix() < state.RetryAfter && state.RetryAfter <= cached.ExpiresAt) {
				if err := save(); err != nil {
					return err
				}
				acceptLease(cached, state.Lease.Signature, now)
				valid = true
				return nil
			}
		}
		if state.Counter >= 1<<63-1 {
			return errors.New("identitas perangkat perlu diperbarui melalui LMS")
		}
		state.Counter++
		// Commit before sending; a lost response must not replay an accepted proof.
		if err := save(); err != nil {
			return err
		}
		nonce := make([]byte, 32)
		if _, err := rand.Read(nonce); err != nil {
			return err
		}
		req := expected
		req.LegacyMachineHash, req.ProductCode, req.RequiredEntitlement = legacy, "chatloop", "runtime"
		req.Nonce, req.Counter, req.IssuedAt = hex.EncodeToString(nonce), state.Counter, now.Unix()
		req.Proof = base64.RawStdEncoding.EncodeToString(ed25519.Sign(privateKey, deviceProofBytes(req)))
		envelope, status, callErr := callVerifyAPI(req)
		if callErr == nil {
			lease, verifyErr := verifyLease(envelope, req, time.Now(), true)
			if verifyErr != nil {
				log.Print("[license] signed lease validation failed")
				status, callErr = StatusInvalidSignature, verifyErr
			} else {
				state.Lease = envelope
				state.RetryAfter = 0
				state.LastSeenAt = max(lease.IssuedAt, time.Now().Unix())
				if !lease.Valid {
					state.Lease = SignedChatLoopLease{}
				}
				if err := save(); err != nil {
					return err
				}
				if !lease.Valid {
					setVerificationState(false, lease.Status, lease.Message, "")
					return nil
				}
				stateMu.Lock()
				nextOnlineCheck = time.Time{}
				stateMu.Unlock()
				acceptLease(lease, envelope.Signature, time.Now())
				valid = true
				return nil
			}
		}
		if isTransientStatus(status) && cacheErr == nil && cached.Valid && !clockRollback && time.Now().Unix() < cached.ExpiresAt && (deadline.IsZero() || activeSignature != state.Lease.Signature || time.Now().Before(deadline)) {
			stateMu.Lock()
			nextOnlineCheck = now.Add(time.Hour + time.Duration(nonce[0])*time.Second)
			state.RetryAfter = min(nextOnlineCheck.Unix(), cached.ExpiresAt)
			stateMu.Unlock()
			if err := save(); err != nil {
				return err
			}
			acceptLease(cached, state.Lease.Signature, now)
			valid = true
			return nil
		}
		if !isTransientStatus(status) {
			state.Lease = SignedChatLoopLease{}
			if err := save(); err != nil {
				return err
			}
		}
		if clockRollback {
			status = "device_clock_invalid"
		}
		message := "Lisensi belum dapat diperiksa. Periksa koneksi dan waktu perangkat, lalu buka kembali aplikasi"
		if status == StatusInvalidSignature {
			message = "Respons lisensi tidak dapat dipercaya. Gunakan paket resmi dan periksa koneksi"
		}
		setVerificationState(false, status, message, "")
		return nil
	})
	if err != nil {
		setVerificationState(false, "device_storage_error", "Identitas perangkat tidak dapat disimpan: "+err.Error(), "")
		return false
	}
	return valid
}

func acceptLease(lease ChatLoopLease, signature string, now time.Time) {
	stateMu.Lock()
	defer stateMu.Unlock()
	VerifyResult, VerifyStatus, VerifyMessage, VerifyPackageType = true, lease.Status, lease.Message, lease.PackageType
	if activeLeaseSignature != signature || monotonicLeaseDeadline.IsZero() {
		monotonicLeaseDeadline = now.Add(time.Duration(lease.ExpiresAt-now.Unix()) * time.Second)
		activeLeaseSignature = signature
	}
}

func callVerifyAPI(req ChatLoopLicenseRequest) (SignedChatLoopLease, string, error) {
	body, err := json.Marshal(req)
	if err != nil {
		return SignedChatLoopLease{}, StatusInvalidRequest, err
	}
	request, err := http.NewRequest(http.MethodPost, licenseAPIBaseURL()+"/api/license/v3/verify", bytes.NewReader(body))
	if err != nil {
		return SignedChatLoopLease{}, StatusInvalidRequest, err
	}
	request.Header.Set("Content-Type", "application/json")
	response, err := licenseHTTPClient.Do(request)
	if err != nil {
		return SignedChatLoopLease{}, StatusNetworkError, err
	}
	defer response.Body.Close()
	log.Printf("[license] verification HTTP status=%d", response.StatusCode)
	if response.StatusCode != http.StatusOK {
		logVerifyFailure(response)
		return SignedChatLoopLease{}, statusFromHTTP(response.StatusCode), fmt.Errorf("HTTP %d", response.StatusCode)
	}
	var wrapper successWrapper
	decoder := json.NewDecoder(io.LimitReader(response.Body, (32<<10)+1))
	if err := decoder.Decode(&wrapper); err != nil {
		return SignedChatLoopLease{}, StatusInvalidSignature, err
	}
	if decoder.Decode(new(any)) != io.EOF || !wrapper.Success || wrapper.Data == nil || len(wrapper.Data.Payload) > 16<<10 {
		return SignedChatLoopLease{}, StatusInvalidSignature, errors.New("invalid license envelope")
	}
	return *wrapper.Data, "", nil
}

// Diagnostics only: never log raw server bodies, request proofs or credentials.
func logVerifyFailure(response *http.Response) {
	var failure struct {
		Message string `json:"message"`
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, 32768)).Decode(&failure); err != nil {
		log.Print("[license] error response is not readable JSON")
		return
	}
	message := strings.ToLower(failure.Message)
	category := "unclassified_vendor_message"
	switch {
	case strings.Contains(message, "signer") || strings.Contains(message, "signing"):
		category = "vendor_signing_service"
	case strings.Contains(message, "device proof") || strings.Contains(message, "device clock"):
		category = "device_proof_or_clock"
	case strings.Contains(message, "maintenance") || strings.Contains(message, "unavailable"):
		category = "service_unavailable"
	case strings.Contains(message, "database"):
		category = "vendor_database"
	case strings.Contains(message, "rate limit"):
		category = "rate_limit"
	}
	log.Printf("[license] vendor response category=%s", category)
}

func verifyLease(envelope SignedChatLoopLease, req ChatLoopLicenseRequest, now time.Time, fresh bool) (ChatLoopLease, error) {
	var lease ChatLoopLease
	public, err := decodeEd25519PublicKey(PinnedLicenseSigningPublicKey)
	if err != nil {
		return lease, err
	}
	id := sha256.Sum256(public)
	signature, err := base64.RawStdEncoding.DecodeString(envelope.Signature)
	if err != nil || len(envelope.Payload) == 0 || len(envelope.Payload) > 16<<10 || envelope.KeyID != hex.EncodeToString(id[:8]) || !ed25519.Verify(public, envelope.Payload, signature) {
		return lease, errors.New("invalid lease signature")
	}
	if err := json.Unmarshal(envelope.Payload, &lease); err != nil {
		return lease, err
	}
	digest := sha256.Sum256([]byte(req.LicenseKey))
	if lease.Version != 3 || lease.LicenseKeyHash != hex.EncodeToString(digest[:]) || lease.MachineHash != req.MachineHash ||
		lease.HardwareFingerprint != req.HardwareFingerprint || lease.DevicePublicKey != req.DevicePublicKey || lease.ProductCode != "chatloop" ||
		lease.IssuedAt <= 0 || lease.IssuedAt > now.Add(time.Minute).Unix() {
		return lease, errors.New("lease identity or clock mismatch")
	}
	if fresh && (lease.RequestNonce != req.Nonce || lease.Counter != req.Counter || lease.IssuedAt < now.Add(-5*time.Minute).Unix()) {
		return lease, errors.New("replayed license response")
	}
	if lease.Valid {
		runtimeAllowed := false
		for _, entitlement := range lease.Entitlements {
			if entitlement == "runtime" {
				runtimeAllowed = true
			}
		}
		if lease.Status != StatusActive || !runtimeAllowed || lease.ExpiresAt <= now.Unix() || lease.ExpiresAt <= lease.IssuedAt ||
			lease.ExpiresAt-lease.IssuedAt > int64(maximumLeaseAge/time.Second) || lease.RefreshAfter <= lease.IssuedAt || lease.RefreshAfter > lease.ExpiresAt {
			return lease, errors.New("lease expired or entitlement invalid")
		}
	}
	return lease, nil
}

func deviceProofBytes(r ChatLoopLicenseRequest) []byte {
	digest := sha256.Sum256([]byte(r.LicenseKey))
	data, _ := json.Marshal(ChatLoopDeviceProof{Purpose: "chatloop-license-v3", LicenseKeyHash: hex.EncodeToString(digest[:]),
		MachineHash: r.MachineHash, LegacyMachineHash: r.LegacyMachineHash, HardwareFingerprint: r.HardwareFingerprint,
		DevicePublicKey: r.DevicePublicKey, ProductCode: r.ProductCode, RequiredEntitlement: r.RequiredEntitlement,
		Nonce: r.Nonce, Counter: r.Counter, IssuedAt: r.IssuedAt})
	return data
}
func decodeEd25519PublicKey(raw string) (ed25519.PublicKey, error) {
	decoded, err := base64.RawStdEncoding.DecodeString(strings.TrimSpace(raw))
	if err != nil {
		decoded, err = base64.StdEncoding.DecodeString(strings.TrimSpace(raw))
	}
	if err != nil || len(decoded) != ed25519.PublicKeySize {
		return nil, errors.New("invalid license public key")
	}
	return ed25519.PublicKey(decoded), nil
}
func licenseAPIBaseURL() string { return strings.TrimRight(PinnedLicenseAPIURL, "/") }
func isTransientStatus(status string) bool {
	return status == StatusNetworkError || status == StatusServerError || status == StatusRateLimited
}
func statusFromHTTP(code int) string {
	switch {
	case code == 429:
		return StatusRateLimited
	case code >= 500:
		return StatusServerError
	case code == 401 || code == 403:
		return StatusUnauthorized
	default:
		return StatusInvalidRequest
	}
}
func setVerificationState(valid bool, status, message, packageType string) {
	stateMu.Lock()
	defer stateMu.Unlock()
	VerifyResult, VerifyStatus, VerifyMessage, VerifyPackageType = valid, status, message, packageType
	if !valid {
		log.Printf("[license] verification failed: status=%q", status)
		activeLeaseSignature = ""
		monotonicLeaseDeadline = time.Time{}
		nextOnlineCheck = time.Time{}
	}
}
