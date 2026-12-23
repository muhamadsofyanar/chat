// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"io"
	"os"
	"strings"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

type forwardRequest struct {
	Sender   string     `json:"sender"`
	ID       string     `json:"message_id"`
	EditedAt *time.Time `json:"edited_at"`
}

func forwardable(row models.ChatHistory, req forwardRequest) bool {
	if row.WAMsgID != req.ID || req.ID == "" || row.Sender != req.Sender || row.Revoked || !inboxMessageSent(row) || row.DeliveryStatus == "uncertain" || row.Message == otpPlaceholder || row.Reply == otpPlaceholder {
		return false
	}
	if (req.EditedAt == nil) != (row.EditedAt == nil) || req.EditedAt != nil && !req.EditedAt.Equal(*row.EditedAt) {
		return false
	}
	switch row.MediaType {
	case "", "image", "audio", "video", "sticker", "document":
		return true
	}
	return false
}

func forwardBytes(agent uint, row models.ChatHistory) ([]byte, error) {
	path := row.MediaPath
	if len(row.MediaMetadata) > 0 && inboxCacheSize(path) == 0 {
		media := fetchInboxHistoricalMedia(agent, row.ID)
		if media.Status != 0 {
			return nil, errors.New(media.Message)
		}
		path = media.Path
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, errors.New("lampiran tidak tersedia")
	}
	defer file.Close()
	const maxSize = 64 << 20
	data, err := io.ReadAll(io.LimitReader(file, maxSize+1))
	if err != nil || len(data) == 0 || len(data) > maxSize {
		return nil, errors.New("lampiran kosong, rusak, atau lebih dari 64 MB")
	}
	return data, nil
}

// Never trust file paths, captions, ownership or media URLs from the forward dialog.
func prepareForward(id uint, to string, req forwardRequest) (services.Outbound, error) {
	req.Sender = services.NormalizeInboxSender(req.Sender)
	if req.Sender == "" || to == req.Sender || services.IsWhatsAppServiceSender(req.Sender) {
		return services.Outbound{}, errors.New("pilih chat tujuan yang berbeda")
	}
	var source models.ChatHistory
	err := database.DB.Where("agent_id=? AND sender=? AND wa_msg_id=?", id, req.Sender, req.ID).First(&source).Error
	if err != nil || !forwardable(source, req) || privateOTP(id, req.ID) {
		return services.Outbound{}, errors.New("pesan berubah atau tidak dapat diteruskan")
	}
	text := source.Message
	if services.IsOutgoingHistoryMessage(source) {
		text = source.Reply
	}
	if services.IsGroupJID(req.Sender) && source.ParticipantName != "" {
		text = strings.TrimPrefix(text, source.ParticipantName+": ")
	}
	out := services.Outbound{To: to, Type: source.MediaType, ForwardID: source.WAMsgID, Text: text, MIME: source.Mimetype, Filename: source.FileName}
	if source.MediaType != "" {
		bytes, err := forwardBytes(id, source)
		if err != nil {
			return services.Outbound{}, err
		}
		out.Bytes = bytes
		out.Audio.VoiceNote = source.VoiceNote
		documentLabel := source.MediaType == "document" && text == "📄 "+source.FileName
		if documentLabel || source.MediaType == "audio" || source.MediaType == "sticker" || text == mediaPlaceholder(source.MediaType, source.FileName) || strings.Contains(text, "dari riwayat WhatsApp") {
			out.Text = ""
		}
	} else if strings.TrimSpace(text) == "" {
		return services.Outbound{}, errors.New("teks tidak tersedia")
	}
	out.BeforeSend = func() error {
		var current models.ChatHistory
		if err := database.DB.Omit("MediaMetadata", "MediaText").Where("agent_id=? AND id=?", id, source.ID).First(&current).Error; err != nil || !forwardable(current, req) || current.Message != source.Message || current.Reply != source.Reply || current.MediaType != source.MediaType {
			return errors.New("pesan asal sudah berubah")
		}
		return nil
	}
	return out, nil
}

type storedVote struct {
	At      int64 `json:"at"`
	Options []int `json:"options"`
}

// Store only per-poll pseudonyms and option indexes. Re-voting replaces the
// previous ballot and a cleared ballot retains its timestamp as a tombstone.
func OnWAPollVote(id uint, v services.PollVote) error {
	if id == 0 || v.Sender == "" || v.ID == "" || v.Voter == "" || v.At <= 0 {
		return nil
	}
	changed := false
	pollQuestion := ""
	var chosenOptions []string
	err := database.DB.Transaction(func(tx *gorm.DB) error {
		var row models.ChatHistory
		err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Select("id", "wa_msg_id", "poll_json", "poll_votes").Where("agent_id=? AND sender=? AND wa_msg_id=? AND media_type='poll' AND COALESCE(revoked,false)=false", id, v.Sender, v.ID).First(&row).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		var poll services.InboxPoll
		if row.WAMsgID != v.ID || json.Unmarshal([]byte(row.PollJSON), &poll) != nil || !poll.Multiple && len(v.Choices) > 1 {
			return nil
		}
		votes := map[string]storedVote{}
		if row.PollVotes != "" {
			if err := json.Unmarshal([]byte(row.PollVotes), &votes); err != nil {
				return err
			}
		}
		if votes == nil || votes[v.Voter].At >= v.At || (v.Alternate != "" && votes[v.Alternate].At >= v.At) {
			return nil
		}
		next := storedVote{At: v.At}
		seen := map[string]bool{}
		for _, hash := range v.Choices {
			if seen[string(hash)] {
				return nil
			}
			seen[string(hash)] = true
			for index, name := range poll.Options {
				h := sha256.Sum256([]byte(name))
				if string(hash) == string(h[:]) {
					next.Options = append(next.Options, index)
					break
				}
			}
		}
		if len(next.Options) != len(v.Choices) {
			return nil
		}
		if v.Alternate != "" {
			delete(votes, v.Alternate)
		}
		votes[v.Voter] = next
		poll.Counts = make([]int, len(poll.Options))
		for _, vote := range votes {
			for _, i := range vote.Options {
				if i >= 0 && i < len(poll.Counts) {
					poll.Counts[i]++
				}
			}
		}
		raw, err := json.Marshal(votes)
		if err != nil {
			return err
		}
		pollQuestion = poll.Question
		chosenOptions = make([]string, 0, len(next.Options))
		for _, idx := range next.Options {
			if idx >= 0 && idx < len(poll.Options) {
				chosenOptions = append(chosenOptions, poll.Options[idx])
			}
		}
		changed = true
		return tx.Model(&row).Updates(map[string]any{"poll_json": poll.JSON(), "poll_votes": string(raw)}).Error
	})
	if changed && err == nil {
		inboxEvents.publish(id, v.Sender, "poll", v.ID)
		dispatchPollVoteWebhook(id, v, pollQuestion, chosenOptions)
	}
	return err
}
