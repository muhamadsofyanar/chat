package handlers

import (
	"errors"
	"fmt"
	"testing"
	"time"

	"go.mau.fi/whatsmeow/types"
	"wa-assistant/backend/models"
)

func TestChunkedReplyPersistsReceiptIDsAndRetriesOnlyUnsentSuffix(t *testing.T) {
	for _, failure := range []string{"", "transport", "takeover"} {
		t.Run("failure_"+failure, func(t *testing.T) {
			db := workflowTestDB(t)
			old := sendAutomaticReplyPart
			t.Cleanup(func() { sendAutomaticReplyPart = old })
			calls, allowed := 0, true
			sendAutomaticReplyPart = func(_ uint, _ types.JID, text string, _ time.Duration, before func() error) (string, error) {
				calls++
				var stored int64
				db.Model(&models.ChatHistory{}).Count(&stored)
				if stored != int64(calls-1) {
					t.Fatal("a sent bubble was not persisted before the next send")
				}
				if calls == 2 && failure == "transport" {
					return "", errors.New("transport unavailable")
				}
				if calls == 2 && failure == "takeover" {
					allowed = false
				}
				if err := before(); err != nil {
					return "", err
				}
				return fmt.Sprintf("receipt-%d", calls), nil
			}
			err := sendChunked(1, types.NewJID("6281234567001", types.DefaultUserServer), "Pertama\n\nKedua\n\nKetiga", 0, func() bool { return allowed }, func(part, id string, sendErr error) {
				persistAutomaticReplyPart(1, "6281234567001", part, id, 7, sendErr)
			})
			if (err != nil) != (failure != "") {
				t.Fatal("unexpected send result", err)
			}
			var rows []models.ChatHistory
			db.Order("id").Find(&rows)
			wantRows := map[string]int{"": 3, "transport": 2, "takeover": 1}[failure]
			if len(rows) != wantRows {
				t.Fatalf("got %d rows, want %d", len(rows), wantRows)
			}
			if rows[0].WAMsgID != "receipt-1" || rows[0].Reply != "Pertama" || rows[0].DeliveryStatus != "sent" {
				t.Fatal("sent prefix lost its receipt identity", rows[0])
			}
			for _, row := range rows {
				if row.FromHuman || row.HandoffID != 7 || row.ReplyKind != models.ChatReplyKindHandoff {
					t.Fatal("automatic origin or handoff identity lost")
				}
			}
			if failure == "transport" {
				if rows[1].Reply != "Kedua\n\nKetiga" || rows[1].WAMsgID != "" || rows[1].DeliveryStatus != "pending_retry" || rows[1].NextRetryAt == nil {
					t.Fatal("retry did not preserve exactly the unsent suffix", rows[1])
				}
			}
		})
	}
}

func TestAutomaticImageHistoryPreservesMediaAndReceiptOnFailure(t *testing.T) {
	for _, failure := range []bool{false, true} {
		t.Run(fmt.Sprintf("failed_%t", failure), func(t *testing.T) {
			db := workflowTestDB(t)
			row := models.ChatHistory{AgentID: 1, Sender: "6281234567001", Reply: "Ini pratinjaunya.", MediaType: "image", MediaPath: "data/media/fixture.png", Mimetype: "image/png", FileName: "fixture.png", MediaFetchStatus: "available", AIImageJSON: `{"selection":{"source":"knowledge","source_id":7}}`}
			var sendErr error
			if failure {
				sendErr = errors.New("connection closed")
			} else {
				row.WAMsgID = "image-receipt"
			}
			persistAutomaticReplyPayload(row, 0, sendErr)
			var stored models.ChatHistory
			if err := db.First(&stored).Error; err != nil {
				t.Fatal(err)
			}
			if stored.MediaType != "image" || stored.MediaPath != row.MediaPath || stored.AIImageJSON != row.AIImageJSON || stored.WAMsgID != row.WAMsgID || stored.FromHuman {
				t.Fatal("outgoing image metadata lost")
			}
			if failure && (stored.DeliveryStatus != "pending_retry" || stored.NextRetryAt == nil) {
				t.Fatal("failed image cannot retry")
			}
			if !failure && stored.DeliveryStatus != "sent" {
				t.Fatal("sent image not marked sent")
			}
		})
	}
}
