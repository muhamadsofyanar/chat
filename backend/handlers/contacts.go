// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"strings"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm/clause"
)

const (
	leadStageNew         = "new"
	leadStageCold        = "cold"
	leadStageWarm        = "warm"
	leadStageHot         = "hot"
	leadStageCustomer    = "customer"
	leadStageUnqualified = "unqualified"
)

func normalizeLeadStage(raw string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", leadStageNew:
		return leadStageNew, true
	case leadStageCold:
		return leadStageCold, true
	case leadStageWarm:
		return leadStageWarm, true
	case leadStageHot:
		return leadStageHot, true
	case leadStageCustomer:
		return leadStageCustomer, true
	case leadStageUnqualified:
		return leadStageUnqualified, true
	default:
		return "", false
	}
}

func emptyStageCounts() map[string]int {
	return map[string]int{
		leadStageNew: 0, leadStageCold: 0, leadStageWarm: 0,
		leadStageHot: 0, leadStageCustomer: 0, leadStageUnqualified: 0,
	}
}

// normalizeTags merapikan daftar tag: trim, buang kosong & duplikat, gabung dengan koma.
func normalizeTags(raw string) string {
	seen := map[string]bool{}
	out := make([]string, 0)
	for _, t := range strings.Split(raw, ",") {
		t = strings.TrimSpace(t)
		if t == "" {
			continue
		}
		key := strings.ToLower(t)
		if seen[key] {
			continue
		}
		seen[key] = true
		out = append(out, t)
	}
	return strings.Join(out, ",")
}

// tagList memecah string tag tersimpan jadi slice (sudah ter-trim, tanpa kosong).
func tagList(s string) []string {
	out := make([]string, 0)
	for _, t := range strings.Split(s, ",") {
		if t = strings.TrimSpace(t); t != "" {
			out = append(out, t)
		}
	}
	return out
}

func normalizedContactStage(raw string) string {
	stage, ok := normalizeLeadStage(raw)
	if !ok {
		return leadStageNew
	}
	return stage
}

func CreateSavedContact(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Number    string `json:"number"`
		Name      string `json:"name"`
		Notes     string `json:"notes"`
		Tags      string `json:"tags"`
		LeadStage string `json:"lead_stage"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Format data tidak valid"})
		return
	}
	num := services.NormalizePhone(req.Number)
	if valid, _ := services.ValidatePhoneForWA(num); !valid {
		c.JSON(400, gin.H{"error": "Isi nomor WhatsApp lengkap dengan kode negara (7–15 digit)"})
		return
	}
	var existing models.Contact
	if database.DB.Where("agent_id = ? AND number = ?", id, num).First(&existing).Error == nil {
		c.JSON(409, gin.H{"error": "Nomor ini sudah ada di kontak"})
		return
	}
	stage, validStage := normalizeLeadStage(req.LeadStage)
	if !validStage {
		c.JSON(400, gin.H{"error": "Status CRM tidak valid"})
		return
	}
	now := time.Now()
	ct := models.Contact{AgentID: id, Number: num, Name: strings.TrimSpace(req.Name), Notes: req.Notes, Tags: normalizeTags(req.Tags), LeadStage: stage,
		LeadStageSource: "manual", LeadStageReason: "Status dipilih saat kontak dibuat", LeadStageLocked: true, LeadStageUpdatedAt: &now}
	if err := database.DB.Create(&ct).Error; err != nil {
		c.JSON(500, gin.H{"error": "Gagal"})
		return
	}
	c.JSON(201, gin.H{"data": ct})
}

// UpdateSavedContact mengubah nama/catatan/tag/status CRM. Nomor sengaja tidak bisa diubah
// (jadi kunci unik & terikat riwayat chat) — kalau salah, hapus lalu tambah ulang.
func UpdateSavedContact(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var ct models.Contact
	if database.DB.Where("agent_id = ?", id).First(&ct, c.Param("cid")).Error != nil {
		c.JSON(404, gin.H{"error": "Kontak tidak ditemukan"})
		return
	}
	var req struct {
		Name      *string `json:"name"`
		Notes     *string `json:"notes"`
		Tags      *string `json:"tags"`
		LeadStage *string `json:"lead_stage"`
		StageLock *bool   `json:"lead_stage_locked"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Format data tidak valid"})
		return
	}
	if req.Name != nil {
		ct.Name = strings.TrimSpace(*req.Name)
	}
	if req.Notes != nil {
		ct.Notes = *req.Notes
	}
	if req.Tags != nil {
		ct.Tags = normalizeTags(*req.Tags)
	}
	if req.LeadStage != nil {
		stage, valid := normalizeLeadStage(*req.LeadStage)
		if !valid {
			c.JSON(400, gin.H{"error": "Status CRM tidak valid"})
			return
		}
		ct.LeadStage = stage
		ct.LeadStageSource = "manual"
		ct.LeadStageReason = "Status diperbarui manual"
		ct.LeadStageConfidence = 1
		ct.LeadStageLocked = true
		now := time.Now()
		ct.LeadStageUpdatedAt = &now
	}
	if req.StageLock != nil {
		ct.LeadStageLocked = *req.StageLock
		if *req.StageLock {
			ct.LeadStageSource = "manual"
			ct.LeadStageReason = "Status dikunci manual"
			ct.LeadStageConfidence = 1
			now := time.Now()
			ct.LeadStageUpdatedAt = &now
		} else {
			ct.LeadStageReason = "Status manual saat ini; penilaian AI berikutnya diizinkan"
		}
	}
	if err := database.DB.Save(&ct).Error; err != nil {
		c.JSON(500, gin.H{"error": "Gagal menyimpan kontak"})
		return
	}
	c.JSON(200, gin.H{"data": ct})
}

