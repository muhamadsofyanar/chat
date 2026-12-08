// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package license

// Watermark metadata yang disuntikkan secara dinamis saat diunduh dari LMS NgertiKode.
// Informasi ini adalah tanda tangan hak cipta dan jejak kepemilikan resmi pembeli.
var (
	WatermarkOwner       = "Muhamad Sofyan"
	WatermarkEmail       = "mhmdsofyan88@gmail.com"
	WatermarkOrderID     = "INV-20261208104107-7A396C1D80"
	WatermarkFingerprint = "41adfd56a28dbcdac82c393844b8261e985aa8b74489a5f4ec2cc6c3763d1dbe"
)

type WatermarkInfo struct {
	Owner       string `json:"owner"`
	Email       string `json:"email"`
	OrderID     string `json:"order_id"`
	Fingerprint string `json:"fingerprint"`
	IsBound     bool   `json:"is_bound"`
}

// GetWatermark mengembalikan informasi kepemilikan lisensi yang tertanam di source code.
func GetWatermark() WatermarkInfo {
	isBound := WatermarkOwner != "{{LICENSE_"+"OWNER}}" && WatermarkEmail != "{{LICENSE_"+"EMAIL}}"
	return WatermarkInfo{
		Owner:       WatermarkOwner,
		Email:       WatermarkEmail,
		OrderID:     WatermarkOrderID,
		Fingerprint: WatermarkFingerprint,
		IsBound:     isBound,
	}
}
