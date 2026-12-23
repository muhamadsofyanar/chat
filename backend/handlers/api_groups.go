// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/services"
)

func writeAPIGroupError(c *gin.Context, err error) {
	status := 502
	switch {
	case errors.Is(err, services.ErrWAOffline):
		status = 409
	case errors.Is(err, services.ErrGroupAdmin), errors.Is(err, services.ErrGroupPermission):
		status = 403
	case errors.Is(err, services.ErrGroupInput), errors.Is(err, services.ErrInvite):
		status = 400
	case errors.Is(err, services.ErrGroupContact):
		status = 409
	}
	c.JSON(status, gin.H{"error": err.Error()})
}

// APICreateGroup — POST /api/v1/groups
func APICreateGroup(c *gin.Context) {
	agent := apiAgent(c)
	var req struct {
		Name         string   `json:"name"`
		Participants []string `json:"participants"`
	}
	if c.ShouldBindJSON(&req) != nil || strings.TrimSpace(req.Name) == "" || len(req.Participants) == 0 {
		c.JSON(400, gin.H{"error": "Field 'name' dan 'participants' wajib diisi."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 18*time.Second)
	defer cancel()
	res, err := services.WA(agent.ID).ManageGroup(ctx, services.GroupAction{
		Action:       "create",
		Value:        strings.TrimSpace(req.Name),
		Participants: req.Participants,
		AllowUnsaved: true,
	})
	if err != nil {
		writeAPIGroupError(c, err)
		return
	}
	invalidateGroupModCache(agent.ID, res.Group)
	c.JSON(200, gin.H{"data": res})
}

// APIGetGroup — GET /api/v1/groups/:jid
func APIGetGroup(c *gin.Context) {
	agent := apiAgent(c)
	jid := strings.TrimSpace(c.Param("jid"))
	if !services.IsGroupJID(jid) {
		c.JSON(400, gin.H{"error": "JID grup tidak valid."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 15*time.Second)
	defer cancel()
	overview, err := services.WA(agent.ID).InboxGroupEditor(ctx, jid, "")
	if err != nil {
		writeAPIGroupError(c, err)
		return
	}
	c.JSON(200, gin.H{"data": overview})
}

// APIUpdateGroup — PUT /api/v1/groups/:jid
func APIUpdateGroup(c *gin.Context) {
	agent := apiAgent(c)
	jid := strings.TrimSpace(c.Param("jid"))
	if !services.IsGroupJID(jid) {
		c.JSON(400, gin.H{"error": "JID grup tidak valid."})
		return
	}
	var req struct {
		Name     *string `json:"name"`
		Topic    *string `json:"topic"`
		Locked   *bool   `json:"locked"`
		Announce *bool   `json:"announce"`
		Approval *bool   `json:"approval"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Body JSON tidak valid."})
		return
	}
	var actions []services.GroupAction
	if req.Name != nil {
		actions = append(actions, services.GroupAction{Group: jid, Action: "name", Value: strings.TrimSpace(*req.Name)})
	}
	if req.Topic != nil {
		actions = append(actions, services.GroupAction{Group: jid, Action: "topic", Value: *req.Topic})
	}
	if req.Locked != nil {
		actions = append(actions, services.GroupAction{Group: jid, Action: "locked", Enabled: req.Locked})
	}
	if req.Announce != nil {
		actions = append(actions, services.GroupAction{Group: jid, Action: "announce", Enabled: req.Announce})
	}
	if req.Approval != nil {
		actions = append(actions, services.GroupAction{Group: jid, Action: "approval", Enabled: req.Approval})
	}
	if len(actions) == 0 {
		c.JSON(400, gin.H{"error": "Isi minimal satu field: name, topic, locked, announce, atau approval."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 20*time.Second)
	defer cancel()
	for _, action := range actions {
		if _, err := services.WA(agent.ID).ManageGroup(ctx, action); err != nil {
			writeAPIGroupError(c, err)
			return
		}
	}
	invalidateGroupModCache(agent.ID, jid)
	c.JSON(200, gin.H{"ok": true, "group": jid})
}

// APIGroupInviteLink — GET /api/v1/groups/:jid/invite-link
func APIGroupInviteLink(c *gin.Context) {
	agent := apiAgent(c)
	jid := strings.TrimSpace(c.Param("jid"))
	if !services.IsGroupJID(jid) {
		c.JSON(400, gin.H{"error": "JID grup tidak valid."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 15*time.Second)
	defer cancel()
	res, err := services.WA(agent.ID).ManageGroup(ctx, services.GroupAction{Group: jid, Action: "invite"})
	if err != nil {
		writeAPIGroupError(c, err)
		return
	}
	c.JSON(200, gin.H{"data": res})
}

// APIResetGroupInviteLink — POST /api/v1/groups/:jid/invite-link/reset
func APIResetGroupInviteLink(c *gin.Context) {
	agent := apiAgent(c)
	jid := strings.TrimSpace(c.Param("jid"))
	if !services.IsGroupJID(jid) {
		c.JSON(400, gin.H{"error": "JID grup tidak valid."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 15*time.Second)
	defer cancel()
	res, err := services.WA(agent.ID).ManageGroup(ctx, services.GroupAction{Group: jid, Action: "reset_invite"})
	if err != nil {
		writeAPIGroupError(c, err)
		return
	}
	c.JSON(200, gin.H{"data": res})
}

// APIJoinGroup — POST /api/v1/group-invites/join
func APIJoinGroup(c *gin.Context) {
	agent := apiAgent(c)
	var req struct {
		Code    string `json:"code"`
		Preview bool   `json:"preview"`
	}
	if c.ShouldBindJSON(&req) != nil || services.ExtractGroupInviteCode(req.Code) == "" {
		c.JSON(400, gin.H{"error": "Kode atau tautan undangan grup tidak valid."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 18*time.Second)
	defer cancel()
	res, err := services.WA(agent.ID).JoinGroupInviteCode(ctx, req.Code, req.Preview)
	if err != nil {
		writeAPIGroupError(c, err)
		return
	}
	if !req.Preview && res.Group != "" {
		invalidateGroupModCache(agent.ID, res.Group)
	}
	c.JSON(200, gin.H{"data": res})
}

// APILeaveGroup — POST /api/v1/groups/:jid/leave
func APILeaveGroup(c *gin.Context) {
	agent := apiAgent(c)
	jid := strings.TrimSpace(c.Param("jid"))
	if !services.IsGroupJID(jid) {
		c.JSON(400, gin.H{"error": "JID grup tidak valid."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 15*time.Second)
	defer cancel()
	confirm := true
	res, err := services.WA(agent.ID).ManageGroup(ctx, services.GroupAction{Group: jid, Action: "leave", Value: jid, Enabled: &confirm})
	if err != nil {
		writeAPIGroupError(c, err)
		return
	}
	invalidateGroupModCache(agent.ID, jid)
	c.JSON(200, gin.H{"ok": true, "group": res.Group})
}

// APIGroupParticipants — POST /api/v1/groups/:jid/participants
func APIGroupParticipants(c *gin.Context) {
	agent := apiAgent(c)
	jid := strings.TrimSpace(c.Param("jid"))
	if !services.IsGroupJID(jid) {
		c.JSON(400, gin.H{"error": "JID grup tidak valid."})
		return
	}
	var req struct {
		Action       string   `json:"action"`
		Participants []string `json:"participants"`
	}
	if c.ShouldBindJSON(&req) != nil || len(req.Participants) == 0 {
		c.JSON(400, gin.H{"error": "Field 'action' dan 'participants' wajib diisi."})
		return
	}
	action := strings.ToLower(strings.TrimSpace(req.Action))
	switch action {
	case "add", "remove", "promote", "demote", "approve", "reject":
	default:
		c.JSON(400, gin.H{"error": "action harus add, remove, promote, demote, approve, atau reject."})
		return
	}
	if !services.WA(agent.ID).IsConnected() {
		c.JSON(409, gin.H{"error": "Nomor WhatsApp sedang tidak tersambung."})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 20*time.Second)
	defer cancel()
	if action == "add" {
		res, err := services.WA(agent.ID).ManageGroup(ctx, services.GroupAction{
			Group:        jid,
			Action:       "add",
			Participants: req.Participants,
			AllowUnsaved: true,
		})
		if err != nil {
			writeAPIGroupError(c, err)
			return
		}
		invalidateGroupModCache(agent.ID, jid)
		c.JSON(200, gin.H{"ok": true, "group": jid, "action": action, "failed": res.Failed})
		return
	}
	for _, member := range req.Participants {
		if _, err := services.WA(agent.ID).ManageGroup(ctx, services.GroupAction{
			Group:  jid,
			Action: action,
			Value:  strings.TrimSpace(member),
		}); err != nil {
			writeAPIGroupError(c, err)
			return
		}
	}
	invalidateGroupModCache(agent.ID, jid)
	c.JSON(200, gin.H{"ok": true, "group": jid, "action": action, "count": len(req.Participants)})
}
