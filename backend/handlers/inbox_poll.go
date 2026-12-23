// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

type pollVoter struct {
	storedVote
	Name   string `json:"name,omitempty"`
	Number string `json:"number,omitempty"`
	Mine   bool   `json:"mine,omitempty"`
}

type inboxPollView struct {
	services.InboxPoll
	Voters []pollVoter `json:"voters,omitempty"`
}

// Join ballot pseudonyms only against identities known in this conversation.
// Never return the persisted keys or guess the identity of an unmatched voter.
func pollView(row models.ChatHistory, peers []services.PollIdentity, names map[string]string) (inboxPollView, bool) {
	var view inboxPollView
	if row.Revoked || row.MediaType != "poll" || json.Unmarshal([]byte(row.PollJSON), &view.InboxPoll) != nil || len(view.Options) < 2 || len(view.Options) > 12 {
		return view, false
	}
	if row.PollVotes == "" {
		return view, true
	}
	var votes map[string]storedVote
	if json.Unmarshal([]byte(row.PollVotes), &votes) != nil || votes == nil {
		return view, false
	}
	byKey := make(map[string]services.PollIdentity, len(peers))
	for _, peer := range peers {
		byKey[services.PollVoterKey(row.WAMsgID, peer.JID)] = peer
	}
	for key, vote := range votes {
		if len(vote.Options) == 0 || !validPollOptions(view.InboxPoll, vote.Options) {
			continue
		}
		person := byKey[key]
		v := pollVoter{storedVote: vote, Mine: person.Mine, Number: person.Number, Name: names[person.Number]}
		if v.Mine {
			v.Name = "Anda"
		}
		view.Voters = append(view.Voters, v)
	}
	slices.SortFunc(view.Voters, func(a, b pollVoter) int {
		if a.At > b.At {
			return -1
		}
		if a.At < b.At {
			return 1
		}
		return strings.Compare(a.Number, b.Number)
	})
	return view, true
}

func validPollOptions(p services.InboxPoll, choices []int) bool {
	if len(choices) > len(p.Options) || (!p.Multiple && len(choices) > 1) {
		return false
	}
	var seen [12]bool
	for _, index := range choices {
		if index < 0 || index >= len(p.Options) || index >= len(seen) || seen[index] {
			return false
		}
		seen[index] = true
	}
	return true
}

func enrichInboxPolls(ctx context.Context, db *gorm.DB, id uint, sender string, rows []models.ChatHistory) {
	var peers []services.PollIdentity
	var names map[string]string
	loaded := false
	for i, row := range rows {
		if row.AgentID != id || row.Sender != sender || row.Revoked || row.MediaType != "poll" || row.PollVotes == "" {
			continue
		}
		if !loaded {
			var participants []string
			if services.IsGroupJID(sender) {
				db.Model(&models.ChatHistory{}).Distinct("participant_jid").Where("agent_id=? AND sender=? AND participant_jid <> ''", id, sender).Limit(512).Pluck("participant_jid", &participants)
			}
			device := services.WA(id)
			peers = device.PollIdentities(ctx, activeOrStoredAccount(id), sender, participants)
			names, _ = device.CachedContactNames(ctx)
			loaded = true
		}
		if view, ok := pollView(row, peers, names); ok {
			if raw, err := json.Marshal(view); err == nil {
				rows[i].PollJSON = string(raw)
			}
		}
	}
}

type inboxPollDevice interface {
	SendInboxPollVote(context.Context, models.ChatHistory, []string) (services.PollVote, error)
}

func SendInboxPollVote(c *gin.Context) {
	if id, ok := resolveAgent(c); ok {
		voteInboxPoll(c, id, services.WA(id))
	}
}

