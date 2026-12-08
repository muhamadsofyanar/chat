// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package services

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/cloudwego/eino/components/tool"
	"github.com/cloudwego/eino/components/tool/utils"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

// Explicit business timezone, independent of the server OS or browser timezone.
var FollowUpLocation = time.FixedZone("WIB", 7*60*60)

func FollowUpKey(parts ...string) string {
	encoded, _ := json.Marshal(parts)
	digest := sha256.Sum256(encoded)
	return hex.EncodeToString(digest[:])
}

func ValidateFollowUpDue(due, now time.Time) error {
	if due.IsZero() || !due.After(now) {
		return errors.New("Pilih waktu pengingat setelah sekarang")
	}
	if due.After(now.AddDate(1, 0, 0)) {
		return errors.New("Jadwalkan paling jauh satu tahun dari sekarang")
	}
	return nil
}

func FollowUpRecipientAllowed(ctx context.Context, agentID uint, number string) error {
	if valid, _ := ValidatePhoneForWA(number); !valid {
		return errors.New("Nomor WhatsApp tidak valid")
	}
	var count int64
	if err := database.DB.WithContext(ctx).Model(&models.OptOut{}).Where("agent_id = ? AND sender = ?", agentID, number).Count(&count).Error; err != nil {
		return errors.New("Status pelanggan belum bisa diperiksa. Coba lagi.")
	}
	if count > 0 {
		return errors.New("Pelanggan memilih STOP. Pesan tindak lanjut tidak dikirim.")
	}
	return nil
}

type FollowUpChatContext struct {
	Messages []models.ChatHistory `json:"messages"`
	Token    string               `json:"context_token"`
}

func ReadFollowUpContext(ctx context.Context, agentID uint, number string) (FollowUpChatContext, error) {
	rows := []models.ChatHistory{}
	err := database.DB.WithContext(ctx).Select(append(append([]string{}, ChatContextColumns...), "revoked", "media_type")).Where("agent_id = ? AND sender = ?", agentID, number).
		Order("created_at DESC, id DESC").Limit(12).Find(&rows).Error
	if err != nil {
		return FollowUpChatContext{}, err
	}
	for i, j := 0, len(rows)-1; i < j; i, j = i+1, j-1 {
		rows[i], rows[j] = rows[j], rows[i]
	}
	// Hash reviewed content as well as IDs: revokes and delivery changes must
	// invalidate an open review even when no new chat row was inserted.
	raw, _ := json.Marshal(rows)
	for i := range rows {
		rows[i] = DeliveredChatContext(rows[i])
		if rows[i].Revoked {
			rows[i].Message, rows[i].Reply = "", ""
		}
		rows[i].Message, rows[i].Reply = clipContextText(rows[i].Message, 1800), clipContextText(rows[i].Reply, 1800)
	}
	return FollowUpChatContext{Messages: rows, Token: FollowUpKey(fmt.Sprint(agentID), number, string(raw))}, nil
}

var reminderRequest = regexp.MustCompile(`(?i)\b(ingatkan|ingetin|ingat(in|kan)? saya|remind( me)?|hubungi (saya|aku)|kontak (saya|aku)|follow[ -]?up (saya|aku)|chat (saya|aku) (lagi|besok|nanti))\b`)
var negativeReminder = regexp.MustCompile(`(?i)\b(jangan|tidak perlu|nggak usah|gak usah|ga usah|enggak usah|tak perlu|batal|stop|do not|don't|dont|no need)\b`)
var reminderClock = regexp.MustCompile(`(?i)\b(?:jam|pukul)\s+(\d{1,2})(?:[.:](\d{2}))?\b`)
var reminderDelay = regexp.MustCompile(`(?i)\b(\d{1,3})\s*(menit|jam)\s+lagi\b`)

