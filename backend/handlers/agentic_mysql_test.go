package handlers

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	sqlmysql "github.com/go-sql-driver/mysql"
	"github.com/joho/godotenv"
	"gorm.io/driver/mysql"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

type legacyKnowledgeForMigration struct {
	ID       uint `gorm:"primaryKey"`
	AgentID  uint
	Question string `gorm:"type:text"`
	Answer   string `gorm:"type:text"`
	Active   bool   `gorm:"not null;default:true"`
}

func (legacyKnowledgeForMigration) TableName() string { return "knowledges" }

// Opt-in: creates a uniquely named throwaway database on LOCAL MySQL only.
// The configured application database is never migrated or written.
func TestMySQLAgenticMigrationAndConcurrentPublication(t *testing.T) {
	if os.Getenv("CHATLOOP_RUN_MYSQL_TEST") != "1" {
		t.Skip("opt-in local MySQL test")
	}
	// Read only connection settings. Loading the whole application environment
	// leaks pilot restrictions and live credentials into unrelated unit tests.
	fileEnv, _ := godotenv.Read("../../.env")
	env := func(k, d string) string {
		if v := os.Getenv(k); v != "" {
			return v
		}
		if v := fileEnv[k]; v != "" {
			return v
		}
		return d
	}
	host := env("DB_HOST", "localhost")
	if host != "localhost" && host != "127.0.0.1" && host != "::1" {
		t.Skip("Only local MySQL is allowed")
	}
	cfg := sqlmysql.NewConfig()
	cfg.Net = "tcp"
	cfg.Addr = host + ":" + env("DB_PORT", "3306")
	cfg.User = env("DB_USER", "root")
	cfg.Passwd = env("DB_PASS", "")
	cfg.ParseTime = true
	root, err := gorm.Open(mysql.Open(cfg.FormatDSN()), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal("Local MySQL unavailable")
	}
	rootSQL, _ := root.DB()
	defer rootSQL.Close()
	name := "chatloop_agentic_test_" + strconv.FormatInt(time.Now().UnixNano(), 10)
	if !strings.HasPrefix(name, "chatloop_agentic_test_") {
		t.Fatal("invalid test database")
	}
	if err := root.Exec("CREATE DATABASE `" + name + "` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci").Error; err != nil {
		t.Fatal("Cannot create isolated test database")
	}
	defer root.Exec("DROP DATABASE `" + name + "`")
	cfg.DBName = name
	db, err := gorm.Open(mysql.Open(cfg.FormatDSN()), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal("Cannot open isolated test database")
	}
	sqlDB, _ := db.DB()
	defer sqlDB.Close()
	if err := db.AutoMigrate(&legacyKnowledgeForMigration{}); err != nil {
		t.Fatal(err)
	}
	old := legacyKnowledgeForMigration{AgentID: 1, Question: "Harga paket?", Answer: "Rp75000", Active: true}
	db.Create(&old)
	migrations := []any{&models.Agent{}, &models.Knowledge{}, &models.Handoff{}, &models.ConversationMemory{}, &models.HistorySyncJob{}}
	for i := 0; i < 2; i++ {
		if err := db.AutoMigrate(migrations...); err != nil {
			t.Fatal(err)
		}
	}
	var preserved models.Knowledge
	db.First(&preserved, old.ID)
	if !preserved.Active || preserved.ReviewStatus != "published" || preserved.Scope != "general" || preserved.Answer != "Rp75000" {
		t.Fatal("Legacy knowledge was not preserved")
	}
	original := database.DB
	database.DB = db
	defer func() { database.DB = original }()
	db.Create(&models.Agent{ID: 1, TenantID: 1, Name: "fixture"})
	drafts := []models.Knowledge{{AgentID: 1, Question: old.Question, Answer: "Rp99000", ReviewStatus: "draft", Scope: "general"}, {AgentID: 1, Question: old.Question, Answer: "Rp109000", ReviewStatus: "draft", Scope: "general"}}
	for i := range drafts {
		db.Create(&drafts[i])
	}
	statuses := make(chan int, 2)
	for _, draft := range drafts {
		go func(id uint) {
			w := workflowRequest(t, ReviewKnowledge, map[string]any{"action": "publish", "scope": "general", "replace_ids": []uint{old.ID}}, gin.Params{{Key: "id", Value: "1"}, {Key: "kid", Value: fmt.Sprint(id)}})
			statuses <- w.Code
		}(draft.ID)
	}
	a, b := <-statuses, <-statuses
	if !(a == 200 && b == 409 || a == 409 && b == 200) {
		t.Fatalf("Concurrent results: %d %d", a, b)
	}
	var count int64
	db.Model(&models.Knowledge{}).Where("agent_id = ? AND active = ? AND review_status = ?", 1, true, "published").Count(&count)
	if count != 1 {
		t.Fatalf("Conflicting active versions: %d", count)
	}
	t.Log("Additive migration, repeat migration, legacy preservation, and serialized publication passed on isolated MySQL")
}
