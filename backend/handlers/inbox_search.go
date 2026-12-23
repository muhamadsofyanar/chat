// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const inboxSearchPageSize = 30

type inboxSearchRequest struct {
	Query    string     `json:"query"`
	Kind     string     `json:"kind"`
	Sender   string     `json:"sender"`
	Archived bool       `json:"archived"`
	BeforeAt string     `json:"before_at"`
	BeforeID string     `json:"before_id"`
	DayStart *time.Time `json:"day_start,omitempty"`
	DayEnd   *time.Time `json:"day_end,omitempty"`
	Gallery  bool       `json:"gallery,omitempty"`
	First    bool       `json:"first,omitempty"`
}

// Gallery results carry only display fields and the authenticated local ID.
// Never serialize a ChatHistory, a filesystem path, or an encrypted envelope.
type galleryFile struct {
	Name         string `json:"file_name"`
	Mimetype     string `json:"mimetype"`
	Size         uint64 `json:"media_size,omitempty"`
	Available    bool   `json:"media_available"`
	Downloadable bool   `json:"media_downloadable"`
	Recoverable  bool   `json:"media_recoverable,omitempty"`
}

type inboxSearchHit struct {
	WAID     string       `json:"wa_msg_id,omitempty"`
	File     *galleryFile `json:"file,omitempty"`
	ID       uint         `json:"id"`
	Sender   string       `json:"sender"`
	Date     time.Time    `json:"date"`
	Snippet  string       `json:"snippet"`
	Outgoing bool         `json:"outgoing"`
	Media    string       `json:"media,omitempty"`
}

var searchAttachments = map[string]string{
	"document": "Dokumen", "image": "Foto", "sticker": "Stiker", "video": "Video", "audio": "Audio",
	"location": "Lokasi", "contact": "Kontak", "poll": "Polling", "call": "Panggilan",
}

// Never return the full row, quoted content, OCR, AI analysis or media keys.
// A legacy row may contain an incoming message and a separate outgoing reply.
func searchHit(m models.ChatHistory, kind, query string) inboxSearchHit {
	out := strings.TrimSpace(m.Message) == "" && (m.FromHuman || strings.TrimSpace(m.Reply) != "")
	text := m.Message
	if out {
		text = m.Reply
	}
	if label := searchAttachments[m.MediaType]; label != "" {
		if m.MediaType == "document" && m.FileName != "" {
			caption := strings.TrimSpace(strings.TrimPrefix(text, m.ParticipantName+": "))
			if caption == "📄 "+m.FileName || caption == "📎 "+m.FileName || caption == m.FileName || caption == label {
				text = ""
			}
		}
		text = strings.TrimSpace(label + " " + m.FileName + " " + text)
	}
	term := strings.ToLower(query)
	lower := strings.ToLower(text)
	if !out && m.Reply != "" && kind != "media" && kind != "document" &&
		(!strings.Contains(lower, term) || (kind == "link" && !strings.Contains(lower, "http://") && !strings.Contains(lower, "https://"))) {
		text, out = m.Reply, true
		lower = strings.ToLower(text)
	}
	// In the gallery a long caption must not push the link out of the excerpt.
	if kind == "link" && term == "" {
		term = "https://"
		if httpAt := strings.Index(lower, "http://"); httpAt >= 0 {
			if httpsAt := strings.Index(lower, term); httpsAt < 0 || httpAt < httpsAt {
				term = "http://"
			}
		}
	}
	start := 0
	if at := strings.Index(lower, term); at > 0 {
		start = max(0, utf8.RuneCountInString(lower[:at])-34)
	}
	chars := []rune(text)
	snippet := strings.TrimSpace(string(chars[start:min(len(chars), start+max(175, 34+utf8.RuneCountInString(term)))]))
	if start > 0 {
		snippet = "…" + snippet
	}
	media := m.MediaType
	if out && m.Message != "" {
		media = ""
	}
	return inboxSearchHit{ID: m.ID, Sender: m.Sender, Date: m.CreatedAt, Snippet: snippet, Outgoing: out, Media: media}
}

