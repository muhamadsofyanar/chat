package database

import (
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	_ "modernc.org/sqlite"
	"testing"
	"time"
	"wa-assistant/backend/models"
)

func TestServiceIdentityRepairPreservesMessagesAndMergesOnlyLegacyAlias(t *testing.T) {
	db, err := gorm.Open(sqlite.New(sqlite.Config{DriverName: "sqlite", DSN: "file:service-identity?mode=memory&cache=shared&_time_format=sqlite"}), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	conn, _ := db.DB()
	defer conn.Close()
	oldDB := DB
	DB = db
	defer func() { DB = oldDB }()
	if err := db.AutoMigrate(&models.ChatHistory{}, &models.InboxReadState{}, &models.ChatLabel{}); err != nil {
		t.Fatal(err)
	}
	at := time.Now().Truncate(time.Second)
	past := at.Add(-time.Hour)
	for _, row := range []any{
		&models.ChatHistory{AgentID: 1, Sender: "62", Message: "Announcement", WAMsgID: "original", CreatedAt: past},
		&models.ChatHistory{AgentID: 1, Sender: "628111111111", Message: "Customer", WAMsgID: "customer", CreatedAt: at},
		&models.InboxReadState{AgentID: 1, Sender: "62", LastMsgAt: &past, WhatsAppSynced: true, WhatsAppStateAt: &past, WhatsAppUnreadCount: 9},
		&models.InboxReadState{AgentID: 1, Sender: "0", LastMsgAt: &at, LastReadAt: &at, WhatsAppSynced: true, WhatsAppStateAt: &at, WhatsAppUnreadCount: 1},
		&models.InboxReadState{AgentID: 2, Sender: "62", LastMsgAt: &past},
		&models.ChatLabel{AgentID: 1, Sender: "62", LabelID: "1"},
		&models.ChatLabel{AgentID: 1, Sender: "0", LabelID: "1"},
	} {
		if err := db.Create(row).Error; err != nil {
			t.Fatal(err)
		}
	}
	for i := 0; i < 2; i++ {
		if err := repairLegacyWhatsAppServiceIdentity(); err != nil {
			t.Fatal(err)
		}
	}
	var messages []models.ChatHistory
	db.Order("id").Find(&messages)
	if len(messages) != 2 || messages[0].Sender != "0" || messages[0].Message != "Announcement" || messages[0].WAMsgID != "original" || !messages[0].CreatedAt.Equal(past) || messages[1].Sender != "628111111111" {
		t.Fatal("message changed/lost", messages)
	}
	var states []models.InboxReadState
	db.Order("agent_id").Find(&states)
	if len(states) != 2 || states[0].Sender != "0" || states[0].WhatsAppUnreadCount != 1 || !states[0].LastMsgAt.Equal(at) || states[1].Sender != "0" {
		t.Fatal("state not merged safely", states)
	}
	var labels []models.ChatLabel
	db.Find(&labels)
	if len(labels) != 1 || labels[0].Sender != "0" {
		t.Fatal("label not preserved", labels)
	}
}
