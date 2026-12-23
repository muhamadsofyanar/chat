// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

const crmStageSQL = `CASE WHEN LOWER(TRIM(contacts.lead_stage)) IN ('new','cold','warm','hot','customer','unqualified') THEN LOWER(TRIM(contacts.lead_stage)) ELSE 'new' END`
const crmOpenTaskSQL = `SELECT 1 FROM follow_up_tasks ft WHERE ft.agent_id = contacts.agent_id AND ft.number = contacts.number AND ft.status IN ('pending','sending','uncertain')`
const crmLatestChatSQL = `SELECT ch.id FROM chat_histories ch WHERE ch.agent_id = contacts.agent_id AND ch.sender = contacts.number ORDER BY ch.created_at DESC, ch.id DESC LIMIT 1`
const crmNextTaskSQL = `SELECT ft.id FROM follow_up_tasks ft WHERE ft.agent_id = contacts.agent_id AND ft.number = contacts.number AND ft.status IN ('pending','sending','uncertain') ORDER BY ft.due_at ASC, ft.id ASC LIMIT 1`

type crmFilter struct{ Q, Tag, Stage, Segment, Sort, AdSource string }

func (f *crmFilter) normalize() string {
	if f.AdSource != "" && f.AdSource != "all" && !crmAdKey.MatchString(f.AdSource) {
		return "Filter iklan tidak valid"
	}
	f.Q, f.Tag = strings.ToLower(strings.TrimSpace(f.Q)), strings.ToLower(strings.TrimSpace(f.Tag))
	f.Stage = strings.TrimSpace(f.Stage)
	if strings.TrimSpace(f.Stage) != "" {
		var valid bool
		f.Stage, valid = normalizeLeadStage(f.Stage)
		if !valid {
			return "Status CRM tidak valid"
		}
	}
	switch f.Segment {
	case "", "due", "unplanned", "inactive":
	default:
		return "Prioritas CRM tidak valid"
	}
	switch f.Sort {
	case "", "name", "recent", "oldest", "follow_up":
	default:
		return "Urutan kontak tidak valid"
	}
	return ""
}

// Tags are legacy CSV. Read only distinct tag strings, preserving exact tokens
// (including old whitespace) without hydrating every contact or changing data on GET.
func crmTags(db *gorm.DB, agentID uint) ([]string, []string, error) {
	var stored []string
	if err := db.Model(&models.Contact{}).Where("agent_id = ? AND tags IS NOT NULL AND tags != ''", agentID).
		Distinct("tags").Pluck("tags", &stored).Error; err != nil {
		return nil, nil, err
	}
	byLower := map[string]string{}
	for _, raw := range stored {
		for _, tag := range tagList(raw) {
			key := strings.ToLower(tag)
			if old, ok := byLower[key]; !ok || tag < old {
				byLower[key] = tag
			}
		}
	}
	all := make([]string, 0, len(byLower))
	for _, tag := range byLower {
		all = append(all, tag)
	}
	sort.Slice(all, func(i, j int) bool { return strings.ToLower(all[i]) < strings.ToLower(all[j]) })
	return all, stored, nil
}

func (f crmFilter) search(db *gorm.DB, agentID uint, storedTags []string) *gorm.DB {
	q := db.Model(&models.Contact{}).Where("contacts.agent_id = ?", agentID)
	if f.AdSource != "" {
		q = q.Where("contacts.number IN (?)", adContactNumbers(db, agentID, f.AdSource))
	}
	if f.Q != "" {
		// INSTR treats % and _ literally. Phone normalization only applies to
		// phone-like input, so a name containing digits cannot broaden the search.
		phone := f.Q
		if strings.Trim(f.Q, "0123456789 +().-") == "" {
			phone = services.NormalizePhone(f.Q)
		}
		if phone == "" {
			phone = f.Q
		}
		q = q.Where("INSTR(LOWER(COALESCE(contacts.name, '')), ?) > 0 OR INSTR(contacts.number, ?) > 0 OR INSTR(contacts.number, ?) > 0 OR INSTR(LOWER(COALESCE(contacts.notes, '')), ?) > 0", f.Q, f.Q, phone, f.Q)
	}
	if f.Tag != "" {
		matching := []string{}
		for _, raw := range storedTags {
			for _, tag := range tagList(raw) {
				if strings.EqualFold(tag, f.Tag) {
					matching = append(matching, raw)
					break
				}
			}
		}
		q = q.Where("contacts.tags IN ?", matching)
	}
	return q
}

