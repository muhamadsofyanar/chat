package database

import (
	"testing"
	"wa-assistant/backend/models"

	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	_ "modernc.org/sqlite"
)

func TestAutomaticAgenticUpgradePreservesReplyConsentAndPersona(t *testing.T) {
	db, err := gorm.Open(sqlite.New(sqlite.Config{DriverName: "sqlite", DSN: "file:agentic-defaults?mode=memory&cache=shared&_time_format=sqlite"}), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	conn, _ := db.DB()
	defer conn.Close()
	if err := db.AutoMigrate(&models.Agent{}); err != nil {
		t.Fatal(err)
	}
	agents := []models.Agent{{ID: 1, Name: "Rina", AIEnabled: false, SystemPrompt: "CS Rina"}, {ID: 2, Name: "Budi", AIEnabled: true, SystemPrompt: "CS Budi"}}
	for _, agent := range agents {
		if err := db.Create(&agent).Error; err != nil {
			t.Fatal(err)
		}
	}
	if err := db.Model(&models.Agent{}).Where("id IN ?", []uint{1, 2}).UpdateColumn("agentic_enabled", false).Error; err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if err := enableAutomaticAgentic(db); err != nil {
			t.Fatal(err)
		}
	}
	var got []models.Agent
	if err := db.Order("id").Find(&got).Error; err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 {
		t.Fatal("agents changed")
	}
	for i, agent := range got {
		if !agent.AgenticEnabled || agent.AIEnabled != agents[i].AIEnabled || agent.Name != agents[i].Name || agent.SystemPrompt != agents[i].SystemPrompt {
			t.Fatalf("upgrade changed reply consent or persona: id=%d", agent.ID)
		}
	}
}
