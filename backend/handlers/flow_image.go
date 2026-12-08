// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"

	"github.com/gin-gonic/gin"
	_ "golang.org/x/image/webp"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

const maxFlowImageBytes = 10 * 1024 * 1024

var flowImageIDPattern = regexp.MustCompile(`^[a-f0-9]{64}\.(jpg|png|webp)$`)

func validFlowImageID(id string) bool { return flowImageIDPattern.MatchString(id) }

func flowImagePath(agentID uint, id string) string {
	return filepath.Join("data", "flow-images", fmt.Sprintf("agent-%d", agentID), id)
}

func flowImageBaseURL(c *gin.Context, agentID uint) string {
	return fmt.Sprintf("/api/agents/%d/flow/image?token=%s&image=", agentID, issueMediaToken(currentTenantID(c), agentID))
}

func flowResponse(c *gin.Context, f models.Flow) any {
	return struct {
		models.Flow
		ImageBaseURL string `json:"image_base_url"`
	}{Flow: f, ImageBaseURL: flowImageBaseURL(c, f.AgentID)}
}

// Drafts reference immutable, agent-scoped assets. Replacing/removing an image
// never changes an active flow or a draft saved in another browser tab.
func UploadFlowImage(c *gin.Context) {
	agentID, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxFlowImageBytes+1024*1024)
	defer func() {
		if c.Request.MultipartForm != nil {
			_ = c.Request.MultipartForm.RemoveAll()
		}
	}()
	file, err := c.FormFile("image")
	if err != nil || file.Size <= 0 || file.Size > maxFlowImageBytes {
		c.JSON(400, gin.H{"error": "Pilih gambar JPG, PNG, atau WebP, maksimal 10 MB."})
		return
	}
	reader, err := file.Open()
	if err != nil {
		c.JSON(400, gin.H{"error": "Gambar tidak bisa dibaca."})
		return
	}
	defer reader.Close()
	data, err := io.ReadAll(io.LimitReader(reader, maxFlowImageBytes+1))
	if err != nil || len(data) == 0 || len(data) > maxFlowImageBytes {
		c.JSON(400, gin.H{"error": "Gambar tidak bisa dibaca atau melebihi 10 MB."})
		return
	}
	config, format, err := image.DecodeConfig(bytes.NewReader(data))
	ext := map[string]string{"jpeg": "jpg", "png": "png", "webp": "webp"}[format]
	if err != nil || ext == "" {
		c.JSON(400, gin.H{"error": "Gunakan file gambar JPG, PNG, atau WebP yang valid."})
		return
	}
	if config.Width < 1 || config.Height < 1 || int64(config.Width)*int64(config.Height) > 40_000_000 {
		c.JSON(400, gin.H{"error": "Resolusi gambar maksimal 40 megapiksel."})
		return
	}
	if _, _, err := image.Decode(bytes.NewReader(data)); err != nil {
		c.JSON(400, gin.H{"error": "File gambar rusak. Pilih gambar lain."})
		return
	}
	sum := sha256.Sum256(data)
	id := hex.EncodeToString(sum[:]) + "." + ext
	path := flowImagePath(agentID, id)
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		c.JSON(500, gin.H{"error": "Gambar belum bisa disimpan."})
		return
	}
	temp, err := os.CreateTemp(filepath.Dir(path), ".upload-*")
	if err != nil {
		c.JSON(500, gin.H{"error": "Gambar belum bisa disimpan."})
		return
	}
	defer os.Remove(temp.Name())
	_, writeErr := temp.Write(data)
	closeErr := temp.Close()
	if writeErr != nil || closeErr != nil || os.Rename(temp.Name(), path) != nil {
		c.JSON(500, gin.H{"error": "Gambar belum bisa disimpan."})
		return
	}
	c.JSON(200, gin.H{"data": gin.H{"image": id}})
}

func readFlowImage(agentID uint, id string) ([]byte, string, error) {
	if !validFlowImageID(id) {
		return nil, "", fmt.Errorf("ID gambar tidak valid")
	}
	f, err := os.Open(flowImagePath(agentID, id))
	if err != nil {
		return nil, "", fmt.Errorf("gambar tidak tersedia")
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxFlowImageBytes+1))
	if err != nil || len(data) == 0 || len(data) > maxFlowImageBytes {
		return nil, "", fmt.Errorf("gambar tidak dapat dibaca")
	}
	sum := sha256.Sum256(data)
	if hex.EncodeToString(sum[:]) != id[:64] {
		return nil, "", fmt.Errorf("gambar telah berubah; unggah ulang")
	}
	mime := http.DetectContentType(data)
	if mime != "image/jpeg" && mime != "image/png" && mime != "image/webp" {
		return nil, "", fmt.Errorf("format gambar tidak valid")
	}
	return data, mime, nil
}

func validateFlowImages(agentID uint, s flowStructure) error {
	seen := map[string]bool{}
	for _, node := range s.Nodes {
		for _, option := range node.Options {
			if option.Image == "" || seen[option.Image] {
				continue
			}
			seen[option.Image] = true
			if !validFlowImageID(option.Image) {
				return fmt.Errorf("gambar pilihan %q tidak valid", option.Label)
			}
			info, err := os.Stat(flowImagePath(agentID, option.Image))
			if err != nil || !info.Mode().IsRegular() || info.Size() <= 0 || info.Size() > maxFlowImageBytes {
				return fmt.Errorf("unggah ulang gambar pada pilihan %q", option.Label)
			}
		}
	}
	return nil
}

func ServeFlowImage(c *gin.Context) {
	tenantID, scopedID, ok := tenantFromToken(c.Query("token"))
	if !ok {
		c.AbortWithStatus(401)
		return
	}
	id, err := strconv.ParseUint(c.Param("id"), 10, 64)
	if err != nil || id == 0 {
		c.AbortWithStatus(400)
		return
	}
	if scopedID != uint(id) {
		c.AbortWithStatus(403)
		return
	}
	var agent models.Agent
	if database.DB.Select("id").Where("id = ? AND tenant_id = ?", id, tenantID).First(&agent).Error != nil {
		c.AbortWithStatus(404)
		return
	}
	data, mime, err := readFlowImage(uint(id), c.Query("image"))
	if err != nil {
		c.AbortWithStatus(404)
		return
	}
	c.Header("Cache-Control", "private, max-age=300")
	c.Header("X-Content-Type-Options", "nosniff")
	c.Data(200, mime, data)
}
