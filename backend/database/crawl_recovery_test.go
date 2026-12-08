package database

import (
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	_ "modernc.org/sqlite"
	"testing"
	"wa-assistant/backend/models"
)

func TestCrawlRecoveryRestoresQueuedPagesWithoutClaimingSuccess(t *testing.T) {
	db, err := gorm.Open(sqlite.New(sqlite.Config{DriverName: "sqlite", DSN: "file:crawl-recovery-test?mode=memory&cache=shared&_time_format=sqlite"}), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatal(err)
	}
	sqlDB, _ := db.DB()
	sqlDB.SetMaxOpenConns(1)
	defer sqlDB.Close()
	if err := db.AutoMigrate(&models.CrawlJob{}, &models.CrawlPage{}); err != nil {
		t.Fatal(err)
	}
	previous := DB
	DB = db
	defer func() { DB = previous }()
	job := models.CrawlJob{AgentID: 1, Status: "training"}
	db.Create(&job)
	pages := []models.CrawlPage{{AgentID: 1, JobID: job.ID, Status: "trained"}, {AgentID: 1, JobID: job.ID, Status: "training"}, {AgentID: 1, JobID: job.ID, Status: "queued"}}
	db.Create(&pages)
	recoverStuckCrawlJobs()
	db.First(&job, job.ID)
	db.Order("id").Find(&pages)
	if job.Status != "failed" || job.Error == "" {
		t.Fatalf("restart dianggap selesai normal: %+v", job)
	}
	if pages[0].Status != "trained" || pages[1].Status != "crawled" || pages[2].Status != "crawled" {
		t.Fatalf("halaman tidak bisa dilanjutkan: %+v", pages)
	}
}
