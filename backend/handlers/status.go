// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"errors"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
	"unicode/utf8"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
)

// Immediate and scheduled stories use the same durable queue. A 202 response
// acknowledges storage only; the worker records WhatsApp's send result later.
func CreateStatus(c *gin.Context) {
	createStatus(c, func(id uint) bool { return services.WA(id).IsConnected() })
}

func createStatus(c *gin.Context, connected func(uint) bool) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, services.StatusVideoMaxBytes+(64<<10))
	if err := c.Request.ParseMultipartForm(1 << 20); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			c.JSON(413, gin.H{"error": "Unggahan terlalu besar. Gambar maksimal 5 MB; video maksimal 16 MB."})
		} else {
			c.JSON(400, gin.H{"error": "Form status tidak dapat dibaca"})
		}
		return
	}
	if c.Request.MultipartForm != nil {
		defer c.Request.MultipartForm.RemoveAll()
	}
	tid := currentTenantID(c)
	text := strings.TrimSpace(c.PostForm("text"))
	// Browsers encode multipart textarea line breaks as CRLF. Match the editor's
	// character count and keep captions identical across Windows/macOS/mobile.
	text = strings.ReplaceAll(strings.ReplaceAll(text, "\r\n", "\n"), "\r", "\n")
	now := time.Now()
	runAt := now
	runAtStr := strings.TrimSpace(c.PostForm("run_at"))
	if runAtStr != "" {
		var err error
		runAt, err = time.Parse(time.RFC3339, runAtStr)
		if err != nil {
			c.JSON(400, gin.H{"error": "Waktu jadwal tidak valid"})
			return
		}
		if !runAt.After(now) {
			c.JSON(400, gin.H{"error": "Pilih waktu jadwal di masa depan"})
			return
		}
		if !tenantPlanAllows(tid, "schedule") {
			c.JSON(403, gin.H{"error": planFeatureMessage})
			return
		}
	} else if !connected(id) {
		c.JSON(409, gin.H{"error": "WhatsApp belum tersambung. Sambungkan nomor atau pilih Jadwalkan."})
		return
	}
	startBy, _, err := parseScheduleWindow(c, runAt, false)
	if err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	var mediaBytes []byte
	var info services.StatusMediaInfo
	fh, err := c.FormFile("file")
	if err == nil {
		if len(c.Request.MultipartForm.File["file"]) > 1 {
			c.JSON(400, gin.H{"error": "Pilih satu gambar atau video untuk setiap status"})
			return
		}
		f, openErr := fh.Open()
		if openErr != nil {
			c.JSON(400, gin.H{"error": "File tidak dapat dibaca"})
			return
		}
		defer f.Close()
		mediaBytes, err = io.ReadAll(io.LimitReader(f, services.StatusVideoMaxBytes+1))
		if err != nil {
			c.JSON(400, gin.H{"error": "File tidak dapat dibaca"})
			return
		}
		info, err = services.InspectStatusMedia(mediaBytes)
		if err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
	} else if !errors.Is(err, http.ErrMissingFile) {
		c.JSON(400, gin.H{"error": "Lampiran tidak dapat dibaca"})
		return
	}
	if text == "" && len(mediaBytes) == 0 {
		c.JSON(400, gin.H{"error": "Isi teks, tautan, atau tambahkan media terlebih dahulu"})
		return
	}
	limit := services.StatusTextMaxChars
	if len(mediaBytes) > 0 {
		limit = services.StatusCaptionMaxChars
	}
	if utf8.RuneCountInString(text) > limit {
		c.JSON(400, gin.H{"error": "Teks atau caption melebihi batas karakter", "max_chars": limit})
		return
	}

	var mediaPath string
	if len(mediaBytes) > 0 {
		// No caller-controlled filename or path is used for stored stories.
		mediaPath = storeMedia(id, mediaBytes, info.Mimetype, "")
		if mediaPath == "" {
			c.JSON(500, gin.H{"error": "Media belum berhasil disimpan. Coba unggah ulang."})
			return
		}
	}
	rec := models.ScheduledStatus{TenantID: tid, AgentID: id, RunAt: runAt, StartBy: startBy, Text: text, MediaType: info.Kind, Mimetype: info.Mimetype, MediaPath: mediaPath, Status: "scheduled"}
	if err := database.DB.Create(&rec).Error; err != nil {
		if mediaPath != "" {
			_ = os.Remove(mediaPath)
		}
		c.JSON(500, gin.H{"error": "Status belum berhasil disimpan"})
		return
	}
	wakeStatusScheduler()
	c.JSON(http.StatusAccepted, gin.H{"data": rec})
}

func ListStatuses(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var ss []models.ScheduledStatus
	if err := database.DB.Where("agent_id = ?", id).Order("run_at desc, id desc").Limit(100).Find(&ss).Error; err != nil {
		c.JSON(500, gin.H{"error": "Riwayat status belum dapat dimuat"})
		return
	}
	for i := range ss {
		if ss[i].StartBy == nil {
			start := startDeadline(ss[i].RunAt, nil)
			ss[i].StartBy = &start
		}
	}
	c.JSON(200, gin.H{"data": ss})
}

func CancelStatus(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	result := database.DB.Model(&models.ScheduledStatus{}).
		Where("id = ? AND agent_id = ? AND status = ?", c.Param("sid"), id, "scheduled").
		Updates(map[string]any{"status": "cancelled", "error": ""})
	if result.Error != nil {
		c.JSON(500, gin.H{"error": "Jadwal belum dapat dibatalkan"})
		return
	}
	if result.RowsAffected != 1 {
		c.JSON(409, gin.H{"error": "Status sudah diproses atau tidak tersedia. Muat ulang riwayat untuk memeriksa hasilnya."})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}