func DeleteSavedContact(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	_ = database.DB.Where("agent_id = ?", id).Delete(&models.Contact{}, c.Param("cid")).Error
	c.JSON(200, gin.H{"message": "Deleted"})
}

// BulkTagSavedContacts menambahkan tag ke beberapa kontak sekaligus.
// Body: { ids: number[], tag: string }. Tag baru ditambahkan (append)
// tanpa menghapus tag yang sudah ada. Duplikat otomatis dibuang.
func BulkTagSavedContacts(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		IDs []uint `json:"ids"`
		Tag string `json:"tag"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Format data tidak valid"})
		return
	}
	tag := strings.TrimSpace(req.Tag)
	if tag == "" {
		c.JSON(400, gin.H{"error": "Tag wajib diisi"})
		return
	}
	if len(req.IDs) == 0 {
		c.JSON(400, gin.H{"error": "Pilih minimal satu kontak"})
		return
	}

	var contacts []models.Contact
	database.DB.Where("agent_id = ? AND id IN ?", id, req.IDs).Find(&contacts)
	if len(contacts) == 0 {
		c.JSON(404, gin.H{"error": "Kontak tidak ditemukan"})
		return
	}

	updated := 0
	for _, ct := range contacts {
		existing := tagList(ct.Tags)
		lowerTag := strings.ToLower(tag)
		already := false
		for _, t := range existing {
			if strings.ToLower(t) == lowerTag {
				already = true
				break
			}
		}
		if already {
			continue
		}
		existing = append(existing, tag)
		ct.Tags = normalizeTags(strings.Join(existing, ","))
		_ = database.DB.Save(&ct).Error
		updated++
	}

	c.JSON(200, gin.H{"message": "Tag ditambahkan", "updated": updated, "total": len(contacts)})
}

// BulkStageSavedContacts mengubah status CRM beberapa kontak sekaligus.
func BulkStageSavedContacts(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		IDs       []uint `json:"ids"`
		LeadStage string `json:"lead_stage"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Format data tidak valid"})
		return
	}
	if len(req.IDs) == 0 {
		c.JSON(400, gin.H{"error": "Pilih minimal satu kontak"})
		return
	}
	stage, valid := normalizeLeadStage(req.LeadStage)
	if !valid {
		c.JSON(400, gin.H{"error": "Status CRM tidak valid"})
		return
	}
	res := database.DB.Model(&models.Contact{}).
		Where("agent_id = ? AND id IN ?", id, req.IDs).
		Updates(map[string]any{
			"lead_stage": stage, "lead_stage_source": "manual", "lead_stage_reason": "Status diperbarui manual",
			"lead_stage_confidence": 1, "lead_stage_locked": true, "lead_stage_updated_at": time.Now(),
		})
	if res.Error != nil {
		c.JSON(500, gin.H{"error": "Gagal mengubah status CRM"})
		return
	}
	c.JSON(200, gin.H{"message": "Status CRM diperbarui", "updated": res.RowsAffected})
}

