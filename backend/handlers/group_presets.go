package handlers

import (
	"github.com/gin-gonic/gin"
	"gorm.io/gorm/clause"
	"net/http"
	"strings"
	"unicode/utf8"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

func GroupPresets(c *gin.Context) {
	id, ok := resolveAgent(c)
	if ok {
		groupPresets(c, id)
	}
}
func APIGroupPresets(c *gin.Context) { groupPresets(c, apiAgent(c).ID) }
func groupPresets(c *gin.Context, id uint) {
	if id == 0 {
		c.JSON(404, gin.H{"error": "Agent tidak ditemukan"})
		return
	}
	switch c.Request.Method {
	case http.MethodGet:
		rows := []models.GroupPreset{}
		if database.DB.Where("agent_id = ?", id).Order("name").Find(&rows).Error != nil {
			c.JSON(500, gin.H{"error": "Preset gagal dimuat"})
			return
		}
		c.JSON(200, gin.H{"data": rows})
	case http.MethodPut:
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 32768)
		var req struct {
			Name   string   `json:"name"`
			Groups []string `json:"groups"`
		}
		if c.ShouldBindJSON(&req) != nil {
			c.JSON(400, gin.H{"error": "Format preset tidak valid"})
			return
		}
		req.Name = strings.TrimSpace(req.Name)
		if req.Name == "" || utf8.RuneCountInString(req.Name) > 100 || len(req.Groups) == 0 || len(req.Groups) > 200 {
			c.JSON(400, gin.H{"error": "Nama atau jumlah grup tidak valid"})
			return
		}
		seen := map[string]bool{}
		groups := []string{}
		for _, jid := range req.Groups {
			if !services.IsGroupJID(jid) || len(jid) > 100 {
				c.JSON(400, gin.H{"error": "JID grup tidak valid"})
				return
			}
			if !seen[jid] {
				seen[jid] = true
				groups = append(groups, jid)
			}
		}
		row := models.GroupPreset{AgentID: id, Name: req.Name, Groups: groups}
		if database.DB.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "agent_id"}, {Name: "name"}}, DoUpdates: clause.AssignmentColumns([]string{"groups", "updated_at"})}).Create(&row).Error != nil {
			c.JSON(500, gin.H{"error": "Preset gagal disimpan"})
			return
		}
		c.JSON(200, gin.H{"ok": true})
	case http.MethodDelete:
		result := database.DB.Where("agent_id = ? AND name = ?", id, c.Query("name")).Delete(&models.GroupPreset{})
		if result.Error != nil {
			c.JSON(500, gin.H{"error": "Preset gagal dihapus"})
			return
		}
		c.JSON(200, gin.H{"ok": true})
	}
}
