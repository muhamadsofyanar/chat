// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"encoding/json"
	"log"
	"strings"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"

	"github.com/gin-gonic/gin"
)

type GenerateReq struct {
	Text  string `json:"text"`
	Count int    `json:"count"`
}

// GenerateKnowledge mengubah informasi bebas menjadi FAQ terstruktur dan idempotent.
func GenerateKnowledge(c *gin.Context) {
	aid, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req GenerateReq
	if err := c.ShouldBindJSON(&req); err != nil || strings.TrimSpace(req.Text) == "" {
		c.JSON(400, gin.H{"error": "Informasi bisnis wajib diisi"})
		return
	}
	if len([]rune(req.Text)) > 12000 {
		c.JSON(400, gin.H{"error": "Bagi informasi menjadi beberapa bahan, maksimal 12.000 karakter per bahan."})
		return
	}
	if req.Count < 0 {
		req.Count = 0
	}
	if req.Count > 30 {
		req.Count = 30
	}
	items, err := services.GenerateFAQFromText(req.Text, "pelanggan yang membutuhkan informasi bisnis tersebut", req.Count)
	if err != nil {
		log.Printf("GenerateKnowledge agent %d gagal: %v", aid, err)
		c.JSON(502, gin.H{"error": "AI belum bisa mengolah informasi. Periksa konfigurasi API AI lalu coba lagi."})
		return
	}
	writer := newKnowledgeUpserter(aid)
	writer.excerpt = req.Text
	var created []models.Knowledge
	for _, item := range items {
		if item.Evidence != "" {
			writer.excerpt = item.Evidence
		}
		k, covered, saveErr := writer.save(item.Question, item.Answer, item.Tags, "text", "")
		if saveErr != nil {
			c.JSON(500, gin.H{"error": "Sebagian FAQ belum bisa disimpan"})
			return
		}
		if covered {
			created = append(created, k)
		}
	}
	if len(created) == 0 {
		c.JSON(422, gin.H{"error": "Tidak ditemukan fakta yang cukup untuk dijadikan FAQ"})
		return
	}

	c.JSON(201, gin.H{"data": created, "knowledge": len(created)})
}

