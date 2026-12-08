// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"context"
	"errors"
	"strings"

	"wa-assistant/backend/services"
)

type followUpDraftErrorResponse struct {
	Error string `json:"error"`
	Code  string `json:"code"`
}

// Only stable service outcomes and context errors may explain a failure. Raw
// errors can contain provider details; prior check issues can precede a later
// runtime failure and must not be mistaken for its cause.
func followUpDraftFailure(result services.ChatResult, err, requestErr error) followUpDraftErrorResponse {
	failure := func(code, message string) followUpDraftErrorResponse {
		return followUpDraftErrorResponse{Code: code, Error: message}
	}
	unknown := failure("draft_unavailable", "AI belum berhasil membuat draf. Penyebabnya belum dapat dipastikan. Coba lagi atau tulis pesan sendiri.")
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(requestErr, context.DeadlineExceeded) {
		return failure("draft_timeout", "Pembuatan draf AI melewati batas waktu. Coba lagi atau tulis pesan sendiri.")
	}
	if errors.Is(err, context.Canceled) || errors.Is(requestErr, context.Canceled) {
		return failure("draft_cancelled", "Pembuatan draf AI dibatalkan. Coba lagi atau tulis pesan sendiri.")
	}
	switch result.HandoffReason {
	case "provider_credit_exhausted":
		return failure("draft_provider_credit_exhausted", "Draf belum bisa dibuat karena saldo layanan AI tidak cukup. Minta admin memeriksa saldo AI, atau tulis pesan sendiri.")
	case "provider_unavailable":
		// This reason includes missing configuration, rejected authentication and
		// model initialization failure. It cannot identify any one of them.
		return failure("draft_provider_unavailable", "Layanan AI belum tersedia untuk membuat draf. Minta admin memeriksa pengaturan layanan AI, atau tulis pesan sendiri.")
	}
	if err != nil {
		return unknown
	}
	switch result.HandoffReason {
	case "knowledge_unavailable":
		return failure("draft_knowledge_unavailable", "Pengetahuan belum bisa diakses untuk menyusun draf. Coba lagi atau tulis pesan sendiri.")
	case "insufficient_evidence":
		return failure("draft_insufficient_evidence", "AI belum dapat memastikan informasi yang diperlukan untuk draf ini. Perjelas tujuan tindak lanjut atau tulis pesan sendiri.")
	case "knowledge_conflict":
		return failure("draft_knowledge_conflict", "Sumber pengetahuan yang ditemukan saling bertentangan. Minta admin memeriksa pengetahuan, atau tulis pesan sendiri.")
	case "knowledge_changed":
		return failure("draft_knowledge_changed", "Pengetahuan berubah atau tidak lagi tersedia saat draf diperiksa. Coba lagi atau tulis pesan sendiri.")
	case "operational_changed":
		return failure("draft_operational_changed", "Data bisnis berubah atau belum bisa diperiksa kembali saat AI membuat draf. Coba lagi atau tulis pesan sendiri.")
	case "answer_validation_failed":
		message := "Draf AI belum lolos pemeriksaan isi. Tinjau tujuan tindak lanjut dan pengetahuan, atau tulis pesan sendiri."
		switch result.Trace.AnswerCheckIssue {
		case "missing_evidence":
			message = "Informasi pendukung draf belum cukup. Perjelas tujuan tindak lanjut dan periksa pengetahuan, atau tulis pesan sendiri."
		case "unsupported_numbers":
			message = "Angka dalam draf belum didukung informasi yang tersedia. Periksa pengetahuan atau tulis pesan sendiri."
		case "unsupported_links":
			message = "Tautan dalam draf belum didukung sumber yang diperiksa. Periksa pengetahuan atau tulis pesan sendiri."
		case "unsupported_claims":
			message = "Ada pernyataan dalam draf yang belum didukung informasi yang tersedia. Periksa pengetahuan atau tulis pesan sendiri."
		case "review_unavailable":
			message = "Pemeriksaan isi draf belum berhasil diselesaikan. Coba lagi atau tulis pesan sendiri."
		}
		return failure("draft_verification_failed", message)
	case "customer_request", "sensitive_issue":
		return failure("draft_manual_review", "Percakapan ini perlu ditinjau langsung oleh CS sebelum membuat pesan lanjutan. Tinjau percakapan lalu tulis pesan sendiri.")
	}
	if result.Escalate {
		return unknown
	}
	if strings.TrimSpace(result.Reply) == "" {
		return failure("draft_empty", "AI tidak menghasilkan teks draf. Coba lagi atau tulis pesan sendiri.")
	}
	if strings.Contains(result.Reply, "[[") {
		return failure("draft_invalid_content", "Draf berisi instruksi internal yang tidak dapat digunakan sebagai pesan. Coba lagi atau tulis pesan sendiri.")
	}
	return unknown
}
