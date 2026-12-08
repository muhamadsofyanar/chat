// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

// Semua fitur selalu diizinkan (internal company, tanpa paket langganan).
const planFeatureMessage = ""

// featAPI dipakai gating REST API (di edisi ini selalu diizinkan).
const featAPI = "api"

func tenantPlanAllows(tenantID uint, feature string) bool {
	return true
}

func agentPlanAllows(agentID uint, feature string) bool {
	return true
}