// InboxSearch uses the same stable (time, ID) cursor as the thread. POST keeps
// private keywords out of URLs. Only locally stored WhatsApp history is searched.
func InboxSearch(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.Header("Cache-Control", "private, no-store")
	var req inboxSearchRequest
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Pencarian tidak valid."})
		return
	}
	req.Query = strings.TrimSpace(req.Query)
	req.Sender = strings.TrimPrefix(strings.TrimSpace(req.Sender), "+")
	at, before, err := parseInboxConversationCursor(req.BeforeAt, req.BeforeID)
	if req.Gallery && (req.Sender == "" || req.Kind == "message" || req.First) {
		c.JSON(400, gin.H{"error": "Pilih chat dan jenis berkas."})
		return
	}
	if err != nil || len(req.Sender) > 64 || utf8.RuneCountInString(req.Query) > 250 {
		c.JSON(400, gin.H{"error": "Periksa kata kunci dan halaman pencarian."})
		return
	}
	// Half-open range in the operator's time zone. Keep the timestamp column
	// unwrapped so the per-chat time index also works on long histories.
	if (req.DayStart == nil) != (req.DayEnd == nil) ||
		(req.DayStart != nil && (req.DayEnd.Sub(*req.DayStart) < 22*time.Hour || req.DayEnd.Sub(*req.DayStart) > 26*time.Hour)) ||
		(req.First && (req.DayStart == nil || req.Sender == "" || before > 0 || req.Kind != "message")) {
		c.JSON(400, gin.H{"error": "Tanggal pencarian tidak valid."})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 8*time.Second)
	defer cancel()
	db := database.DB.WithContext(ctx)
	columns := "id, sender, created_at, message, reply, from_human, media_type, file_name"
	if req.Kind == "document" || req.Gallery {
		columns += ", participant_name, participant_j_id, wa_msg_id"
	}
	if req.Gallery && req.Kind != "link" {
		columns += ", mimetype, media_path, COALESCE(LENGTH(media_metadata), 0) > 0 AS has_metadata"
	}
	q := db.Model(&models.ChatHistory{}).Select(columns).
		Where("agent_id = ? AND sender <> '' AND COALESCE(revoked, false) = false", id).
		Where("COALESCE(media_type,'') NOT IN ?", []string{hiddenForMe, "view_once", "system"})
	if req.Sender != "" {
		q = q.Where("sender = ?", req.Sender)
	} else {
		archives := db.Model(&models.InboxReadState{}).Select("sender").Where("agent_id = ? AND archived = ? AND sender <> ''", id, true)
		if req.Archived {
			q = q.Where("sender IN (?)", archives)
		} else {
			q = q.Where("sender NOT IN (?)", archives)
		}
	}
	if req.DayStart != nil {
		q = q.Where("created_at >= ? AND created_at < ?", req.DayStart.UTC(), req.DayEnd.UTC())
	}
	if before > 0 {
		q = q.Where("created_at < ? OR (created_at = ? AND id < ?)", at, at, before)
	}
	const body = "CASE WHEN COALESCE(TRIM(message),'') = '' THEN reply ELSE message END"
	const match = "INSTR(LOWER(%s), LOWER(?)) > 0"
	find := func(column string) string { return strings.Replace(match, "%s", column, 1) }
	switch req.Kind {
	case "message":
		if req.Query == "" && req.DayStart == nil {
			c.JSON(400, gin.H{"error": "Masukkan kata kunci."})
			return
		}
		if req.Query != "" {
			q = q.Where(find("message")+" OR "+find("reply")+" OR "+find("file_name"), req.Query, req.Query, req.Query)
		}
	case "document", "media":
		if req.Kind == "document" {
			// Old group documents may have only an author-prefixed label.
			// Verify candidates with groupDocumentName before returning a hit.
			q = q.Where("media_type = 'document' OR (COALESCE(media_type,'') = '' AND sender LIKE '%@g.us' AND (" +
				body + " LIKE '📄 %.%' OR " + body + " LIKE '%: 📄 %.%'))")
		} else if req.Gallery {
			q = q.Where("media_type IN ?", []string{"image", "video"})
		} else {
			q = q.Where("media_type IN ?", []string{"image", "video", "audio", "sticker"})
		}
		if req.Query != "" {
			q = q.Where(find(body)+" OR "+find("file_name"), req.Query, req.Query)
		}
	case "link":
		link := func(col string) string {
			return "((" + col + " LIKE '%https://_%' OR " + col + " LIKE '%http://_%') AND " + find(col) + ")"
		}
		q = q.Where(link("message")+" OR "+link("reply"), req.Query, req.Query)
	default:
		c.JSON(400, gin.H{"error": "Jenis pencarian tidak valid."})
		return
	}
	var rows []struct {
		models.ChatHistory `gorm:"embedded"`
		HasMetadata        bool
	}
	order, limit := "created_at DESC, id DESC", inboxSearchPageSize+1
	if req.First {
		order, limit = "created_at ASC, id ASC", 1
	}
	if err := q.Order(order).Limit(limit).Find(&rows).Error; err != nil {
		c.JSON(500, gin.H{"error": "Riwayat belum bisa dicari. Coba lagi."})
		return
	}
	size := min(len(rows), inboxSearchPageSize)
	messages := make([]models.ChatHistory, 0, size)
	for i := range rows[:size] {
		row := &rows[i].ChatHistory
		if req.Kind == "document" && row.MediaType == "" {
			if name := groupDocumentName(*row); name != "" {
				row.MediaType, row.FileName = "document", name
			} else {
				continue
			}
		}
		if req.Gallery && req.Kind != "link" {
			describeInboxFile(row, rows[i].HasMetadata)
		}
		messages = append(messages, *row)
	}
	if req.Gallery && req.Kind == "document" {
		enrichInboxMedia(db, id, req.Sender, messages)
	}
	hits := make([]inboxSearchHit, 0, len(messages))
	for _, row := range messages {
		hit := searchHit(row, req.Kind, req.Query)
		if req.Gallery {
			hit.WAID = row.WAMsgID
			if req.Kind != "link" {
				hit.Snippet = ""
				hit.File = &galleryFile{
					Name: row.FileName, Mimetype: row.Mimetype, Size: row.MediaSize,
					Available: row.MediaAvailable, Downloadable: row.MediaDownloadable, Recoverable: row.MediaRecoverable,
				}
			}
		}
		hits = append(hits, hit)
	}
	result := gin.H{"data": hits, "has_more": len(rows) > size}
	if len(rows) > size {
		// Advance past skipped labels even when a page has no valid results.
		last := rows[size-1]
		result["next_before_id"], result["next_before_at"] = last.ID, last.CreatedAt
	}
	if req.Gallery {
		result["media_token"] = issueMediaToken(currentTenantID(c), id)
	}
	c.JSON(200, result)
}

// Find an exclusive upper cursor a short distance after the match. This reuses
// the normal conversation loader, without fetching every page since the match.
func inboxSearchBoundary(db *gorm.DB, agent uint, sender string, target uint, limit int) (time.Time, uint, error) {
	thread := func() *gorm.DB {
		return db.Model(&models.ChatHistory{}).Select("id, created_at").
			Where("agent_id = ? AND sender = ? AND COALESCE(media_type,'') <> ?", agent, sender, hiddenForMe)
	}
	var match, upper models.ChatHistory
	err := thread().Where("id = ? AND COALESCE(revoked, false) = false AND COALESCE(media_type,'') <> 'view_once'", target).Take(&match).Error
	if err != nil {
		return time.Time{}, 0, err
	}
	err = thread().Where("created_at > ? OR (created_at = ? AND id > ?)", match.CreatedAt, match.CreatedAt, match.ID).
		Order("created_at ASC, id ASC").Offset(limit / 2).Take(&upper).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return time.Time{}, 0, nil
	}
	return upper.CreatedAt, upper.ID, err
}
