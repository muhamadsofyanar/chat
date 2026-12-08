package handlers

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/models"
)

func TestValidateAudioUpload(t *testing.T) {
	opus := append([]byte("OggS\x00\x02"), bytes.Repeat([]byte{0}, 24)...)
	opus = append(opus, []byte("OpusHead\x01\x02")...)
	cases := []struct {
		name, file, header, wantMIME string
		data                         []byte
		voice, wantAudio             bool
		wantError                    string
	}{
		{"mp3 attachment", "song.mp3", "application/octet-stream", "audio/mpeg", []byte("mp3"), false, true, ""},
		{"recorded voice", "note.ogg", "audio/ogg", "audio/ogg; codecs=opus", opus, true, true, ""},
		{"video stays video", "clip.mp4", "video/mp4", "", []byte("video"), false, false, ""},
		{"mislabeled voice", "song.mp3", "audio/mpeg", "", []byte("mp3"), true, true, "Ogg/Opus"},
		{"ogg without opus", "broken.ogg", "audio/ogg", "", []byte("OggS not opus"), false, true, "Ogg/Opus"},
		{"unsupported audio", "sample.wav", "audio/wav", "", []byte("wave"), false, false, "belum didukung"},
		{"too large", "song.mp3", "audio/mpeg", "", bytes.Repeat([]byte{0}, maxAudioUploadBytes+1), false, true, "16 MB"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			mime, isAudio, err := validateAudioUpload(tc.file, tc.header, tc.data, tc.voice)
			if (tc.wantError == "" && mime != tc.wantMIME) || isAudio != tc.wantAudio {
				t.Fatalf("got mime=%q audio=%v; want mime=%q audio=%v", mime, isAudio, tc.wantMIME, tc.wantAudio)
			}
			if tc.wantError == "" && err != nil || tc.wantError != "" && (err == nil || !strings.Contains(err.Error(), tc.wantError)) {
				t.Fatalf("got error %v; want %q", err, tc.wantError)
			}
		})
	}
}

func TestCreateScheduleAcceptsAudioOnlyVoiceNote(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.ScheduledMessage{}); err != nil {
		t.Fatal(err)
	}
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	fields := map[string]string{
		"message": "", "voice_note": "true", "audio_seconds": "7",
		"recipients": `[{"number":"628123456789","name":"Test"}]`,
		"run_at":     time.Now().Add(2 * time.Hour).Format(time.RFC3339),
	}
	for key, value := range fields {
		if err := writer.WriteField(key, value); err != nil {
			t.Fatal(err)
		}
	}
	part, err := writer.CreateFormFile("file", "voice-note.ogg")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write(append([]byte("OggS\x00\x02"), []byte("OpusHead\x01\x02")...)); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("POST", "/api/agents/1/schedule", &body)
	c.Request.Header.Set("Content-Type", writer.FormDataContentType())
	c.Params = gin.Params{{Key: "id", Value: "1"}}
	c.Set("tenant_id", uint(1))
	c.Set("user_id", uint(7))
	c.Set("role", "admin")
	CreateSchedule(c)
	if w.Code != 200 {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	var response struct {
		Data models.ScheduledMessage `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	var s models.ScheduledMessage
	if err := db.First(&s, response.Data.ID).Error; err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.Remove(s.MediaPath) })
	if s.MediaType != "audio" || !s.VoiceNote || s.AudioSeconds != 7 || s.Mimetype != "audio/ogg; codecs=opus" {
		t.Fatalf("unexpected scheduled voice note: type=%q voice=%v seconds=%d mime=%q", s.MediaType, s.VoiceNote, s.AudioSeconds, s.Mimetype)
	}
	if s.MediaPath == "" {
		t.Fatal("scheduled media was not saved")
	}
}
