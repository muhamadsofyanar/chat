// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"strings"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
	"go.mau.fi/whatsmeow/types"
)

// OnLabelEdit dipanggil saat label dibuat/diubah/dihapus di WhatsApp (event app-state).
func OnLabelEdit(agentID uint, labelID, name string, color int, deleted bool) {
	if deleted {
		database.DB.Where("agent_id = ? AND label_id = ?", agentID, labelID).Delete(&models.Label{})
		database.DB.Where("agent_id = ? AND label_id = ?", agentID, labelID).Delete(&models.ChatLabel{})
		return
	}
	var l models.Label
	database.DB.Where(models.Label{AgentID: agentID, LabelID: labelID}).FirstOrCreate(&l)
	l.Name = name
	l.Color = color
	database.DB.Save(&l)
}

// OnLabelAssoc dipanggil saat chat diberi / dilepas label.
func OnLabelAssoc(agentID uint, sender, chatJID, labelID string, labeled bool) {
	if sender == "" {
		return
	}
	if labeled {
		var cl models.ChatLabel
		database.DB.Where(models.ChatLabel{AgentID: agentID, LabelID: labelID, Sender: sender}).FirstOrCreate(&cl)
		if chatJID != "" && cl.ChatJID != chatJID {
			database.DB.Model(&cl).Update("chat_jid", chatJID)
		}
	} else {
		database.DB.Where("agent_id = ? AND label_id = ? AND sender = ?", agentID, labelID, sender).Delete(&models.ChatLabel{})
	}
}

// Labels = daftar label + jumlah kontak.
func Labels(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.JSON(200, gin.H{"data": labelResponseData(id)})
}

func labelResponseData(agentID uint) []gin.H {
	var labels []models.Label
	database.DB.Where("agent_id = ?", agentID).Order("name asc").Find(&labels)
	out := make([]gin.H, 0, len(labels))
	for _, l := range labels {
		var cnt int64
		database.DB.Model(&models.ChatLabel{}).Where("agent_id = ? AND label_id = ?", agentID, l.LabelID).Count(&cnt)
		out = append(out, gin.H{"label_id": l.LabelID, "name": l.Name, "color": l.Color, "count": cnt})
	}
	return out
}

// SyncLabels mengambil ulang snapshot label WhatsApp dan baru mengganti tabel
// lokal setelah seluruh snapshot berhasil diterima.
func SyncLabels(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	wa := services.WA(id)
	if !wa.IsConnected() {
		c.JSON(400, gin.H{"error": "WhatsApp belum tersambung"})
		return
	}
	labels, contacts, err := wa.SyncLabels(c.Request.Context())
	if err != nil {
		c.JSON(502, gin.H{"error": err.Error()})
		return
	}

	tx := database.DB.Begin()
	if tx.Error != nil {
		c.JSON(500, gin.H{"error": "Gagal memulai penyimpanan label"})
		return
	}
	fail := func() {
		tx.Rollback()
		c.JSON(500, gin.H{"error": "Gagal menyimpan hasil sinkronisasi label"})
	}
	if err := tx.Where("agent_id = ?", id).Delete(&models.ChatLabel{}).Error; err != nil {
		fail()
		return
	}
	if err := tx.Where("agent_id = ?", id).Delete(&models.Label{}).Error; err != nil {
		fail()
		return
	}
	labelRows := make([]models.Label, 0, len(labels))
	for _, label := range labels {
		labelRows = append(labelRows, models.Label{AgentID: id, LabelID: label.LabelID, Name: label.Name, Color: label.Color})
	}
	if len(labelRows) > 0 {
		if err := tx.CreateInBatches(labelRows, 100).Error; err != nil {
			fail()
			return
		}
	}
	contactRows := make([]models.ChatLabel, 0, len(contacts))
	for _, contact := range contacts {
		contactRows = append(contactRows, models.ChatLabel{AgentID: id, LabelID: contact.LabelID, Sender: contact.Number, ChatJID: contact.JID})
	}
	if len(contactRows) > 0 {
		if err := tx.CreateInBatches(contactRows, 200).Error; err != nil {
			fail()
			return
		}
	}
	if err := tx.Commit().Error; err != nil {
		c.JSON(500, gin.H{"error": "Gagal menyelesaikan penyimpanan label"})
		return
	}
	c.JSON(200, gin.H{
		"data":      labelResponseData(id),
		"synced_at": time.Now(),
		"labels":    len(labelRows),
		"contacts":  len(contactRows),
	})
}

