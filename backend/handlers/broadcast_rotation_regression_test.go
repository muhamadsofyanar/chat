package handlers

import (
	"errors"
	"reflect"
	"strconv"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"wa-assistant/backend/models"
)

func TestRotationRejectsUnassignedAdditionalNumber(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.Create(&models.Agent{ID: 2, TenantID: 1, Name: "Other team"}).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&models.UserAgentAssignment{TenantID: 1, UserID: 7, AgentID: 1}).Error; err != nil {
		t.Fatal(err)
	}
	w := workflowRequest(t, func(c *gin.Context) {
		c.Set("role", "staff")
		TestBroadcastRotation(c)
	}, gin.H{"agent_ids": []uint{1, 2}}, gin.Params{{Key: "id", Value: "1"}})
	if w.Code != 403 {
		t.Fatalf("unassigned number should be rejected before accessing its WA session: status=%d body=%s", w.Code, w.Body.String())
	}
}

func TestRotationAccessMatchesTenantAndStaffAssignments(t *testing.T) {
	db := workflowTestDB(t)
	for _, row := range []models.Agent{{ID: 2, TenantID: 1}, {ID: 3, TenantID: 2}} {
		if err := db.Create(&row).Error; err != nil {
			t.Fatal(err)
		}
	}
	if err := db.Create(&models.UserAgentAssignment{TenantID: 1, UserID: 7, AgentID: 2}).Error; err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		role string
		id   uint
		want int
	}{{"admin", 2, 200}, {"staff", 2, 200}, {"staff", 1, 403}, {"admin", 3, 403}, {"staff", 3, 403}, {"admin", 999, 403}} {
		w := workflowRequest(t, func(c *gin.Context) {
			c.Set("role", tc.role)
			if validateRotationAgent(c, tc.id) {
				c.Status(200)
			}
		}, nil, nil)
		if w.Code != tc.want {
			t.Fatalf("role=%s agent=%d status=%d want=%d", tc.role, tc.id, w.Code, tc.want)
		}
	}
}

func TestRotationRestartDoesNotAuthorizeRestrictedNumber(t *testing.T) {
	b := models.Broadcast{Status: models.BroadcastResuming, QuarantineJSON: `{"1":{"reason":"hard","code":463}}`}
	c := loadCampaignFromBroadcast(b)
	if c.resumeMode {
		t.Fatal("automatic recovery after restart must not authorize retrying a restricted number")
	}
	if !c.isHardQuarantined(1) {
		t.Fatal("restart must preserve the restriction")
	}
}

func TestRotationManualResumeWorksThroughAdditionalSender(t *testing.T) {
	for _, status := range []string{models.BroadcastInterrupted, models.BroadcastWARestricted} {
		t.Run(status, func(t *testing.T) {
			db := workflowTestDB(t)
			if err := db.AutoMigrate(&models.Broadcast{}, &models.BroadcastRecipient{}, &models.ScheduledMessage{}); err != nil {
				t.Fatal(err)
			}
			b := models.Broadcast{ID: 77, AgentID: 1, TenantID: 1, AgentIDs: `[1,2]`, Status: status}
			if err := db.Create(&b).Error; err != nil {
				t.Fatal(err)
			}
			if err := db.Create(&models.BroadcastRecipient{BroadcastID: 77, AgentID: 1, Number: "628111", Status: "pending"}).Error; err != nil {
				t.Fatal(err)
			}
			starts := 0
			handler := func(c *gin.Context) {
				resumeBroadcastUsing(c, func(pool []uint) bool {
					if !reflect.DeepEqual(pool, []uint{1, 2}) {
						t.Fatalf("resume must inspect additional senders even when the primary is offline: %v", pool)
					}
					return true // Only sender 2 is online; no WhatsApp session is accessed.
				}, func(job models.Broadcast) {
					starts++ // Replace the actual worker to prohibit any message sending.
					if job.ID != 77 {
						t.Fatalf("wrong campaign started: %d", job.ID)
					}
				})
			}
			params := gin.Params{{Key: "id", Value: "1"}, {Key: "bid", Value: "77"}}
			w := workflowRequest(t, handler, nil, params)
			if w.Code != 200 || starts != 1 {
				t.Fatalf("manual resume failed: %d %s starts=%d", w.Code, w.Body.String(), starts)
			}
			if err := db.First(&b, b.ID).Error; err != nil {
				t.Fatal(err)
			}
			if b.Status != models.BroadcastResuming || b.PauseReason != broadcastManualResumeReason {
				t.Fatalf("manual authorization not persisted: status=%s reason=%s", b.Status, b.PauseReason)
			}
			w = workflowRequest(t, handler, nil, params)
			if w.Code != 409 || starts != 1 {
				t.Fatal("a duplicate resume must not start another worker")
			}
		})
	}
}