// ImportKnowledge stores review drafts, preserving published facts until approval.
func ImportKnowledge(c *gin.Context) {
	aid, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req struct {
		Items []struct {
			Question string `json:"question"`
			Answer   string `json:"answer"`
			Tags     string `json:"tags"`
		} `json:"items"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "JSON tidak valid"})
		return
	}

	created, updated, skipped := 0, 0, 0
	writer := newKnowledgeUpserter(aid)
	for _, it := range req.Items {
		before := len(writer.rows)
		revision := writer.findDuplicate(it.Question, it.Answer) != nil
		_, covered, err := writer.save(it.Question, it.Answer, it.Tags, "import", "")
		if err != nil {
			c.JSON(500, gin.H{"error": "Knowledge belum bisa diimpor"})
			return
		}
		if !covered || len(writer.rows) == before {
			skipped++
			continue
		}
		if revision {
			updated++
		} else {
			created++
		}
	}
	c.JSON(200, gin.H{"created": created, "updated": updated, "skipped": skipped})
}

// SetupWizardReq = input profil bisnis dari user.
type SetupWizardReq struct {
	BizName    string `json:"biz_name"`
	BizType    string `json:"biz_type"`
	Products   string `json:"products"`
	PriceRange string `json:"price_range"`
	OrderFlow  string `json:"order_flow"`
	Payment    string `json:"payment"`
	Shipping   string `json:"shipping"`
	Location   string `json:"location"`
	Hours      string `json:"hours"`
	Policies   string `json:"policies"`
	CSName     string `json:"cs_name"`
}

// buildFallbackFAQ hanya memakai field yang benar-benar diisi. Tidak ada asumsi COD,
// pembayaran, garansi, atau kebijakan lain yang berisiko menjadi jawaban palsu.
func buildFallbackFAQ(req SetupWizardReq) []services.QAPair {
	items := []services.QAPair{{
		Question: "Bisnis apa ini?", Answer: req.BizName, Tags: "profil,bisnis",
	}}
	if req.Products != "" {
		items = append(items, services.QAPair{Question: "Produk atau layanan apa yang tersedia?", Answer: req.Products, Tags: "produk,layanan"})
	}
	if req.PriceRange != "" {
		items = append(items, services.QAPair{Question: "Berapa kisaran harganya?", Answer: req.PriceRange, Tags: "harga"})
	}
	if req.OrderFlow != "" {
		items = append(items, services.QAPair{Question: "Bagaimana cara melakukan pemesanan?", Answer: req.OrderFlow, Tags: "order,pemesanan"})
	}
	if req.Payment != "" {
		items = append(items, services.QAPair{Question: "Metode pembayaran apa yang tersedia?", Answer: req.Payment, Tags: "pembayaran"})
	}
	if req.Shipping != "" {
		items = append(items, services.QAPair{Question: "Bagaimana proses pengirimannya?", Answer: req.Shipping, Tags: "pengiriman"})
	}
	if req.Location != "" {
		items = append(items, services.QAPair{Question: "Di mana lokasi bisnisnya?", Answer: req.Location, Tags: "lokasi,alamat"})
	}
	if req.Hours != "" {
		items = append(items, services.QAPair{Question: "Kapan jam operasionalnya?", Answer: req.Hours, Tags: "jam,operasional"})
	}
	if req.Policies != "" {
		items = append(items, services.QAPair{Question: "Apa kebijakan penting yang perlu diketahui pelanggan?", Answer: req.Policies, Tags: "kebijakan,syarat"})
	}
	return items
}

// SetupWizard prepares reviewable drafts. The assistant profile is managed separately.
func SetupWizard(c *gin.Context) {
	aid, ok := resolveAgent(c)
	if !ok {
		return
	}
	var req SetupWizardReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": "Format profil bisnis tidak valid"})
		return
	}
	req.BizName = strings.TrimSpace(req.BizName)
	req.BizType = strings.TrimSpace(req.BizType)
	req.Products = strings.TrimSpace(req.Products)
	req.PriceRange = strings.TrimSpace(req.PriceRange)
	req.OrderFlow = strings.TrimSpace(req.OrderFlow)
	req.Payment = strings.TrimSpace(req.Payment)
	req.Shipping = strings.TrimSpace(req.Shipping)
	req.Location = strings.TrimSpace(req.Location)
	req.Hours = strings.TrimSpace(req.Hours)
	req.Policies = strings.TrimSpace(req.Policies)
	req.CSName = strings.TrimSpace(req.CSName)
	if req.BizName == "" || req.Products == "" {
		c.JSON(400, gin.H{"error": "Nama bisnis dan produk/layanan wajib diisi"})
		return
	}
	profile := wizardProfileText(req)

	// Never promote unreviewed facts or instructions into the live assistant.
	// Retain the saved prompt in the response for older clients.
	var agent models.Agent
	if err := database.DB.Select("id", "system_prompt").First(&agent, aid).Error; err != nil {
		c.JSON(500, gin.H{"error": "Profil asisten belum bisa dimuat"})
		return
	}
	items, err := services.GenerateFAQFromText(profile, "pelanggan bisnis "+req.BizName, 15)
	if err != nil {
		log.Printf("[SetupWizard] FAQ AI gagal, pakai fallback faktual: %v", err)
		items = buildFallbackFAQ(req)
	}

	// Preserve published versions; newly generated material becomes a draft.
	writer := newKnowledgeUpserter(aid)
	sourceBytes, _ := json.MarshalIndent(req, "", "  ")
	writer.excerpt = string(sourceBytes)
	var materials []models.Knowledge
	for _, item := range items {
		material, covered, saveErr := writer.save(item.Question, item.Answer, item.Tags, "wizard", "")
		if saveErr != nil {
			c.JSON(500, gin.H{"error": "FAQ Setup Cepat belum bisa disimpan"})
			return
		}
		if covered {
			materials = append(materials, material)
		}
	}
	services.InvalidateKB(aid)

	// Customer memory is independent of a knowledge draft; preserve it.

	c.JSON(200, gin.H{
		"message":       "Tinjau draf sebelum menerbitkan.",
		"system_prompt": agent.SystemPrompt,
		"knowledge":     len(materials),
		"data":          materials,
	})
}

func wizardProfileText(req SetupWizardReq) string {
	lines := []string{"Nama bisnis: " + req.BizName, "Produk atau layanan: " + req.Products}
	optional := []struct{ label, value string }{
		{"Jenis bisnis", req.BizType},
		{"Kisaran harga", req.PriceRange},
		{"Cara order", req.OrderFlow},
		{"Metode pembayaran", req.Payment},
		{"Pengiriman", req.Shipping},
		{"Lokasi", req.Location},
		{"Jam operasional", req.Hours},
		{"Kebijakan penting", req.Policies},
		{"Nama asisten/CS", req.CSName},
	}
	for _, field := range optional {
		if field.value != "" {
			lines = append(lines, field.label+": "+field.value)
		}
	}
	return strings.Join(lines, "\n")
}