// LabelContacts = nomor kontak dengan label tertentu (kecuali opt-out).
func LabelContacts(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var senders []string
	if err := database.DB.Model(&models.ChatLabel{}).Where("agent_id = ? AND label_id = ?", id, c.Query("label_id")).Pluck("sender", &senders).Error; err != nil {
		c.JSON(500, gin.H{"error": "Penerima label belum bisa dimuat"})
		return
	}
	respondWhatsAppRecipients(c, id, senders)
}

// labelCapabilityData membuktikan akun mendukung label dari dua bukti
// independen: label hasil sinkronisasi app-state (termasuk List bawaan
// WhatsApp biasa: Belum dibaca, Favorit, Grup, Komunitas), atau profil
// bisnis resmi. Tanpa keduanya, penulisan label diblokir karena akun
// belum tentu menerapkannya di HP.
func labelCapabilityData(c *gin.Context, agentID uint) gin.H {
	var labelCount int64
	database.DB.Model(&models.Label{}).Where("agent_id = ?", agentID).Count(&labelCount)
	wa := services.WA(agentID)
	connected := wa.IsConnected()
	profile := false
	if connected {
		profile, _ = wa.HasWhatsAppBusinessProfile(c.Request.Context())
	}
	evidence := "none"
	if labelCount > 0 {
		evidence = "labels_present"
	} else if profile {
		evidence = "business_profile"
	}
	return gin.H{
		"connected": connected, "business": labelCount > 0 || profile,
		"can_label": connected && (labelCount > 0 || profile),
		"evidence":  evidence, "labels_count": labelCount,
	}
}

// LabelCapability = status kemampuan labeling nomor ini.
func LabelCapability(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	c.JSON(200, gin.H{"data": labelCapabilityData(c, id)})
}

func requireLabelBusiness(c *gin.Context, agentID uint) bool {
	capability := labelCapabilityData(c, agentID)
	if can, _ := capability["can_label"].(bool); can {
		return true
	}
	if connected, _ := capability["connected"].(bool); !connected {
		c.JSON(400, gin.H{"error": "WhatsApp belum tersambung"})
		return false
	}
	c.JSON(422, gin.H{"error": "Nomor ini belum mendukung label, jadi label tidak bisa dipakai. Buat satu label dulu di aplikasi WhatsApp di HP, lalu Sinkron label di sini."})
	return false
}

func labelTargetJID(c *gin.Context, agentID uint, sender, labelID string) (types.JID, error) {
	if strings.Contains(sender, "@") {
		return types.ParseJID(sender)
	}
	number := services.NormalizePhone(sender)
	var stored string
	database.DB.Model(&models.ChatLabel{}).
		Where("agent_id = ? AND label_id = ? AND sender = ? AND chat_jid <> ''", agentID, labelID, number).
		Limit(1).Pluck("chat_jid", &stored)
	if stored != "" {
		if jid, err := types.ParseJID(stored); err == nil {
			return jid, nil
		}
	}
	return services.WA(agentID).ResolveLabelChatJID(c.Request.Context(), number)
}

func applyLocalChatLabel(agentID uint, sender string, target types.JID, labelID string, labeled bool) {
	number := services.NormalizePhone(sender)
	if strings.Contains(sender, "@") {
		number = sender
	}
	if labeled {
		var row models.ChatLabel
		database.DB.Where(models.ChatLabel{AgentID: agentID, LabelID: labelID, Sender: number}).FirstOrCreate(&row)
		database.DB.Model(&row).Update("chat_jid", target.String())
		return
	}
	database.DB.Where("agent_id = ? AND label_id = ? AND sender = ?", agentID, labelID, number).Delete(&models.ChatLabel{})
}

