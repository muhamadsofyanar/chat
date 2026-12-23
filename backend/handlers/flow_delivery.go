// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"go.mau.fi/whatsmeow/types"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

type flowDeliveryPart struct {
	Text     string
	Image    string
	Buttons  []services.ReplyButton
	Fallback string
}

// A short reply is the image caption. Long replies retain every character in
// a following text bubble; the menu is always separate from the image answer.
func flowDeliveryParts(result flowResult) []flowDeliveryPart {
	var parts []flowDeliveryPart
	if result.imageID != "" {
		caption := strings.TrimSpace(result.imageCaption)
		if len([]rune(caption)) <= 1000 {
			parts = append(parts, flowDeliveryPart{Text: caption, Image: result.imageID})
		} else {
			parts = append(parts, flowDeliveryPart{Image: result.imageID}, flowDeliveryPart{Text: caption})
		}
	}
	if strings.TrimSpace(result.reply) != "" {
		parts = append(parts, flowDeliveryPart{Text: result.reply, Buttons: result.buttons, Fallback: result.fallback})
	}
	return parts
}

func flowPreviewMessages(c *gin.Context, agentID uint, result flowResult) []gin.H {
	messages := make([]gin.H, 0)
	for _, part := range flowDeliveryParts(result) {
		buttons := make([]gin.H, 0, len(part.Buttons))
		for _, button := range part.Buttons {
			buttons = append(buttons, gin.H{"id": button.ID, "label": button.Text})
		}
		message := gin.H{"text": part.Text, "buttons": buttons}
		if part.Image != "" {
			message["image_url"] = flowImageBaseURL(c, agentID) + part.Image
		}
		messages = append(messages, message)
	}
	return messages
}

func flowRevision(f models.Flow) string {
	sum := sha256.Sum256([]byte(f.Structure))
	return hex.EncodeToString(sum[:])
}

type flowImageSnapshot struct {
	AgentID  uint   `json:"agent_id"`
	Image    string `json:"image"`
	Caption  string `json:"caption"`
	Revision string `json:"revision"`
}

func validateFlowImageRetry(row models.ChatHistory, data []byte) error {
	var snapshot flowImageSnapshot
	if json.Unmarshal([]byte(row.FlowImageJSON), &snapshot) != nil || snapshot.AgentID != row.AgentID || !validFlowImageID(snapshot.Image) || snapshot.Caption != row.Reply {
		return fmt.Errorf("sumber gambar alur tidak valid")
	}
	sum := sha256.Sum256(data)
	if hex.EncodeToString(sum[:]) != snapshot.Image[:64] {
		return fmt.Errorf("salinan gambar alur berubah")
	}
	var f models.Flow
	if database.DB.Where("agent_id = ?", row.AgentID).First(&f).Error != nil || !f.Enabled || flowRevision(f) != snapshot.Revision {
		return fmt.Errorf("alur telah diubah atau dinonaktifkan")
	}
	return nil
}

var sendFlowImage = func(agentID uint, sender, caption, mime string, data []byte, guard func() error) (string, error) {
	return sendAutomaticOutbound(agentID, services.Outbound{To: sender, Type: "image", Text: caption, MIME: mime, Bytes: data}, guard)
}

func deliverFlowImageReply(agentID uint, sender string, result flowResult, handoffID uint, allowed func() bool) error {
	guard := func() error {
		if !allowed() {
			return errAutomaticReplyPaused
		}
		var current models.Flow
		if database.DB.Where("agent_id = ?", agentID).First(&current).Error != nil || !current.Enabled || flowRevision(current) != result.revision {
			return errAutomaticReplyPaused
		}
		return nil
	}
	if err := guard(); err != nil {
		return err
	}
	// Respect the selected menu delay once, including takeover during typing.
	minDelay, maxDelay := max(0, min(30, result.delayMin)), max(0, min(30, result.delayMax))
	seconds := minDelay
	if maxDelay > minDelay {
		seconds += rand.Intn(maxDelay - minDelay + 1)
	}
	if seconds > 0 {
		_ = services.WA(agentID).Typing(sender, true)
		time.Sleep(time.Duration(seconds) * time.Second)
		_ = services.WA(agentID).Typing(sender, false)
	}
	var firstErr error
	for _, part := range flowDeliveryParts(result) {
		if err := guard(); err != nil {
			return err
		}
		row := models.ChatHistory{AgentID: agentID, Sender: sender, Reply: part.Text}
		var sendErr error
		if part.Image != "" {
			data, mime, err := readFlowImage(agentID, part.Image)
			if err != nil {
				return err
			}
			row.MediaPath = storeMedia(agentID, data, mime, "")
			if row.MediaPath == "" {
				return fmt.Errorf("gambar alur tidak dapat disiapkan")
			}
			row.MediaType, row.Mimetype, row.FileName, row.MediaFetchStatus = "image", mime, filepath.Base(row.MediaPath), "available"
			snapshot, _ := json.Marshal(flowImageSnapshot{AgentID: agentID, Image: part.Image, Caption: part.Text, Revision: result.revision})
			row.FlowImageJSON = string(snapshot)
			row.WAMsgID, sendErr = sendFlowImage(agentID, sender, part.Text, mime, data, guard)
			if errors.Is(sendErr, errAutomaticReplyPaused) {
				_ = os.Remove(row.MediaPath)
				return sendErr
			}
		} else if len(part.Buttons) > 0 {
			row.WAMsgID, sendErr = sendAutomaticReplyButtons(agentID, sender, part.Text, "Pilih salah satu", part.Buttons, guard)
			if canFallbackToText(sendErr) {
				row.Reply = part.Fallback
				row.WAMsgID, sendErr = sendAutomaticReplyPart(agentID, types.NewJID(sender, types.DefaultUserServer), row.Reply, 0, guard)
			}
		} else {
			row.WAMsgID, sendErr = sendAutomaticReplyPart(agentID, types.NewJID(sender, types.DefaultUserServer), part.Text, 0, guard)
		}
		persistAutomaticReplyPayload(row, handoffID, sendErr)
		if recipientRejected(sendErr) || errors.Is(sendErr, errAutomaticReplyPaused) || errors.Is(sendErr, services.ErrWASendTimeout) {
			return sendErr
		}
		if firstErr == nil {
			firstErr = sendErr
		}
	}
	return firstErr
}
