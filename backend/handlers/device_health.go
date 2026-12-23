// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"runtime/metrics"
	"sync"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/gateway"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
)

var serverStartedAt = time.Now()

// Store media totals for five minutes to avoid rescanning the entire Inbox for
// every dashboard poll. Never follow symlinks into another account's files.
type mediaSample struct {
	mu   sync.Mutex
	at   time.Time
	size int64
}

var mediaSamples sync.Map

func inboxMediaBytes(id uint) *int64 {
	entry, _ := mediaSamples.LoadOrStore(id, &mediaSample{})
	sample := entry.(*mediaSample)
	sample.mu.Lock()
	defer sample.mu.Unlock()
	if time.Since(sample.at) > 5*time.Minute {
		var total int64
		root := fmt.Sprintf("data/media/agent-%d", id)
		err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				if path == root && errors.Is(err, os.ErrNotExist) {
					return nil
				}
				return err
			}
			if d.IsDir() || !d.Type().IsRegular() {
				return nil
			}
			info, err := d.Info()
			if err != nil {
				return err
			}
			total += info.Size()
			return nil
		})
		if err != nil {
			return nil
		}
		sample.size, sample.at = total, time.Now()
	}
	size := sample.size
	return &size
}

// GetDeviceHealth is restricted to the administrator of the selected number.
// It never returns raw errors, pairing data, customer details or credentials.
func GetDeviceHealth(c *gin.Context) {
	if !isTenantAdmin(c) {
		c.JSON(403, gin.H{"error": "Akses khusus admin."})
		return
	}
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	db := database.DB.WithContext(c.Request.Context())
	type counter struct {
		Status string
		Total  int64
	}
	var owner models.Agent
	if err := db.Select("ID", "Number", "DeviceJID", "InboxOwnerNumber").First(&owner, id).Error; err != nil {
		c.JSON(503, gin.H{"error": "Identitas WhatsApp belum dapat dibaca."})
		return
	}
	counts := map[string]int64{"pending": 0, "sending": 0, "uncertain": 0}
	for _, table := range []any{&models.GatewayDelivery{}, &models.BroadcastRecipient{}} {
		var rows []counter
		q := gateway.ForAccount(db, agentAccount(owner)).Model(table).Select("status, COUNT(*) AS total").
			Where("agent_id = ? AND status IN ?", id, []string{"pending", "sending", "uncertain"}).Group("status")
		if _, ok := table.(*models.BroadcastRecipient); ok {
			q = q.Where("status <> 'pending' OR broadcast_id NOT IN (?)", db.Model(&models.Broadcast{}).Select("id").Where("pause_reason = ?", "account_changed"))
		}
		if err := q.Scan(&rows).Error; err != nil {
			c.JSON(503, gin.H{"error": "Status antrean belum dapat dibaca."})
			return
		}
		for _, r := range rows {
			counts[r.Status] += r.Total
		}
	}
	var jobs int64
	if err := db.Model(&models.InboxJob{}).Where("agent_id = ? AND account = ? AND status = ?", id, agentAccount(owner), "scheduled").Count(&jobs).Error; err == nil {
		counts["scheduled"] = jobs
	}
	w := services.WA(id)
	data := gin.H{"agent_id": id, "status": w.GetStatus(), "health": w.DeviceHealth(), "queue": counts,
		"blast_protection": senderBlastProtection(db, id, agentAccount(owner), time.Now()),
		"media_bytes":      inboxMediaBytes(id), "checked_at": time.Now()}
	if c.GetBool("is_super_admin") {
		samples := []metrics.Sample{{Name: "/memory/classes/heap/objects:bytes"}, {Name: "/memory/classes/total:bytes"}, {Name: "/memory/classes/heap/released:bytes"}}
		metrics.Read(samples)
		process := gin.H{"uptime_seconds": int64(time.Since(serverStartedAt).Seconds())}
		if samples[0].Value.Kind() == metrics.KindUint64 {
			process["heap_bytes"] = samples[0].Value.Uint64()
		}
		// Go's working memory estimate excludes pages returned to the OS.
		// These figures cover the application, not individual WhatsApp sessions.
		if samples[1].Value.Kind() == metrics.KindUint64 && samples[2].Value.Kind() == metrics.KindUint64 {
			total, released := samples[1].Value.Uint64(), samples[2].Value.Uint64()
			if total >= released {
				process["go_memory_bytes"] = total - released
			}
		}
		root := "data"
		if _, err := os.Stat(root); errors.Is(err, os.ErrNotExist) {
			root = "."
		}
		if total, avail, err := diskCapacity(root); err == nil && total > 0 && avail <= total {
			process["disk_total_bytes"] = total
			process["disk_available_bytes"] = avail
		}
		data["process"] = process
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, data)
}