func TestRotationSimulationMatchesStoredWorkerAssignments(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.BroadcastRecipient{}); err != nil {
		t.Fatal(err)
	}
	pool := []uint{1, 2, 3, 4}
	initial, after, moved := rotationSimulationCounts(pool, 60)
	for i := 0; i < 60; i++ {
		number := "628000" + strconv.Itoa(100000+i)
		row := models.BroadcastRecipient{BroadcastID: 77, Number: number, Status: "pending", AgentID: stickyAgent(number, pool)}
		if err := db.Create(&row).Error; err != nil {
			t.Fatal(err)
		}
	}
	// Terminal statuses and other campaigns must survive failover unchanged.
	for _, row := range []models.BroadcastRecipient{
		{ID: 100, BroadcastID: 77, AgentID: 1, Number: "6281230001", Status: "sent"},
		{ID: 101, BroadcastID: 77, AgentID: 1, Number: "6281230002", Status: "failed"},
		{ID: 102, BroadcastID: 77, AgentID: 1, Number: "6281230003", Status: "skipped"},
		{ID: 103, BroadcastID: 78, AgentID: 1, Number: "6281230004", Status: "pending"},
	} {
		if err := db.Create(&row).Error; err != nil {
			t.Fatal(err)
		}
	}
	if err := reassignPendingToHealthy(77, pool[1:]); err != nil {
		t.Fatal(err)
	}
	var rows []models.BroadcastRecipient
	if err := db.Order("id asc").Find(&rows).Error; err != nil {
		t.Fatal(err)
	}
	actual := map[uint]int{1: 0}
	for _, r := range rows {
		if r.ID >= 100 {
			if r.AgentID != 1 {
				t.Fatalf("unrelated or completed recipient moved: %+v", r)
			}
			continue
		}
		original := stickyAgent(r.Number, pool)
		if original != 1 && r.AgentID != original {
			t.Fatalf("healthy assignment moved: %+v", r)
		}
		actual[r.AgentID]++
	}
	if !reflect.DeepEqual(actual, after) || moved != initial[1] || actual[1] != 0 {
		t.Fatalf("preview disagrees with worker: initial=%v preview=%v stored=%v moved=%d", initial, after, actual, moved)
	}
	if err := reassignPendingToHealthy(77, pool[1:]); err != nil {
		t.Fatal(err)
	}
	var again []models.BroadcastRecipient
	db.Order("id asc").Find(&again)
	if !reflect.DeepEqual(rows, again) {
		t.Fatal("repeating failover changed existing assignments")
	}
}

func TestRotationBalancesOnlyPendingRecipients(t *testing.T) {
	recipients := []models.BroadcastRecipient{
		{ID: 1, AgentID: 2, Status: "pending"},
		{ID: 2, AgentID: 2, Status: "pending"},
		{ID: 3, AgentID: 1, Number: "628111", Status: "pending"},
		{ID: 4, AgentID: 1, Number: "628112", Status: "pending"},
		{ID: 5, AgentID: 1, Number: "628113", Status: "sent"},
	}
	moves := planBroadcastReassignment(recipients, []uint{2, 3})
	if len(moves) != 2 || moves[0].AgentID != 3 || moves[1].AgentID != 3 {
		t.Fatalf("should fill the lighter queue without touching a sent message: %+v", moves)
	}
	if len(planBroadcastReassignment(recipients, nil)) != 0 {
		t.Fatal("must not assign without an available sender")
	}
}