// ImportSavedContacts memasukkan banyak kontak sekaligus dari berbagai sumber
// (input manual, nomor terkoneksi, atau unggahan CSV). Body:
//
//	{ contacts: [{number, name}], tag?: string }
//
// Nomor yang sudah ada dilewati (tidak menimpa nama/tag lama). Jika `tag` diisi,
// tag itu dipasang ke semua kontak baru yang berhasil dibuat.
func ImportSavedContacts(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Contacts []struct {
			Number string `json:"number"`
			Name   string `json:"name"`
		} `json:"contacts"`
		Tag string `json:"tag"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Format data tidak valid"})
		return
	}
	if len(req.Contacts) == 0 {
		c.JSON(400, gin.H{"error": "Tidak ada kontak untuk diimpor"})
		return
	}

	// Deduplicate this batch in memory; let the unique agent/number key skip
	// stored contacts atomically, including simultaneous imports.
	have := make(map[string]bool, len(req.Contacts))
	tag := normalizeTags(req.Tag)
	fresh := make([]models.Contact, 0, len(req.Contacts))
	for _, r := range req.Contacts {
		num := services.NormalizePhone(r.Number)
		if valid, _ := services.ValidatePhoneForWA(num); !valid {
			continue
		}
		if have[num] {
			continue
		}
		have[num] = true // cegah duplikat di dalam batch yang sama
		fresh = append(fresh, models.Contact{
			AgentID: id, Number: num, Name: strings.TrimSpace(r.Name), Tags: tag, LeadStage: leadStageNew,
		})
	}

	var imported int64
	if len(fresh) > 0 {
		result := database.DB.WithContext(c.Request.Context()).Clauses(clause.OnConflict{DoNothing: true}).CreateInBatches(&fresh, 200)
		if result.Error != nil {
			c.JSON(500, gin.H{"error": "Gagal menyimpan kontak"})
			return
		}
		imported = result.RowsAffected
	}
	c.JSON(200, gin.H{"message": "Impor selesai", "imported": imported, "skipped": int64(len(req.Contacts)) - imported})
}

// BulkDeleteSavedContacts menghapus banyak kontak sekaligus. Body:
//
//	{ ids: number[] }              -> hapus kontak terpilih
//	{ all: true, q?, tag? }        -> hapus SEMUA kontak yang cocok filter (atau semua)
//
// Mode `all` mengikuti filter pencarian/tag yang sedang aktif di UI, jadi user bisa
// "hapus semua hasil pencarian ini" tanpa harus mencentang satu per satu.
func BulkDeleteSavedContacts(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		IDs      []uint `json:"ids"`
		All      bool   `json:"all"`
		Q        string `json:"q"`
		Tag      string `json:"tag"`
		Stage    string `json:"stage"`
		Segment  string `json:"segment"`
		AdSource string `json:"ad_source"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Format data tidak valid"})
		return
	}

	if !req.All {
		if len(req.IDs) == 0 {
			c.JSON(400, gin.H{"error": "Pilih minimal satu kontak"})
			return
		}
		res := database.DB.Where("agent_id = ? AND id IN ?", id, req.IDs).Delete(&models.Contact{})
		if res.Error != nil {
			c.JSON(500, gin.H{"error": "Gagal menghapus kontak"})
			return
		}
		c.JSON(200, gin.H{"message": "Kontak dihapus", "deleted": res.RowsAffected})
		return
	}

	f := crmFilter{Q: req.Q, Tag: req.Tag, Stage: req.Stage, Segment: req.Segment, AdSource: req.AdSource}
	if message := f.normalize(); message != "" {
		c.JSON(400, gin.H{"error": message})
		return
	}
	db := database.DB.WithContext(c.Request.Context())
	var storedTags []string
	if f.Tag != "" {
		var err error
		_, storedTags, err = crmTags(db, id)
		if err != nil {
			c.JSON(500, gin.H{"error": "Kontak belum bisa dimuat"})
			return
		}
	}
	// Reuse the list/export predicate so bulk actions cannot silently widen
	// a selected priority segment or interpret search differently.
	res := crmSegment(f.stage(f.search(db, id, storedTags)), f.Segment, time.Now()).Delete(&models.Contact{})
	if res.Error != nil {
		c.JSON(500, gin.H{"error": "Gagal menghapus kontak"})
		return
	}
	c.JSON(200, gin.H{"message": "Kontak dihapus", "deleted": res.RowsAffected})
}