func (f crmFilter) stage(q *gorm.DB) *gorm.DB {
	if f.Stage != "" {
		return q.Where("("+crmStageSQL+") = ?", f.Stage)
	}
	return q
}

func crmSegment(q *gorm.DB, segment string, now time.Time) *gorm.DB {
	switch segment {
	case "due":
		return q.Where("EXISTS ("+crmOpenTaskSQL+" AND ft.due_at <= ?)", now)
	case "unplanned":
		return q.Where("(" + crmStageSQL + ") IN ('warm','hot')").Where("NOT EXISTS (" + crmOpenTaskSQL + ")")
	case "inactive":
		return q.Where("EXISTS (SELECT 1 FROM chat_histories ch WHERE ch.agent_id = contacts.agent_id AND ch.sender = contacts.number)").
			Where("NOT EXISTS (SELECT 1 FROM chat_histories ch WHERE ch.agent_id = contacts.agent_id AND ch.sender = contacts.number AND ch.created_at >= ?)", now.Add(-7*24*time.Hour))
	}
	return q
}

type crmContactRow struct {
	models.Contact
	LastAt         *time.Time
	FollowUpID     *uint
	FollowUpDueAt  *time.Time
	FollowUpReason string
	FollowUpStatus string
}

// ListSavedContacts performs filtering/counting/pagination in SQL. Indexed
// lookups fetch one latest chat and one open reminder per displayed contact.
// all=1 is used by the broadcast recipient picker and skips these enrichments.
func ListSavedContacts(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	f := crmFilter{Q: c.Query("q"), Tag: c.Query("tag"), Stage: c.Query("stage"), Segment: c.Query("segment"), Sort: c.Query("sort"), AdSource: c.Query("ad_source")}
	if message := f.normalize(); message != "" {
		c.JSON(400, gin.H{"error": message})
		return
	}
	db := database.DB.WithContext(c.Request.Context())
	fail := func() { c.JSON(500, gin.H{"error": "Kontak belum bisa dimuat. Coba lagi."}) }
	// Chat baru searches the complete directory locally. Keep this projection
	// independent of the CRM page, notes, tags and follow-up aggregates.
	if c.Query("view") == "chat" {
		contacts := make([]services.WAContact, 0)
		if err := db.Model(&models.Contact{}).Select("number", "name").
			Where("agent_id = ?", id).Order("number ASC").Find(&contacts).Error; err != nil {
			fail()
			return
		}
		c.Header("Cache-Control", "private, no-store")
		c.JSON(200, gin.H{"data": contacts, "total": len(contacts)})
		return
	}
	allTags, storedTags, err := crmTags(db, id)
	if err != nil {
		fail()
		return
	}
	now := time.Now()
	base := func() *gorm.DB { return f.search(db, id, storedTags) }
	filtered := func() *gorm.DB { return crmSegment(f.stage(base()), f.Segment, now) }
	stageCounts := emptyStageCounts()
	var groups []struct {
		Stage string
		Total int
	}
	if err := base().Select(crmStageSQL + " AS stage, COUNT(*) AS total").Group(crmStageSQL).Scan(&groups).Error; err != nil {
		fail()
		return
	}
	for _, group := range groups {
		stageCounts[group.Stage] = group.Total
	}
	segmentCounts := map[string]int64{}
	// A single aggregate counts contacts, even when a contact has several tasks.
	var counts struct{ Due, Unplanned, Inactive int64 }
	if err := f.stage(base()).Select(`
		COALESCE(SUM(CASE WHEN EXISTS (`+crmOpenTaskSQL+` AND ft.due_at <= ?) THEN 1 ELSE 0 END), 0) AS due,
		COALESCE(SUM(CASE WHEN (`+crmStageSQL+`) IN ('warm','hot') AND NOT EXISTS (`+crmOpenTaskSQL+`) THEN 1 ELSE 0 END), 0) AS unplanned,
		COALESCE(SUM(CASE WHEN EXISTS (SELECT 1 FROM chat_histories ch WHERE ch.agent_id = contacts.agent_id AND ch.sender = contacts.number)
		AND NOT EXISTS (SELECT 1 FROM chat_histories ch WHERE ch.agent_id = contacts.agent_id AND ch.sender = contacts.number AND ch.created_at >= ?) THEN 1 ELSE 0 END), 0) AS inactive`, now, now.Add(-7*24*time.Hour)).Scan(&counts).Error; err != nil {
		fail()
		return
	}
	segmentCounts["due"], segmentCounts["unplanned"], segmentCounts["inactive"] = counts.Due, counts.Unplanned, counts.Inactive
	var total int64
	if err := filtered().Count(&total).Error; err != nil {
		fail()
		return
	}
	const limit = 20
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	lastPage := max(1, (int(total)+limit-1)/limit)
	page = max(1, min(page, lastPage))
	q := filtered()
	all := c.Query("all") == "1"
	selectSQL := "contacts.*"
	if !all {
		q = q.Joins("LEFT JOIN chat_histories last_chat ON last_chat.id = (" + crmLatestChatSQL + ")").
			Joins("LEFT JOIN follow_up_tasks next_task ON next_task.id = (" + crmNextTaskSQL + ")")
		selectSQL += ", last_chat.created_at AS last_at, next_task.id AS follow_up_id, next_task.due_at AS follow_up_due_at, next_task.reason AS follow_up_reason, next_task.status AS follow_up_status"
		switch f.Sort {
		case "recent":
			q = q.Order("last_chat.created_at IS NULL, last_chat.created_at DESC")
		case "oldest":
			q = q.Order("last_chat.created_at IS NULL, last_chat.created_at ASC")
		case "follow_up":
			q = q.Order("next_task.due_at IS NULL, next_task.due_at ASC")
		}
		q = q.Offset((page - 1) * limit).Limit(limit)
	}
	var contacts []crmContactRow
	if err := q.Select(selectSQL).Order("contacts.name ASC, contacts.number ASC, contacts.id ASC").Find(&contacts).Error; err != nil {
		fail()
		return
	}
	var referrals map[string]adReferralView
	if !all {
		referrals, err = contactAds(db, id, contacts)
		if err != nil {
			fail()
			return
		}
	}
	data := make([]gin.H, 0, len(contacts))
	for _, ct := range contacts {
		var next any
		if ct.FollowUpID != nil {
			next = gin.H{"id": *ct.FollowUpID, "due_at": ct.FollowUpDueAt, "reason": ct.FollowUpReason, "status": ct.FollowUpStatus}
		}
		item := gin.H{
			"id": ct.ID, "number": ct.Number, "name": ct.Name, "notes": ct.Notes, "tags": ct.Tags,
			"lead_stage": normalizedContactStage(ct.LeadStage), "last_at": ct.LastAt, "next_follow_up": next,
			"lead_stage_source": ct.LeadStageSource, "lead_stage_reason": ct.LeadStageReason,
			"lead_stage_confidence": ct.LeadStageConfidence, "lead_stage_locked": ct.LeadStageLocked, "lead_stage_updated_at": ct.LeadStageUpdatedAt,
		}
		if ref, ok := referrals[ct.Number]; ok {
			item["ad_referral"] = ref
		}
		data = append(data, item)
	}
	c.JSON(200, gin.H{"data": data, "total": total, "page": page, "limit": limit, "all_tags": allTags, "ad_source": f.AdSource,
		"stage_counts": stageCounts, "segment_counts": segmentCounts, "server_now": now,
		"media_token": issueMediaToken(currentTenantID(c), id)})
}