func TestRotationAssignmentStorageFailureKeepsQueue(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.BroadcastRecipient{}); err != nil {
		t.Fatal(err)
	}
	for _, number := range []string{"628111", "628112"} {
		if err := db.Create(&models.BroadcastRecipient{BroadcastID: 77, AgentID: 1, Number: number, Status: "pending"}).Error; err != nil {
			t.Fatal(err)
		}
	}
	attempts := 0
	if err := db.Callback().Update().Before("gorm:update").Register("rotation-fail-write", func(tx *gorm.DB) {
		attempts++
		if attempts == 2 {
			tx.AddError(errors.New("injected storage failure"))
		}
	}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Callback().Update().Remove("rotation-fail-write") })
	if err := reassignPendingToHealthy(77, []uint{2}); err == nil {
		t.Fatal("the worker must receive the storage error before any send")
	}
	var rows []models.BroadcastRecipient
	if err := db.Find(&rows).Error; err != nil {
		t.Fatal(err)
	}
	for _, row := range rows {
		if row.AgentID != 1 || row.Status != "pending" {
			t.Fatalf("a partially saved reassignment must roll back: %+v", row)
		}
	}
}

func TestRotationHonorsOptOutAcrossAllSelectedSenders(t *testing.T) {
	db := workflowTestDB(t)
	if err := db.AutoMigrate(&models.OptOut{}); err != nil {
		t.Fatal(err)
	}
	for _, row := range []models.OptOut{
		{AgentID: 1, Sender: "628111"}, {AgentID: 2, Sender: "628222"}, {AgentID: 9, Sender: "628999"},
	} {
		if err := db.Create(&row).Error; err != nil {
			t.Fatal(err)
		}
	}
	got := optedOutSet(parseAgentPool(models.Broadcast{AgentID: 1, AgentIDs: `[1,2]`})...)
	if len(got) != 2 || !got["628111"] || !got["628222"] || got["628999"] {
		t.Fatalf("rotation must respect STOP across its senders and remain scoped: %v", got)
	}
}

func TestRotationRecoveryUsesConnectionCooldownAndExplicitResume(t *testing.T) {
	now := time.Now()
	online := func(uint) bool { return true }
	for _, reason := range []string{quarantineSoft, quarantineDisconnect} {
		t.Run(reason, func(t *testing.T) {
			c := newBroadcastCampaign(0)
			c.quarantined[1] = quarantineEntry{Reason: reason, At: now, Until: now.Add(time.Minute)}
			if got := c.selectHealthyAgentsAt([]uint{1}, now, online); len(got) != 0 {
				t.Fatal("cooldown should exclude the sender")
			}
			if got := c.selectHealthyAgentsAt([]uint{1}, now.Add(2*time.Minute), func(uint) bool { return false }); len(got) != 0 {
				t.Fatal("an expired cooldown does not prove the sender is connected")
			}
			if got := c.selectHealthyAgentsAt([]uint{1}, now.Add(2*time.Minute), online); !reflect.DeepEqual(got, []uint{1}) {
				t.Fatalf("connected sender should recover after cooldown: %v", got)
			}
		})
	}
	for _, manual := range []bool{false, true} {
		b := models.Broadcast{Status: models.BroadcastResuming, QuarantineJSON: `{"1":{"reason":"hard","code":463}}`}
		if manual {
			b.PauseReason = broadcastManualResumeReason
		}
		c := loadCampaignFromBroadcast(b)
		got := c.selectHealthyAgentsAt([]uint{1}, now, online)
		if (len(got) == 1) != manual {
			t.Fatalf("restricted sender retry requires explicit resume: manual=%v got=%v", manual, got)
		}
		c.quarantine(1, quarantineHard, 463)
		if len(c.selectHealthyAgentsAt([]uint{1}, now, online)) != 0 {
			t.Fatal("a fresh restriction must stop even after a manual retry")
		}
	}
}
