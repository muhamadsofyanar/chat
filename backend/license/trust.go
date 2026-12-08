// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package license

import (
	_ "embed"
	"encoding/json"
)

//go:embed trust.json
var embeddedTrust []byte

func init() {
	var trust struct {
		Protocol  int    `json:"protocol"`
		Product   string `json:"product"`
		URL       string `json:"api_url"`
		PublicKey string `json:"public_key"`
	}
	if json.Unmarshal(embeddedTrust, &trust) == nil && trust.Protocol == 3 && trust.Product == "chatloop" {
		PinnedLicenseAPIURL = trust.URL
		PinnedLicenseSigningPublicKey = trust.PublicKey
	}
}
