package database

import (
	"database/sql"
	"fmt"
	_ "modernc.org/sqlite"
	"os"
	"wa-assistant/backend/config"
	"wa-assistant/backend/models"
	"wa-assistant/backend/phone"
)

// Check the pre-existing GoodWorks installation before GORM or sqlstore upgrades it.
func checkExistingData() (int64, error) {
	var count int64
	if err := DB.Table("chat_histories").Count(&count).Error; err != nil {
		return 0, err
	}
	if count == 0 {
		return 0, fmt.Errorf("chat_histories kosong, cek mysql-data")
	}
	var agents []models.Agent
	if err := DB.Select("ID", "DeviceJID", "Number", "InboxOwnerNumber").Find(&agents).Error; err != nil {
		return 0, err
	}
	if len(agents) == 0 {
		return 0, fmt.Errorf("tidak ada nomor lama")
	}
	checked := 0
	for _, a := range agents {
		path := config.Env("DB_PATH", "./wa-assistant.db")
		if a.ID != 1 {
			path = fmt.Sprintf("data/wa-session-agent-%d.db", a.ID)
		}
		if a.DeviceJID == "" && a.Number == "" && a.InboxOwnerNumber == "" {
			if _, err := os.Stat(path); os.IsNotExist(err) {
				continue
			}
		}
		if err := checkSession(path, a.DeviceJID, a.Number, a.InboxOwnerNumber); err != nil {
			return 0, fmt.Errorf("sesi agent %d: %w", a.ID, err)
		}
		checked++
	}
	if checked == 0 {
		return 0, fmt.Errorf("sesi lama tidak ditemukan")
	}
	return count, nil
}

func checkSession(path, jid, number, owner string) error {
	info, err := os.Stat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() == 0 {
		return fmt.Errorf("file sesi kosong atau hilang, cek app-data")
	}
	db, err := sql.Open("sqlite", "file:"+path+"?mode=ro")
	if err != nil {
		return err
	}
	defer db.Close()
	var result string
	if err = db.QueryRow("PRAGMA quick_check(1)").Scan(&result); err != nil || result != "ok" {
		return fmt.Errorf("pemeriksaan SQLite gagal")
	}
	var n int
	var found string
	if err = db.QueryRow("SELECT count(*), COALESCE(MIN(jid),'') FROM whatsmeow_device").Scan(&n, &found); err != nil {
		return err
	}
	if n != 1 || phone.Normalize(found) == "" {
		return fmt.Errorf("perangkat lama tidak dapat dipastikan, periksa cadangan sesi")
	}
	if jid != "" && jid != found {
		return fmt.Errorf("identitas perangkat berbeda")
	}
	if jid == "" && number == "" && owner == "" {
		return fmt.Errorf("pemilik sesi tidak diketahui")
	}
	for _, v := range []string{number, owner} {
		if v != "" && phone.Normalize(v) != phone.Normalize(found) {
			return fmt.Errorf("pemilik sesi berbeda")
		}
	}
	return nil
}
