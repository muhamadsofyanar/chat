// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
)

func InboxGroupAdmin(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Header("Cache-Control", "private, no-store")
	ctx, cancel := context.WithTimeout(c.Request.Context(), 18*time.Second)
	defer cancel()
	var data any
	var err error
	if c.Request.Method == http.MethodGet {
		data, err = services.WA(id).InboxGroupEditor(ctx, c.Query("group"), c.Query("shortcut"))
	} else {
		var action services.GroupAction
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1500000)
		if c.ShouldBindJSON(&action) != nil {
			c.JSON(400, gin.H{"error": "Data grup tidak valid."})
			return
		}
		var result services.GroupResult
		result, err = services.WA(id).ManageGroup(ctx, action)
		if err == nil {
			invalidateGroupModCache(id, result.Group)
			if action.Action == "photo" {
				profilePictureCache.Delete(fmt.Sprintf("%d:%s", id, result.Group))
			}
		}
		data = result
	}
	if err != nil {
		status := 502
		if errors.Is(err, services.ErrGroupAdmin) || errors.Is(err, services.ErrGroupPermission) {
			status = 403
		}
		if errors.Is(err, services.ErrGroupContact) {
			status = http.StatusConflict
		}
		if errors.Is(err, services.ErrGroupInput) {
			status = 400
		}
		c.JSON(status, gin.H{"error": err.Error()})
		return
	}
	c.JSON(200, gin.H{"data": data})
}

func GroupDetails(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Header("Cache-Control", "private, no-store")
	ctx, cancel := context.WithTimeout(c.Request.Context(), 18*time.Second)
	defer cancel()
	info, err := services.WA(id).GroupRoster(ctx, c.Query("jid"))
	if err != nil {
		c.JSON(502, gin.H{"error": "Daftar anggota belum tersedia. Periksa koneksi dan keanggotaan grup."})
		return
	}
	admin := false
	for _, person := range info.Members {
		if person.Self {
			admin = person.Admin
		}
	}
	permission := "allowed"
	if info.Announce && !admin {
		permission = "admin_only"
	}
	c.JSON(200, gin.H{"data": info.Members, "name": info.Name, "admin": admin, "permission": permission})
}

func InboxGroupIntro(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Header("Cache-Control", "private, no-store")
	ctx, cancel := context.WithTimeout(c.Request.Context(), 15*time.Second)
	defer cancel()
	group := c.Query("group")
	if !services.IsGroupJID(group) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Grup tidak valid."})
		return
	}
	var state models.InboxReadState
	if err := database.DB.WithContext(ctx).Select("group_added_by", "group_left", "membership_at").Where("agent_id = ? AND sender = ?", id, group).Limit(1).Find(&state).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Info grup belum tersedia."})
		return
	}
	intro, err := services.WA(id).InboxGroupIntro(ctx, group, state.GroupAddedBy)
	if state.GroupLeft {
		if err != nil {
			c.JSON(200, gin.H{"data": gin.H{"group": group, "left": true, "send_blocked": "Anda sudah keluar dari grup."}})
			return
		}
		// A leave received during GetGroupInfo must win over the stale response.
		result := database.DB.WithContext(ctx).Model(&models.InboxReadState{}).Where("agent_id=? AND sender=? AND group_left=? AND membership_at=?", id, group, true, state.MembershipAt).Updates(map[string]any{"group_left": false, "membership_at": time.Now().UnixMilli()})
		if result.Error != nil || result.RowsAffected == 0 {
			c.JSON(http.StatusConflict, gin.H{"error": "Status grup berubah. Muat ulang info grup."})
			return
		}
	}
	if err != nil {
		c.JSON(http.StatusConflict, gin.H{"error": "Info grup belum tersedia dari WhatsApp."})
		return
	}
	c.JSON(http.StatusOK, gin.H{"data": intro})
}

func InboxMentionMembers(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Header("Cache-Control", "private, no-store")
	ctx, cancel := context.WithTimeout(c.Request.Context(), 15*time.Second)
	defer cancel()
	members, err := services.WA(id).InboxMentionMembers(ctx, c.Query("group"))
	if err != nil {
		c.JSON(409, gin.H{"error": err.Error()})
		return
	}
	c.JSON(200, gin.H{"data": members})
}

func InboxGroupInvite(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Header("Cache-Control", "private, no-store")
	var body struct {
		Action string `json:"action"`
		Code   string `json:"code"`
		Group  string `json:"group"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2048)
	if c.ShouldBindJSON(&body) != nil || !(body.Action == "preview" && body.Group == "" || body.Action == "join" && body.Group != "") {
		c.JSON(400, gin.H{"error": "Periksa undangan grup."})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 18*time.Second)
	defer cancel()
	result, err := services.WA(id).InboxInvitation(ctx, body.Code, body.Group)
	if err != nil {
		c.JSON(409, gin.H{"error": err.Error()})
		return
	}
	if body.Action == "join" {
		invalidateGroupModCache(id, result.Group)
	}
	c.JSON(200, gin.H{"data": result})
}