// A vote uses the shared WhatsApp identity. Respect existing CS ownership
// without claiming the chat, pausing AI, or changing response timers.
func pollVoteAllowed(id uint, sender string, uid uint) bool {
	if services.IsGroupJID(sender) {
		return true
	}
	var work models.ConversationWork
	var handoff models.Handoff
	if err := database.DB.Select("assigned_user_id").Where("agent_id=? AND sender=? AND status='open'", id, sender).Limit(1).Find(&work).Error; err != nil {
		return false
	}
	if err := database.DB.Select("assigned_user_id").Where("agent_id=? AND sender=?", id, sender).Limit(1).Find(&handoff).Error; err != nil {
		return false
	}
	for _, owner := range []uint{work.AssignedUserID, handoff.AssignedUserID} {
		if owner == 0 || owner == uid {
			continue
		}
		var agent models.Agent
		if database.DB.First(&agent, id).Error != nil || effectiveConversationOwner(database.DB, agent, models.ConversationWork{AssignedUserID: owner}) != 0 {
			return false
		}
	}
	return true
}

func voteInboxPoll(c *gin.Context, id uint, device inboxPollDevice) {
	var req struct {
		Sender   string `json:"sender"`
		Options  []int  `json:"options"`
		Previous []int  `json:"previous"`
	}
	msgID := strings.TrimSpace(c.Param("cid"))
	if c.ShouldBindJSON(&req) != nil || req.Options == nil || req.Previous == nil || msgID == "" {
		c.JSON(400, gin.H{"error": "Pilihan tidak lengkap."})
		return
	}
	sender := services.NormalizeInboxSender(req.Sender)
	if valid, _ := services.ValidatePhoneForWA(sender); !valid && !services.IsGroupJID(sender) || services.IsWhatsAppServiceSender(sender) {
		c.JSON(400, gin.H{"error": "Chat tidak valid."})
		return
	}
	unlock := lockCanonicalWAMessage(id, msgID)
	defer unlock()
	row, ok := inboxActionMessage(c, id, sender, msgID)
	if !ok {
		return
	}
	ctx := c.Request.Context()
	peers := services.WA(id).PollIdentities(ctx, activeOrStoredAccount(id), sender, nil)
	poll, ok := pollView(row, peers, nil)
	if !ok || !inboxMessageSent(row) || row.DeliveryStatus == "uncertain" {
		c.JSON(409, gin.H{"error": "Polling tidak tersedia."})
		return
	}
	if !validPollOptions(poll.InboxPoll, req.Options) || !validPollOptions(poll.InboxPoll, req.Previous) {
		c.JSON(400, gin.H{"error": "Pilihan tidak valid."})
		return
	}
	var current []int
	for _, v := range poll.Voters {
		if v.Mine {
			current = v.Options
			break
		}
	}
	slices.Sort(current)
	slices.Sort(req.Previous)
	slices.Sort(req.Options)
	if !slices.Equal(current, req.Previous) {
		c.JSON(409, gin.H{"error": "Suara Anda sudah berubah. Periksa pilihan terbaru."})
		return
	}
	if !slices.Equal(current, req.Options) {
		if !pollVoteAllowed(id, sender, currentUserID(c)) {
			c.JSON(409, gin.H{"error": "Periksa penanggung jawab chat sebelum memilih."})
			return
		}
		names := make([]string, len(req.Options))
		for i, index := range req.Options {
			names[i] = poll.Options[index]
		}
		vote, err := device.SendInboxPollVote(ctx, row, names)
		if errors.Is(err, services.ErrInboxBlocked) || errors.Is(err, services.ErrWAOffline) || errors.Is(err, services.ErrInboxPollUnavailable) {
			c.JSON(409, gin.H{"error": err.Error()})
			return
		}
		if err != nil {
			c.JSON(502, gin.H{"error": "Suara belum terkonfirmasi. Periksa polling di WhatsApp."})
			return
		}
		if err := OnWAPollVote(id, vote); err != nil || database.DB.Where("agent_id=? AND sender=? AND revoked=false", id, sender).First(&row, row.ID).Error != nil {
			c.JSON(200, gin.H{"ok": true, "warning": "Suara terkirim. Hasil terbaru belum tersinkron."})
			return
		}
	}
	rows := []models.ChatHistory{row}
	enrichInboxPolls(ctx, database.DB, id, sender, rows)
	c.JSON(200, gin.H{"ok": true, "poll_json": rows[0].PollJSON})
}
