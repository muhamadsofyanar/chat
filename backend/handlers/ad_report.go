// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"regexp"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

// An empty ID is a separate, explicitly unknown bucket for each app. Never
// group unrelated ads by their caption or substitute a click ID for an ad ID.
var crmAdKey = regexp.MustCompile(`^(facebook|instagram|whatsapp|unknown):[a-zA-Z0-9_-]{0,96}$`)

func adContactNumbers(db *gorm.DB, agentID uint, key string) *gorm.DB {
	q := firstAdQuery(db, agentID).Select("ar.sender")
	if key != "all" {
		app, id, _ := strings.Cut(key, ":")
		q = q.Where("ar.source_app = ? AND ar.source_id = ?", app, id)
	}
	return q
}

type AdLeadCounts struct {
	Leads          int64 `json:"leads"`
	Hot            int64 `json:"hot"`
	Customers      int64 `json:"customers"`
	PriorCustomers int64 `json:"prior_customers"`
}

type adReportRow struct {
	AdLeadCounts
	SourceApp string `json:"source_app"`
	SourceID  string `json:"source_id,omitempty"`
	AdTitle   string `json:"ad_title,omitempty"`
	PreviewID uint   `json:"-"`
	Thumbnail string `json:"thumbnail,omitempty"`
}

func adGroups(db *gorm.DB, agentID uint) *gorm.DB {
	// Select one representative message per ad. Keep title and artwork
	// together, even if the same ad ID had several creatives over time.
	return firstAdQuery(db, agentID).
		Joins("JOIN contacts ct ON ct.agent_id = ar.agent_id AND ct.number = ar.sender").
		Select(`ar.source_app, ar.source_id,
			COALESCE(
				MAX(CASE WHEN ar.source_id <> '' AND ar.ad_title <> '' AND ar.thumbnail <> '' THEN ar.chat_id END),
				MAX(CASE WHEN ar.source_id <> '' AND ar.ad_title <> '' THEN ar.chat_id END),
				MAX(CASE WHEN ar.source_id <> '' AND ar.thumbnail <> '' THEN ar.chat_id END), 0
			) AS preview_id,
			SUM(CASE WHEN ar.prior_customer = FALSE THEN 1 ELSE 0 END) AS leads,
			SUM(CASE WHEN ar.prior_customer = FALSE AND LOWER(TRIM(ct.lead_stage)) = 'hot' THEN 1 ELSE 0 END) AS hot,
			SUM(CASE WHEN ar.prior_customer = FALSE AND LOWER(TRIM(ct.lead_stage)) = 'customer' THEN 1 ELSE 0 END) AS customers,
			SUM(CASE WHEN ar.prior_customer = TRUE THEN 1 ELSE 0 END) AS prior_customers`).
		Group("ar.source_app, ar.source_id")
}

func AdLeadReport(c *gin.Context) {
	agentID, ok := resolveAgent(c)
	if !ok {
		return
	}
	db := database.DB.WithContext(c.Request.Context())
	fail := func() { c.JSON(500, gin.H{"error": "Laporan prospek iklan belum bisa dimuat."}) }
	var totals struct {
		AdLeadCounts
		Total int `json:"total"`
	}
	if err := db.Table("(?) AS ads", adGroups(db, agentID)).
		Select(`COUNT(*) AS total, COALESCE(SUM(leads),0) AS leads, COALESCE(SUM(hot),0) AS hot,
			COALESCE(SUM(customers),0) AS customers, COALESCE(SUM(prior_customers),0) AS prior_customers`).
		Scan(&totals).Error; err != nil {
		fail()
		return
	}
	const limit = 5
	page, _ := strconv.Atoi(c.Query("page"))
	page = max(1, min(page, (totals.Total+limit-1)/limit))
	rows := make([]adReportRow, 0, limit)
	if totals.Total > 0 {
		if err := adGroups(db, agentID).Order("leads DESC, customers DESC, prior_customers DESC, ar.source_app, ar.source_id").
			Limit(limit).Offset((page - 1) * limit).Scan(&rows).Error; err != nil {
			fail()
			return
		}
		var ids []uint
		for _, row := range rows {
			if row.PreviewID != 0 {
				ids = append(ids, row.PreviewID)
			}
		}
		if len(ids) > 0 {
			var previews []models.AdReferral
			if err := db.Select("chat_id, ad_title, thumbnail").Where("agent_id = ? AND chat_id IN ?", agentID, ids).Find(&previews).Error; err != nil {
				fail()
				return
			}
			for i := range rows {
				for _, preview := range previews {
					if rows[i].PreviewID == preview.ChatID {
						rows[i].AdTitle = preview.AdTitle
						rows[i].Thumbnail = preview.Thumbnail
						break
					}
				}
			}
		}
	}
	c.JSON(200, gin.H{"data": rows, "summary": totals, "page": page, "limit": limit})
}
