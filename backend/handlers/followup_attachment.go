// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/models"
)

const followUpFileLimit = 16 << 20

// Keep text-only clients on JSON. Only a multipart upload can set a file.
// No client-supplied path, MIME or file size is ever trusted.
func bindFollowUpTask(c *gin.Context, req *followUpTaskRequest) bool {
	if c.ContentType() != "multipart/form-data" {
		if c.ShouldBindJSON(req) != nil {
			c.JSON(400, gin.H{"error": "Data pengingat tidak valid."})
			return false
		}
		return true
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, followUpFileLimit+64<<10)
	if err := c.Request.ParseMultipartForm(1 << 20); err != nil {
		c.JSON(400, gin.H{"error": "Pilih satu file, maksimal 16 MB."})
		return false
	}
	form := c.Request.MultipartForm
	if len(form.Value["task"]) != 1 || json.Unmarshal([]byte(form.Value["task"][0]), req) != nil || req.RemoveFile || len(form.File) != 1 || len(form.File["file"]) != 1 {
		c.JSON(400, gin.H{"error": "Data pengingat atau file tidak valid."})
		return false
	}
	f := form.File["file"][0]
	name := strings.TrimSpace(filepath.Base(strings.ReplaceAll(f.Filename, "\\", "/")))
	if name == "." || name == ".." || name == "/" || name == "" || len(name) > 255 || !utf8.ValidString(name) || strings.IndexFunc(name, unicode.IsControl) >= 0 || f.Size <= 0 || f.Size > followUpFileLimit {
		c.JSON(400, gin.H{"error": "Pilih file yang valid, maksimal 16 MB."})
		return false
	}
	f.Filename = name
	req.upload = f
	return true
}

func storeFollowUpFile(c *gin.Context, agentID uint, f *multipart.FileHeader) (models.FollowUpTask, bool) {
	if f == nil {
		return models.FollowUpTask{}, true
	}
	src, err := f.Open()
	if err != nil {
		c.JSON(400, gin.H{"error": "File tidak bisa dibaca."})
		return models.FollowUpTask{}, false
	}
	defer src.Close()
	data, err := io.ReadAll(io.LimitReader(src, followUpFileLimit+1))
	if err != nil || int64(len(data)) != f.Size {
		c.JSON(400, gin.H{"error": "File tidak lengkap."})
		return models.FollowUpTask{}, false
	}
	// Store with an inert extension, separate from the displayed name.
	path := storeMedia(agentID, data, "application/octet-stream", "attachment.bin")
	if path == "" {
		c.JSON(500, gin.H{"error": "File gagal disimpan."})
		return models.FollowUpTask{}, false
	}
	typ, _, _ := mime.ParseMediaType(http.DetectContentType(data))
	return models.FollowUpTask{FileName: f.Filename, FileSize: f.Size, MediaPath: path, Mimetype: typ}, true
}

func openFollowUpFile(task models.FollowUpTask) (*os.File, error) {
	dir := fmt.Sprintf("data/media/agent-%d", task.AgentID)
	if task.FileName == "" || task.FileSize <= 0 || task.FileSize > followUpFileLimit || filepath.Dir(task.MediaPath) != filepath.Clean(dir) {
		return nil, os.ErrNotExist
	}
	f, err := os.Open(task.MediaPath)
	if err != nil {
		return nil, err
	}
	info, err := f.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() != task.FileSize {
		f.Close()
		return nil, os.ErrNotExist
	}
	return f, nil
}

func GetFollowUpTaskFile(c *gin.Context) {
	task, ok := resolveFollowUpTask(c)
	if !ok {
		return
	}
	f, err := openFollowUpFile(task)
	if err != nil {
		c.JSON(404, gin.H{"error": "File tidak tersedia."})
		return
	}
	defer f.Close()
	c.Header("Cache-Control", "private, no-store")
	c.Header("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": task.FileName}))
	c.Header("Content-Type", "application/octet-stream")
	c.Header("X-Content-Type-Options", "nosniff")
	http.ServeContent(c.Writer, c.Request, task.FileName, task.UpdatedAt, f)
}
