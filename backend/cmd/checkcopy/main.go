// Offline rehearsal only. Does not start HTTP, WhatsApp clients or workers.
package main

import (
	"context"
	"fmt"
	"go.mau.fi/whatsmeow/store/sqlstore"
	waLog "go.mau.fi/whatsmeow/util/log"
	"log"
	"os"
	"path/filepath"
	"wa-assistant/backend/database"
)

func main() {
	if os.Getenv("DB_HOST") != "127.0.0.1" || os.Getenv("DB_NAME") != "gw_rehearsal" || os.Getenv("GOODWORKS_UPGRADE") != "1" {
		log.Fatal("isolated copy required")
	}
	database.Init()
	files, err := filepath.Glob("data/*.db")
	if err != nil || len(files) == 0 {
		log.Fatal("missing session copy")
	}
	for _, path := range files {
		if path != "data/wa-assistant.db" {
			var id uint
			if _, e := fmt.Sscanf(path, "data/wa-session-agent-%d.db", &id); e != nil {
				continue
			}
		}
		ctx := context.Background()
		store, e := sqlstore.New(ctx, "sqlite", "file:"+path+"?_foreign_keys=on&_journal_mode=WAL&_busy_timeout=5000", waLog.Noop)
		if e != nil {
			log.Fatal(e)
		}
		devices, e := store.GetAllDevices(ctx)
		if e != nil || len(devices) != 1 || devices[0].ID == nil {
			log.Fatal("perangkat di salinan gagal dibaca")
		}
		if e = store.Close(); e != nil {
			log.Fatal(e)
		}
	}
	log.Print("REHEARSAL_OK")
}