// ChatLabels = semua label + status keanggotaan satu chat (untuk dialog Inbox).
func ChatLabels(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	sender := services.NormalizePhone(c.Query("sender"))
	if raw := c.Query("sender"); strings.Contains(raw, "@") {
		sender = raw
	}
	if sender == "" {
		c.JSON(400, gin.H{"error": "sender wajib"})
		return
	}
	var memberIDs []string
	database.DB.Model(&models.ChatLabel{}).Where("agent_id = ? AND sender = ?", id, sender).Pluck("label_id", &memberIDs)
	member := make(map[string]bool, len(memberIDs))
	for _, labelID := range memberIDs {
		member[labelID] = true
	}
	data := labelResponseData(id)
	for i := range data {
		labelID, _ := data[i]["label_id"].(string)
		data[i]["member"] = member[labelID]
	}
	c.JSON(200, gin.H{"data": data, "capability": labelCapabilityData(c, id)})
}

// SetChatLabel memberi/mencabut label satu chat dari Inbox.
func SetChatLabel(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Sender  string `json:"sender"`
		LabelID string `json:"label_id"`
		Labeled bool   `json:"labeled"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || strings.TrimSpace(req.Sender) == "" || strings.TrimSpace(req.LabelID) == "" {
		c.JSON(400, gin.H{"error": "sender dan label_id wajib"})
		return
	}
	if !requireLabelBusiness(c, id) {
		return
	}
	target, err := labelTargetJID(c, id, req.Sender, req.LabelID)
	if err != nil {
		c.JSON(502, gin.H{"error": "JID chat tidak bisa ditentukan: " + err.Error()})
		return
	}
	if err := services.WA(id).SetChatLabel(c.Request.Context(), target, req.LabelID, req.Labeled); err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp menolak perubahan label: " + err.Error()})
		return
	}
	applyLocalChatLabel(id, req.Sender, target, req.LabelID, req.Labeled)
	c.JSON(200, gin.H{"data": gin.H{"sender": req.Sender, "label_id": req.LabelID, "labeled": req.Labeled, "chat_jid": target.String()}})
}

// CreateLabel membuat label baru di WhatsApp.
func CreateLabel(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Name  string `json:"name"`
		Color int    `json:"color"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || strings.TrimSpace(req.Name) == "" {
		c.JSON(400, gin.H{"error": "Nama label wajib"})
		return
	}
	if len([]rune(strings.TrimSpace(req.Name))) > 40 {
		c.JSON(400, gin.H{"error": "Nama label maksimal 40 karakter"})
		return
	}
	// Pembuatan label pertama justru membuktikan akun Business, jadi jalur
	// buat tidak diblokir deteksi; kegagalan app-state adalah bukti penolakan.
	labelID, err := services.WA(id).CreateWhatsAppLabel(c.Request.Context(), strings.TrimSpace(req.Name), req.Color)
	if err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp menolak label baru: " + err.Error()})
		return
	}
	row := models.Label{AgentID: id, LabelID: labelID, Name: strings.TrimSpace(req.Name), Color: req.Color}
	database.DB.Where(models.Label{AgentID: id, LabelID: labelID}).FirstOrCreate(&row)
	c.JSON(200, gin.H{"data": gin.H{"label_id": labelID, "name": row.Name, "color": row.Color, "count": 0, "member": false}})
}