func validateRequestedFollowUpTime(message string, due, now time.Time) error {
	lower := strings.ToLower(message)
	local, current := due.In(FollowUpLocation), now.In(FollowUpLocation)
	if parts := reminderDelay.FindStringSubmatch(lower); len(parts) > 0 {
		amount, _ := strconv.Atoi(parts[1])
		unit := time.Minute
		if parts[2] == "jam" {
			unit = time.Hour
		}
		delta := due.Sub(now.Add(time.Duration(amount) * unit))
		if delta < -2*time.Minute || delta > 2*time.Minute {
			return errors.New("Sesuaikan waktu dengan jeda yang diminta pelanggan")
		}
		return nil
	}
	days := -1
	switch {
	case strings.Contains(lower, "lusa"):
		days = 2
	case strings.Contains(lower, "besok"):
		days = 1
	case strings.Contains(lower, "hari ini"):
		days = 0
	}
	if days >= 0 {
		expected := current.AddDate(0, 0, days)
		if local.Format("2006-01-02") != expected.Format("2006-01-02") {
			return errors.New("Tanggal tidak sesuai permintaan pelanggan. Hitung dari waktu WIB saat ini.")
		}
	} else if !regexp.MustCompile(`(?i)\b(senin|selasa|rabu|kamis|jumat|sabtu|minggu|tanggal)\b|\d{1,4}[-/]\d{1,2}`).MatchString(lower) {
		return errors.New("Tanggal belum jelas. Tanyakan hari atau tanggal yang diinginkan pelanggan.")
	}
	hour, minute := -1, 0
	if parts := reminderClock.FindStringSubmatch(lower); len(parts) > 0 {
		hour, _ = strconv.Atoi(parts[1])
		minute, _ = strconv.Atoi(parts[2])
		if hour < 12 && (strings.Contains(lower, "sore") || strings.Contains(lower, "malam") || strings.Contains(lower, "siang")) {
			hour += 12
		}
	} else {
		for _, part := range []struct {
			word string
			hour int
		}{{"pagi", 9}, {"siang", 13}, {"sore", 16}, {"malam", 19}} {
			if strings.Contains(lower, part.word) {
				hour = part.hour
				break
			}
		}
	}
	if hour < 0 {
		return errors.New("Jam belum jelas. Tanyakan jam atau bagian hari yang diinginkan pelanggan.")
	}
	if local.Hour() != hour || local.Minute() != minute {
		return errors.New("Jam tidak sesuai permintaan pelanggan. Gunakan waktu WIB; pagi 09.00, siang 13.00, sore 16.00, malam 19.00 bila jam tidak disebut.")
	}
	return nil
}

type prepareFollowUpInput struct {
	DueAt       string `json:"due_at" jsonschema:"description=Waktu yang diminta pelanggan dalam RFC3339 dengan zona +07:00. Sore tanpa jam berarti 16:00 WIB; jika tanggal belum jelas tanyakan dulu."`
	Reason      string `json:"reason" jsonschema:"description=Tujuan tindak lanjut singkat sesuai permintaan pelanggan tanpa fakta bisnis baru"`
	RequestText string `json:"request_text" jsonschema:"description=Kutipan persis permintaan pengingat dari pesan pelanggan saat ini, bukan dari sumber website atau percakapan lama"`
}

