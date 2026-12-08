package handlers

import (
	"bytes"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/png"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"go.mau.fi/whatsmeow/types"
	"wa-assistant/backend/models"
)

func flowImageFixture(t *testing.T) (string, []byte) {
	t.Helper()
	var body bytes.Buffer
	picture := image.NewRGBA(image.Rect(0, 0, 3, 3))
	picture.Set(1, 1, color.RGBA{R: 20, G: 80, B: 180, A: 255})
	if err := png.Encode(&body, picture); err != nil {
		t.Fatal(err)
	}
	c, w := productImageRequest(0, false, body.Bytes())
	UploadFlowImage(c)
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	var response struct {
		Data struct {
			Image string `json:"image"`
		} `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	return response.Data.Image, body.Bytes()
}

func TestFlowImageUploadValidationAndAgentIsolation(t *testing.T) {
	t.Chdir(t.TempDir())
	db := workflowTestDB(t)
	db.AutoMigrate(&models.Flow{}, &models.FlowSession{})
	id, imageBytes := flowImageFixture(t)
	if !validFlowImageID(id) {
		t.Fatal("opaque image ID missing")
	}
	if data, _, err := readFlowImage(1, id); err != nil || !bytes.Equal(data, imageBytes) {
		t.Fatal("stored bytes differ", err)
	}
	if _, _, err := readFlowImage(2, id); err == nil {
		t.Fatal("cross-agent image read")
	}
	for _, bad := range [][]byte{[]byte("not an image"), imageBytes[:33], make([]byte, maxFlowImageBytes+1)} {
		c, w := productImageRequest(0, false, bad)
		UploadFlowImage(c)
		if w.Code != 400 {
			t.Fatal("invalid image accepted", w.Code)
		}
	}
	c, w := productImageRequest(0, false, imageBytes)
	c.Params[0].Value = "2"
	UploadFlowImage(c)
	if w.Code != 404 {
		t.Fatal("unknown agent upload accepted", w.Code)
	}
	for _, unsafe := range []string{"../../.env", "/tmp/picture.png", "https://example.test/image.png"} {
		if _, _, err := readFlowImage(1, unsafe); err == nil {
			t.Fatal("unsafe source accepted")
		}
	}
	s := validTestFlow()
	n := s.Nodes["products"]
	n.Options[0].Image = id
	n.Options[0].Reply = ""
	s.Nodes["products"] = n
	raw, _ := json.Marshal(s)
	if w := workflowRequest(t, SaveFlow, gin.H{"enabled": true, "trigger": "menu", "structure": string(raw)}, gin.Params{{Key: "id", Value: "1"}}); w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	if err := validateFlowImages(2, s); err == nil {
		t.Fatal("other agent's asset accepted")
	}
	for _, scope := range []struct {
		token  string
		status int
	}{{"", 401}, {issueMediaToken(1, 2), 403}, {issueMediaToken(2, 1), 404}, {issueMediaToken(1, 1), 200}} {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Params = gin.Params{{Key: "id", Value: "1"}}
		c.Request = httptest.NewRequest("GET", "/image?image="+id+"&token="+scope.token, nil)
		ServeFlowImage(c)
		if w.Code != scope.status {
			t.Fatalf("scoped image: got %d want %d", w.Code, scope.status)
		}
		if w.Code == 200 && !bytes.Equal(w.Body.Bytes(), imageBytes) {
			t.Fatal("served image differs")
		}
	}
}

func TestFlowImagePreviewUsesSameCaptionAndMenuParts(t *testing.T) {
	t.Chdir(t.TempDir())
	workflowTestDB(t)
	id, _ := flowImageFixture(t)
	for _, action := range []string{"reply", "reply_menu", "handoff"} {
		for _, caption := range []string{"Ini katalog kami.", strings.Repeat("Pesan lengkap. ", 100)} {
			s := validTestFlow()
			n := s.Nodes["products"]
			n.Options[0] = flowOption{Key: "1", Label: "Katalog", Action: action, Reply: caption, Image: id}
			s.Nodes["products"] = n
			raw, _ := json.Marshal(s)
			f := models.Flow{Trigger: "menu", MatchType: "exact", DisplayMode: "auto", Structure: string(raw)}
			step := advanceFlow(f, s, "products", "1", "")
			parts := flowDeliveryParts(step.flowResult)
			w := workflowRequest(t, PreviewFlow, gin.H{"config": f, "node_id": "products", "text": "1"}, gin.Params{{Key: "id", Value: "1"}})
			if w.Code != 200 {
				t.Fatal(w.Body.String())
			}
			var response struct {
				Data struct {
					Messages []struct {
						Text     string
						ImageURL string `json:"image_url"`
						Buttons  []any
					}
				}
			}
			json.Unmarshal(w.Body.Bytes(), &response)
			if len(parts) != len(response.Data.Messages) {
				t.Fatal("preview/send part count differs")
			}
			for i, p := range parts {
				if p.Text != response.Data.Messages[i].Text || len(p.Buttons) != len(response.Data.Messages[i].Buttons) {
					t.Fatal("preview differs from delivery")
				}
			}
			if !strings.Contains(response.Data.Messages[0].ImageURL, id) {
				t.Fatal("image not in preview")
			}
			if len([]rune(parts[0].Text)) > 1000 {
				t.Fatal("caption too long")
			}
			if action == "reply_menu" && !strings.Contains(parts[len(parts)-1].Text, "Daftar produk") {
				t.Fatal("menu lost after image")
			}
			if action == "handoff" && !step.handoff {
				t.Fatal("handoff lost")
			}
		}
	}
}

func TestFlowImageDeliveryPersistsCaptionReceiptAndImmutableCopy(t *testing.T) {
	for _, failure := range []string{"", "transport", "takeover"} {
		t.Run("case_"+failure, func(t *testing.T) {
			t.Chdir(t.TempDir())
			db := workflowTestDB(t)
			db.AutoMigrate(&models.Flow{}, &models.FlowSession{})
			id, data := flowImageFixture(t)
			s := validTestFlow()
			n := s.Nodes["products"]
			n.Options[0] = flowOption{Key: "1", Label: "Katalog", Action: "reply", Reply: "Foto dan teks sesuai.", Image: id}
			s.Nodes["products"] = n
			raw, _ := json.Marshal(s)
			f := models.Flow{AgentID: 1, Enabled: true, Trigger: "menu", MatchType: "exact", DisplayMode: "text", Structure: string(raw)}
			db.Create(&f)
			result := advanceFlow(f, s, "products", "1", "").flowResult
			previous := sendFlowImage
			t.Cleanup(func() { sendFlowImage = previous })
			allowed := true
			sendFlowImage = func(agentID uint, sender, caption, mime string, payload []byte, guard func() error) (string, error) {
				if caption != "Foto dan teks sesuai." || mime != "image/png" || !bytes.Equal(payload, data) {
					t.Fatal("wrong image or caption")
				}
				if failure == "takeover" {
					allowed = false
				}
				if err := guard(); err != nil {
					return "", err
				}
				if failure == "transport" {
					return "", errors.New("offline")
				}
				return "flow-image-receipt", nil
			}
			err := deliverFlowImageReply(1, "6285727324034", result, 0, func() bool { return allowed })
			if (err != nil) != (failure != "") {
				t.Fatal("unexpected delivery result", err)
			}
			var rows []models.ChatHistory
			db.Find(&rows)
			if failure == "takeover" {
				if len(rows) != 0 {
					t.Fatal("cancelled image logged as sent")
				}
				return
			}
			if len(rows) != 1 || rows[0].Reply != n.Options[0].Reply || rows[0].MediaType != "image" || rows[0].FromHuman {
				t.Fatal("incorrect image history", rows)
			}
			row := rows[0]
			if failure == "transport" && (row.DeliveryStatus != "pending_retry" || row.NextRetryAt == nil) {
				t.Fatal("retry payload missing")
			}
			if failure == "" && row.WAMsgID != "flow-image-receipt" {
				t.Fatal("delivery receipt missing")
			}
			if err := validateFlowImageRetry(row, data); err != nil {
				t.Fatal("valid retry rejected", err)
			}
			os.Remove(flowImagePath(1, id))
			copyData, err := os.ReadFile(row.MediaPath)
			if err != nil || !bytes.Equal(copyData, data) {
				t.Fatal("history image depends on source")
			}
			row.AgentID = 2
			if validateFlowImageRetry(row, data) == nil {
				t.Fatal("cross-agent retry accepted")
			}
			row.AgentID = 1
			if validateFlowImageRetry(row, []byte("replaced")) == nil {
				t.Fatal("modified image retry accepted")
			}
			db.Model(&f).Update("enabled", false)
			if validateFlowImageRetry(row, data) == nil {
				t.Fatal("disabled flow retried")
			}
		})
	}
}

func TestFlowImageLongReplyKeepsCompleteTextAfterImage(t *testing.T) {
	t.Chdir(t.TempDir())
	db := workflowTestDB(t)
	db.AutoMigrate(&models.Flow{})
	id, _ := flowImageFixture(t)
	f := models.Flow{AgentID: 1, Enabled: true, Structure: "fixture"}
	db.Create(&f)
	caption := strings.Repeat("Informasi produk lengkap. ", 100)
	result := flowResult{handled: true, imageID: id, imageCaption: caption, revision: flowRevision(f)}
	oldImage, oldText := sendFlowImage, sendAutomaticReplyPart
	t.Cleanup(func() { sendFlowImage = oldImage; sendAutomaticReplyPart = oldText })
	order := []string{}
	sendFlowImage = func(_ uint, _, caption, _ string, _ []byte, guard func() error) (string, error) {
		if caption != "" {
			t.Fatal("oversize caption sent")
		}
		order = append(order, "image")
		return "image-id", guard()
	}
	sendAutomaticReplyPart = func(_ uint, _ types.JID, text string, _ time.Duration, guard func() error) (string, error) {
		if text != strings.TrimSpace(caption) {
			t.Fatal("text truncated")
		}
		order = append(order, "text")
		return "text-id", guard()
	}
	if err := deliverFlowImageReply(1, "6285727324034", result, 0, func() bool { return true }); err != nil {
		t.Fatal(err)
	}
	if strings.Join(order, ",") != "image,text" {
		t.Fatal("wrong delivery order", order)
	}
}