// RemoveLabelMembers mencabut banyak anggota dari satu label sekaligus.
func RemoveLabelMembers(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		LabelID string   `json:"label_id"`
		Senders []string `json:"senders"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || strings.TrimSpace(req.LabelID) == "" || len(req.Senders) == 0 {
		c.JSON(400, gin.H{"error": "label_id dan senders wajib"})
		return
	}
	if len(req.Senders) > 200 {
		c.JSON(400, gin.H{"error": "Maksimal 200 anggota sekali cabut"})
		return
	}
	if !requireLabelBusiness(c, id) {
		return
	}
	targets := make([]types.JID, 0, len(req.Senders))
	for _, sender := range req.Senders {
		target, err := labelTargetJID(c, id, sender, req.LabelID)
		if err != nil {
			c.JSON(502, gin.H{"error": "JID chat " + sender + " tidak bisa ditentukan"})
			return
		}
		targets = append(targets, target)
	}
	if err := services.WA(id).SetChatsLabel(c.Request.Context(), targets, req.LabelID, false); err != nil {
		c.JSON(502, gin.H{"error": "WhatsApp menolak pencabutan label: " + err.Error()})
		return
	}
	for i, sender := range req.Senders {
		applyLocalChatLabel(id, sender, targets[i], req.LabelID, false)
	}
	c.JSON(200, gin.H{"data": gin.H{"removed": len(req.Senders)}})
}

// Groups = daftar grup yang diikuti nomor.
func Groups(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	if !services.WA(id).IsConnected() {
		c.JSON(400, gin.H{"error": "WhatsApp belum tersambung"})
		return
	}
	if c.Query("source") == "inbox" {
		// Return local discovery immediately; network refresh is throttled and asynchronous.
		services.WA(id).RefreshInboxGroupsAsync()
		groups, err := services.WA(id).InboxGroupChoices()
		if err != nil {
			c.JSON(500, gin.H{"error": "Daftar grup Inbox gagal dibaca"})
			return
		}
		c.JSON(200, gin.H{"data": groups})
		return
	}
	// Only use confirmed membership snapshots for moderation, never Inbox-only groups.
	wa := services.WA(id)
	groups := wa.CachedGroups()
	if len(groups) == 0 {
		var err error
		groups, err = wa.GetGroups()
		if err != nil {
			c.JSON(502, gin.H{"error": err.Error()})
			return
		}
	} else {
		wa.RefreshInboxGroupsAsync()
	}
	// Status penjaga (aktif/tidak) per grup, supaya kelihatan di daftar.
	var enabledJIDs []string
	database.DB.Model(&models.GroupGuardConfig{}).
		Where("agent_id = ? AND enabled = ?", id, true).Pluck("group_jid", &enabledJIDs)
	enabledSet := make(map[string]bool, len(enabledJIDs))
	for _, j := range enabledJIDs {
		enabledSet[j] = true
	}
	data := make([]gin.H, 0, len(groups))
	for _, g := range groups {
		data = append(data, gin.H{
			"jid": g.JID, "name": g.Name, "participants": g.Participants,
			"bot_is_admin": g.BotIsAdmin, "guard_enabled": enabledSet[g.JID],
		})
	}
	c.JSON(200, gin.H{"data": data})
}

// GroupMembers = nomor anggota grup (untuk dijadikan penerima broadcast).
func GroupMembers(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	jid := c.Query("jid")
	if jid == "" {
		c.JSON(400, gin.H{"error": "jid grup wajib"})
		return
	}
	members, err := services.WA(id).GetGroupMembers(jid)
	if err != nil {
		c.JSON(502, gin.H{"error": err.Error()})
		return
	}
	numbers := make([]string, 0, len(members))
	for _, m := range members {
		numbers = append(numbers, m.Number)
	}
	respondWhatsAppRecipients(c, id, numbers)
}

// GroupDetails is separate from recipient imports and does not modify contacts.
func GroupDetails(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	members, admin, permission, err := services.WA(id).GroupDetails(c.Request.Context(), c.Query("jid"))
	if err != nil {
		c.JSON(502, gin.H{"error": "Info anggota grup belum dapat dimuat"})
		return
	}
	c.JSON(200, gin.H{"data": members, "admin": admin, "permission": permission})
}