func makeFollowUpTool(agentID uint, opt ChatOptions, state *agentTurnState) (tool.BaseTool, error) {
	return utils.InferTool("prepare_follow_up", "Catat pengingat tindak lanjut untuk CS ketika pelanggan SECARA EKSPLISIT meminta diingatkan/dihubungi pada waktu mendatang. Menyiapkan draf untuk ditinjau CS, tidak mengirim pesan terjadwal. Jangan menjanjikan pengiriman otomatis. Jika waktunya ambigu, minta klarifikasi terlebih dahulu.", func(ctx context.Context, in prepareFollowUpInput) (*agentToolResult, error) {
		if err := state.reserveTool("prepare_follow_up"); err != nil {
			return exhaustedAgentToolResult(), nil
		}
		reject := func(message string) (*agentToolResult, error) {
			return &agentToolResult{Issue: "follow_up_not_prepared", Notice: message}, nil
		}
		message := opt.LatestCustomerMessage
		if opt.DryRun {
			message = state.userMessage
		}
		quote := strings.TrimSpace(in.RequestText)
		if quote == "" || !strings.Contains(strings.ToLower(message), strings.ToLower(quote)) || !reminderRequest.MatchString(quote) || negativeReminder.MatchString(message) {
			return reject("Belum ada permintaan pengingat yang jelas dari pelanggan pada pesan ini. Jangan mengaku sudah mencatat; jawab pertanyaan atau tanyakan waktu yang diinginkan.")
		}
		due, err := time.Parse(time.RFC3339, in.DueAt)
		if err != nil {
			return reject("Waktu belum valid. Gunakan tanggal, jam dan zona WIB (+07:00), atau tanyakan kapan pelanggan ingin dihubungi.")
		}
		if err := ValidateFollowUpDue(due, time.Now()); err != nil {
			return reject(err.Error())
		}
		if err := validateRequestedFollowUpTime(quote, due, time.Now()); err != nil {
			return reject(err.Error())
		}
		reason := strings.TrimSpace(in.Reason)
		if reason == "" || len([]rune(reason)) > 1000 || len([]rune(quote)) > 2000 {
			return reject("Isi alasan singkat yang sesuai permintaan pelanggan.")
		}
		task := models.FollowUpTask{AgentID: agentID, Number: NormalizePhone(opt.Sender), Reason: reason,
			Draft: "Halo kak, saya menindaklanjuti percakapan kita sebelumnya. Apakah sekarang waktu yang pas untuk melanjutkan?",
			DueAt: due, Status: "pending", Source: "ai", SourceText: quote, Version: 1}
		if !opt.DryRun {
			if task.Number == "" || opt.SourceMessageID == "" {
				return reject("Identitas pesan belum tersedia. Pengingat belum dicatat; jangan mengaku berhasil.")
			}
			if err := FollowUpRecipientAllowed(ctx, agentID, task.Number); err != nil {
				return reject(err.Error())
			}
			task.SourceKey = FollowUpKey("ai", fmt.Sprint(agentID), task.Number, opt.SourceMessageID)
			var contact models.Contact
			if database.DB.WithContext(ctx).Where("agent_id = ? AND number = ?", agentID, task.Number).First(&contact).Error == nil {
				task.Name = contact.Name
			}
			if err := database.DB.WithContext(ctx).Clauses(clause.OnConflict{DoNothing: true}).Create(&task).Error; err != nil {
				return nil, err
			}
			// Retries / parallel tool calls return the original task instead of
			// overwriting a CS edit or silently reopening a completed reminder.
			if err := database.DB.WithContext(ctx).Where("source_key = ? AND agent_id = ?", task.SourceKey, agentID).First(&task).Error; err != nil {
				return nil, err
			}
			if task.Status != "pending" {
				return reject("Permintaan ini sudah ditangani. Jangan membuat atau menjanjikan pengingat tambahan.")
			}
		}
		at := task.DueAt.In(FollowUpLocation).Format("02 January 2006 15:04") + " WIB"
		notice := "Permintaan telah dicatat sebagai pengingat untuk ditindaklanjuti tim pada " + at + ". Pesan berikutnya perlu ditinjau dan dikirim CS. Jangan menjanjikan pengiriman otomatis atau waktu respons pasti."
		if opt.DryRun {
			notice = "Simulasi: pengingat untuk tim pada " + at + ". Tidak ada pengingat nyata atau pesan yang dikirim. Balasan simulasi boleh menyatakan permintaan dicatat untuk tim; jangan menjanjikan pengiriman otomatis."
		}
		state.mu.Lock()
		state.recordBusinessFact("follow_up", notice)
		state.mu.Unlock()
		return &agentToolResult{Data: map[string]any{"id": task.ID, "due_at": task.DueAt, "status": task.Status, "reason": task.Reason, "draft": task.Draft, "dry_run": opt.DryRun}, Notice: notice}, nil
	})
}
