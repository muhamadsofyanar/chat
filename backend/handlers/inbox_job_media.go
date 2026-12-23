// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

const inboxScheduleMax = 64 << 20

type inboxJobRequest struct {
	ID           uint                    `json:"id"`
	Action       string                  `json:"action"`
	Sender       string                  `json:"sender"`
	Body         string                  `json:"body"`
	DueAt        time.Time               `json:"due_at"`
	RequestID    string                  `json:"request_id"`
	Recurrence   string                  `json:"recurrence"`
	TimeZone     string                  `json:"timezone"`
	RepeatUntil  string                  `json:"repeat_until"`
	ContextToken string                  `json:"context_token"`
	Location     *services.InboxLocation `json:"location"`
	File         *multipart.FileHeader   `json:"-"`
}

func bindInboxJob(c *gin.Context, req *inboxJobRequest) bool {
	if c.ContentType() != "multipart/form-data" {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 64<<10)
		if c.ShouldBindJSON(req) != nil || req.Location != nil && req.Action != "create" {
			c.JSON(400, gin.H{"error": "Periksa nomor dan jadwal."})
			return false
		}
		return true
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, inboxScheduleMax+(128<<10))
	if err := c.Request.ParseMultipartForm(4 << 20); err != nil {
		c.JSON(400, gin.H{"error": "Periksa lampiran. Maksimal 64 MB."})
		return false
	}
	form := c.Request.MultipartForm
	if len(form.File) != 1 || len(form.File["file"]) != 1 || len(form.Value["job"]) != 1 || json.Unmarshal([]byte(form.Value["job"][0]), req) != nil || req.Action != "create" || req.Location != nil {
		c.JSON(400, gin.H{"error": "Pilih satu lampiran per jadwal."})
		return false
	}
	req.File = form.File["file"][0]
	return true
}

func readJobFile(r io.Reader) ([]byte, error) {
	data, err := io.ReadAll(io.LimitReader(r, inboxScheduleMax+1))
	if err != nil || len(data) == 0 || len(data) > inboxScheduleMax {
		return nil, errors.New("Lampiran kosong, rusak, atau melebihi 64 MB.")
	}
	return data, nil
}

func prepareScheduledPayload(j *models.InboxJob, req inboxJobRequest) error {
	if loc := req.Location; loc != nil {
		if loc.Validate() != nil || j.Body != "" || req.File != nil {
			return errors.New("Periksa lokasi. Kirim tanpa lampiran atau pesan lain.")
		}
		raw, _ := json.Marshal(loc)
		j.MediaType, j.LocationJSON, j.Body = "location", string(raw), loc.Text()
		return nil
	}
	fh := req.File
	if fh == nil {
		return nil
	}
	name := strings.TrimSpace(fh.Filename)
	if name == "" || strings.ContainsAny(name, "/\\\x00\r\n") || utf8.RuneCountInString(name) > 200 || len(filepath.Ext(name)) > 20 {
		return errors.New("Nama lampiran tidak valid.")
	}
	f, err := fh.Open()
	if err != nil {
		return errors.New("Lampiran tidak bisa dibuka.")
	}
	defer f.Close()
	data, err := readJobFile(f)
	if err != nil {
		return err
	}
	declared := strings.ToLower(strings.TrimSpace(strings.Split(fh.Header.Get("Content-Type"), ";")[0]))
	detected := http.DetectContentType(data)
	audio, ok, err := validateAudioUpload(name, declared, data, false)
	if err != nil {
		return err
	}
	j.MediaType, j.Mimetype = "document", "application/octet-stream"
	switch {
	case ok:
		if j.Body != "" {
			return errors.New("Kirim audio tanpa keterangan.")
		}
		j.MediaType, j.Mimetype = "audio", audio
	case detected == "image/jpeg" || detected == "image/png" || detected == "image/webp":
		j.MediaType, j.Mimetype = "image", detected
	case detected == "video/mp4" || detected == "video/webm":
		j.MediaType, j.Mimetype = "video", detected
	case declared == "image/jpeg" || declared == "image/png" || declared == "video/mp4":
		return errors.New("Isi file tidak sesuai format gambar atau video.")
	case detected == "application/pdf" || strings.HasPrefix(detected, "text/plain"):
		j.Mimetype = detected
	}
	j.FileName = name
	j.MediaHash = gateway.Digest(data)
	j.MediaPath = storeMedia(j.AgentID, data, j.Mimetype, name)
	if j.MediaPath == "" {
		return errors.New("Lampiran gagal disimpan.")
	}
	return nil
}

// Only load a file generated for this agent. The request never accepts a path.
func loadScheduledPayload(j models.InboxJob, out *services.Outbound) error {
	invalid := errors.New("Lampiran jadwal hilang atau berubah. Buat jadwal baru.")
	switch j.MediaType {
	case "":
		if j.MediaPath != "" || j.LocationJSON != "" {
			return invalid
		}
		return nil
	case "location":
		var loc services.InboxLocation
		if json.Unmarshal([]byte(j.LocationJSON), &loc) != nil || loc.Validate() != nil || loc.Text() != j.Body {
			return invalid
		}
		out.Location = &loc
	case "image", "video", "audio", "document":
		root := filepath.Join("data", "media", fmt.Sprintf("agent-%d", j.AgentID))
		if filepath.Dir(j.MediaPath) != root || filepath.Clean(j.MediaPath) != j.MediaPath || j.MediaHash == "" {
			return invalid
		}
		file, err := os.OpenInRoot(root, filepath.Base(j.MediaPath))
		if err != nil {
			return invalid
		}
		defer file.Close()
		data, err := readJobFile(file)
		if err != nil || gateway.Digest(data) != j.MediaHash {
			return invalid
		}
		out.Bytes, out.MIME, out.Filename = data, j.Mimetype, j.FileName
	default:
		return invalid
	}
	out.Type = j.MediaType
	return nil
}
