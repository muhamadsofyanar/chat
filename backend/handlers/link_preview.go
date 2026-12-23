// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"net/http"
	"strings"

	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
)

// LinkPreview — GET /agents/:id/link-preview?url=...
// Mengambil OpenGraph/title dari satu URL publik untuk preview otomatis di
// Inbox. Aman SSRF (PublicHTTPTransport); 400/404 bila URL tidak valid
// atau tidak ada data preview — frontend cukup menyembunyikan kartu.
func LinkPreview(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	raw := strings.TrimSpace(c.Query("url"))
	if raw == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "url wajib diisi"})
		return
	}
	if len(raw) > 2048 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "url terlalu panjang"})
		return
	}
	preview, err := services.InboxLinkPreview(c.Request.Context(), id, raw)
	if err != nil {
		// URL tidak aman (SSRF), gagal fetch, atau tanpa data og — bukan error
		// fatal untuk UX; frontend hanya tidak menampilkan kartu.
		c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
		return
	}
	c.Header("Cache-Control", "private, no-store")
	c.JSON(http.StatusOK, gin.H{"data": preview})
}
