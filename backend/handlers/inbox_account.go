// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/services"
)

func InboxAccount(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Header("Cache-Control", "private, no-store")
	ctx, cancel := context.WithTimeout(c.Request.Context(), 16*time.Second)
	defer cancel()
	device := services.WA(id)
	if c.Request.Method == http.MethodGet {
		data, err := device.AccountOverview(ctx)
		if err != nil {
			c.JSON(409, gin.H{"error": "Hubungkan WhatsApp untuk melihat profil."})
			return
		}
		// A new WhatsApp account can have a profile before it has any chats.
		c.JSON(200, gin.H{"data": struct {
			services.AccountOverview
			PhotoToken string `json:"photo_token"`
		}{data, issueMediaToken(currentTenantID(c), id)}})
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1500000)
	var req struct {
		Action string
		Name   string
		Photo  []byte
		Number string
	}
	if c.ShouldBindJSON(&req) != nil || req.Number == "" || device.Account() != req.Number {
		c.JSON(409, gin.H{"error": "Periksa nomor WhatsApp aktif."})
		return
	}
	if e := device.UpdateAccount(ctx, req.Action, req.Name, req.Photo); e != nil {
		if errors.Is(e, services.ErrGroupInput) {
			c.JSON(400, gin.H{"error": "Periksa nama atau foto."})
			return
		}
		c.JSON(502, gin.H{"error": "WhatsApp belum mengonfirmasi perubahan profil."})
		return
	}
	if req.Action == "photo" {
		profilePictureCache.Delete(fmt.Sprintf("%d:%s", id, req.Number))
	}
	c.JSON(200, gin.H{"ok": true})
}

func InboxChannels(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Header("Cache-Control", "private, no-store")
	ctx, cancel := context.WithTimeout(c.Request.Context(), 18*time.Second)
	defer cancel()
	action, key, link := "list", c.Query("id"), ""
	if c.Request.Method == http.MethodPost {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 3072)
		var req struct {
			Action string
			ID     string
			Link   string
		}
		if c.ShouldBindJSON(&req) != nil || (req.Action != "preview" && req.Action != "follow" && req.Action != "unfollow") {
			c.JSON(400, gin.H{"error": "Periksa tindakan saluran."})
			return
		}
		action, key, link = req.Action, req.ID, req.Link
	} else if c.Query("q") != "" {
		action, link = "search", c.Query("q")
	} else if key != "" {
		action = "posts"
	}
	data, err := services.WA(id).Channels(ctx, action, key, link)
	if err != nil {
		c.JSON(409, gin.H{"error": "Saluran belum tersedia. Periksa tautan dan koneksi WhatsApp."})
		return
	}
	c.JSON(200, gin.H{"data": data})
}

func InboxChannelMedia(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Header("Cache-Control", "private, no-store")
	post, err := strconv.Atoi(c.Query("post"))
	if err != nil || post <= 0 {
		c.JSON(400, gin.H{"error": "Pilih pembaruan saluran."})
		return
	}
	file, err := os.CreateTemp("", "chatloop-channel-*")
	if err != nil {
		c.JSON(500, gin.H{"error": "Penyimpanan sementara tidak tersedia."})
		return
	}
	defer os.Remove(file.Name())
	defer file.Close()
	ctx, cancel := context.WithTimeout(c.Request.Context(), 60*time.Second)
	defer cancel()
	name, err := services.WA(id).DownloadChannelPost(ctx, c.Query("id"), post, file)
	if err != nil {
		c.JSON(409, gin.H{"error": "Media saluran tidak tersedia. Muat ulang saluran."})
		return
	}
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Content-Disposition", "attachment; filename="+name)
	c.Header("Content-Type", "application/octet-stream")
	_, _ = io.Copy(c.Writer, file)
}
