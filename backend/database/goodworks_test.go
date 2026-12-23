package database

import (
	"database/sql"
	"gorm.io/driver/mysql"
	"gorm.io/gorm"
	"os"
	"testing"
)

func TestSessionGuard(t *testing.T) {
	p := t.TempDir() + "/session.db"
	const id = "628111111111:5@s.whatsapp.net"
	check := func(want bool, jid, number string) {
		t.Helper()
		if e := checkSession(p, jid, number, ""); (e == nil) != want {
			t.Fatalf("expected success=%v, got %v", want, e)
		}
	}
	check(false, id, "")
	if _, err := os.Stat(p); !os.IsNotExist(err) {
		t.Fatal("created missing file")
	}
	db, e := sql.Open("sqlite", p)
	if e != nil {
		t.Fatal(e)
	}
	defer db.Close()
	run := func(q string, args ...any) {
		if _, err := db.Exec(q, args...); err != nil {
			t.Fatal(err)
		}
	}
	run("CREATE TABLE whatsmeow_device(jid TEXT)")
	check(false, id, "")
	run("INSERT INTO whatsmeow_device VALUES (?)", id)
	check(true, id, "+628111111111")
	check(false, id, "628222222222")
	check(false, "628111111111:4@s.whatsapp.net", "")
	check(false, "", "")
	run("INSERT INTO whatsmeow_device VALUES (?)", id)
	check(false, id, "")
}

func TestLegacyColumns(t *testing.T) {
	p := t.TempDir() + "/legacy.db"
	t.Setenv("DB_PATH", p)
	raw, err := sql.Open("sqlite", p)
	if err != nil {
		t.Fatal(err)
	}
	defer raw.Close()
	for _, q := range []string{
		"CREATE TABLE agents (id INTEGER PRIMARY KEY,device_j_id TEXT, number TEXT,inbox_owner_number TEXT)",
		"INSERT INTO agents VALUES(1,'628111111111:5@s.whatsapp.net','628111111111','628111111111')",
		"CREATE TABLE chat_histories(id INTEGER PRIMARY KEY)",
		"CREATE TABLE whatsmeow_device(jid TEXT)",
		"INSERT INTO whatsmeow_device SELECT device_j_id FROM agents",
	} {
		if _, err = raw.Exec(q); err != nil {
			t.Fatal(err)
		}
	}
	old := DB
	defer func() { DB = old }()
	DB, err = gorm.Open(mysql.New(mysql.Config{Conn: raw, SkipInitializeWithVersion: true}), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = checkExistingData(); err == nil {
		t.Fatal("empty history accepted")
	}
	if _, err = raw.Exec("INSERT INTO chat_histories VALUES(1),(2)"); err != nil {
		t.Fatal(err)
	}
	if n, e := checkExistingData(); n != 2 || e != nil {
		t.Fatalf("history=%d error=%v", n, e)
	}
}
