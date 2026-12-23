// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package handlers

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"reflect"
	"strings"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

type interactiveChoice struct {
	Title string `json:"title"`
	Reply string `json:"reply"`
}

func (c interactiveChoice) action(keyword string) string {
	// A stale button never gets reinterpreted as an option from a different revision.
	digest := sha256.Sum256([]byte(keyword + "\x00" + c.Title + "\x00" + c.Reply))
	return fmt.Sprintf("choice:%x", digest[:16])
}
func interactiveSelection(action string) bool {
	return strings.HasPrefix(action, "choice:") || strings.HasPrefix(action, "catalog:")
}

type interactiveRule struct {
	Choices    []interactiveChoice `json:"choices,omitempty"`
	Kind       string              `json:"kind"`
	Keyword    string              `json:"keyword"`
	Body       string              `json:"body"`
	Label      string              `json:"label"`
	Value      string              `json:"value"`
	Latest     bool                `json:"latest"`
	ProductIDs []uint              `json:"product_ids"`
}
type interactiveSettings struct {
	Enabled bool              `json:"enabled"`
	Rules   []interactiveRule `json:"rules"`
}

func parseInteractive(raw string) (interactiveSettings, error) {
	var s interactiveSettings
	if raw != "" {
		if err := json.Unmarshal([]byte(raw), &s); err != nil {
			return interactiveSettings{}, err
		}
	}
	if s.Rules == nil {
		s.Rules = []interactiveRule{}
	}
	return s, nil
}
func interactiveKeyword(value string) string {
	return strings.ToLower(strings.Join(strings.Fields(value), " "))
}

func catalogProducts(id uint, r interactiveRule) ([]models.Product, error) {
	query := database.DB.Select("id", "name", "price", "description", "image_path").Where("agent_id=?", id)
	if r.Latest {
		if r.Kind == "catalog" {
			query = query.Where("image_path <> ''")
		}
		query = query.Order("id desc").Limit(10)
	} else {
		if len(r.ProductIDs) < 1 || len(r.ProductIDs) > 10 {
			return nil, errors.New("pilih produk")
		}
		query = query.Where("id IN ?", r.ProductIDs)
	}
	var rows []models.Product
	if err := query.Find(&rows).Error; err != nil {
		return nil, err
	}
	if r.Latest {
		return rows, nil
	}
	byID := make(map[uint]models.Product, len(rows))
	for _, p := range rows {
		byID[p.ID] = p
	}
	var ordered []models.Product
	for _, pid := range r.ProductIDs {
		if p, ok := byID[pid]; ok {
			ordered = append(ordered, p)
			delete(byID, pid)
		}
	}
	return ordered, nil
}

func (s *interactiveSettings) normalize(agentID uint) error {
	if len(s.Rules) > 20 || s.Enabled && len(s.Rules) == 0 {
		return errors.New("gunakan 1–20 aturan untuk mengaktifkan balasan")
	}
	seen := make(map[string]bool)
	titles := make(map[string]bool)
	for i := range s.Rules {
		r := &s.Rules[i]
		r.Keyword = strings.TrimSpace(r.Keyword)
		key := interactiveKeyword(r.Keyword)
		r.Body = strings.TrimSpace(r.Body)
		r.Label = strings.TrimSpace(r.Label)
		r.Value = strings.TrimSpace(r.Value)
		if key == "" || seen[key] || utf8.RuneCountInString(r.Keyword) > 80 {
			return fmt.Errorf("aturan %d perlu kata kunci unik, maksimal 80 karakter", i+1)
		}
		seen[key] = true
		if r.Body == "" || utf8.RuneCountInString(r.Body) > 800 {
			return fmt.Errorf("isi pesan aturan %d, maksimal 800 karakter", i+1)
		}
		if r.Kind != "catalog" && r.Kind != "location" && (r.Label == "" || utf8.RuneCountInString(r.Label) > 20) {
			return fmt.Errorf("isi nama tombol aturan %d, maksimal 20 karakter", i+1)
		}
		if r.Kind != "catalog" && r.Kind != "list" {
			r.Latest = false
			r.ProductIDs = nil
		}
		if r.Kind != "choices" {
			r.Choices = nil
		}
		switch r.Kind {
		case "choices":
			r.Value = ""
			if len(r.Choices) < 2 || len(r.Choices) > 10 {
				return errors.New("gunakan 2–10 pilihan")
			}
			for j := range r.Choices {
				c := &r.Choices[j]
				c.Title = strings.TrimSpace(c.Title)
				c.Reply = strings.TrimSpace(c.Reply)
				t := interactiveKeyword(c.Title)
				if t == "" || titles[t] || utf8.RuneCountInString(c.Title) > 24 || c.Reply == "" || utf8.RuneCountInString(c.Reply) > 800 {
					return errors.New("gunakan nama pilihan unik hingga 24 karakter dan isi setiap jawaban")
				}
				titles[t] = true
			}
		case "copy":
			if r.Value == "" || utf8.RuneCountInString(r.Value) > 100 {
				return errors.New("isi kode publik, maksimal 100 karakter")
			}
		case "url":
			u, err := url.Parse(r.Value)
			if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || len(r.Value) > 2048 || strings.ContainsAny(r.Value, " \r\n\t") {
				return errors.New("gunakan tautan HTTPS yang valid")
			}
		case "call":
			num := services.NormalizePhone(r.Value)
			if ok, _ := services.ValidatePhoneForWA(num); !ok || strings.Trim(r.Value, "+0123456789- ()") != "" {
				return errors.New("nomor telepon tidak valid")
			}
			r.Value = "+" + num
		case "location":
			r.Value = ""
			r.Label = ""
		case "list", "catalog":
			r.Value = ""
			minProducts := 1
			if r.Kind == "catalog" {
				r.Label = ""
				minProducts = 2
			}
			if r.Latest {
				r.ProductIDs = nil
			}
			products, err := catalogProducts(agentID, *r)
			if err != nil || !r.Latest && len(products) != len(r.ProductIDs) || s.Enabled && len(products) < minProducts {
				return fmt.Errorf("aturan %d perlu %d–10 produk dari nomor ini", i+1, minProducts)
			}
			if s.Enabled && r.Kind == "catalog" {
				for _, p := range products {
					if p.ImagePath == "" {
						return errors.New("pilih produk yang memiliki foto untuk carousel")
					}
				}
			}
		default:
			return errors.New("jenis balasan tidak didukung")
		}
	}
	return nil
}

func InteractiveReplies(c *gin.Context) {
	id, ok := resolveAgent(c)
	if !ok {
		return
	}
	var s interactiveSettings
	if c.Request.Method == http.MethodGet {
		var a models.Agent
		if database.DB.Select("interactive_config").First(&a, id).Error != nil {
			c.JSON(404, gin.H{"error": "Nomor tidak ditemukan"})
			return
		}
		var err error
		if s, err = parseInteractive(a.InteractiveConfig); err != nil {
			c.JSON(500, gin.H{"error": "Aturan tidak bisa dibaca"})
			return
		}
	} else {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 128<<10)
		if c.ShouldBindJSON(&s) != nil || s.Rules == nil {
			c.JSON(400, gin.H{"error": "Periksa daftar aturan"})
			return
		}
		// Turning off an existing rule set must work even after a product was removed.
		disableOnly := false
		if !s.Enabled {
			var current models.Agent
			if database.DB.Select("interactive_config").First(&current, id).Error == nil {
				old, err := parseInteractive(current.InteractiveConfig)
				disableOnly = err == nil && reflect.DeepEqual(old.Rules, s.Rules)
			}
		}
		if !disableOnly {
			if err := s.normalize(id); err != nil {
				c.JSON(400, gin.H{"error": err.Error()})
				return
			}
		}
		raw, _ := json.Marshal(s)
		if len(raw) > 60000 {
			c.JSON(400, gin.H{"error": "Ringkas isi aturan"})
			return
		}
		if database.DB.Model(&models.Agent{}).Where("id=?", id).Update("interactive_config", string(raw)).Error != nil {
			c.JSON(500, gin.H{"error": "Aturan gagal disimpan"})
			return
		}
	}
	c.JSON(200, gin.H{"data": s})
}

func plainInteractive(text string) *services.Outbound {
	return &services.Outbound{Type: "text", Text: text}
}

// Match exactly, ignoring case and runs of spaces. Product detail is read-only,
// including when an old or forged button references another agent's product.
func renderInteractive(agent models.Agent, text, action string) *services.Outbound {
	detail := strings.HasPrefix(action, "catalog:")
	if action != "" && !interactiveSelection(action) {
		return nil
	}
	s, err := parseInteractive(agent.InteractiveConfig)
	if err != nil || !s.Enabled {
		return nil
	}
	key := interactiveKeyword(text)
	if strings.HasPrefix(action, "choice:") || action == "" && strings.HasPrefix(key, "pilih ") {
		for _, r := range s.Rules {
			if r.Kind != "choices" {
				continue
			}
			for _, c := range r.Choices {
				if action == c.action(r.Keyword) || action == "" && key == "pilih "+interactiveKeyword(c.Title) {
					return plainInteractive(c.Reply)
				}
			}
		}
		if action != "" {
			return plainInteractive("Pilihan ini sudah berubah. Minta daftar terbaru, ya.")
		}
	}
	var found *models.Product
	for _, r := range s.Rules {
		catalog := r.Kind == "catalog" || r.Kind == "list"
		match := !detail && key != "" && key == interactiveKeyword(r.Keyword)
		if !match && !(catalog && (detail || strings.HasPrefix(key, "detail "))) {
			continue
		}
		spec := services.InteractiveReply{Kind: r.Kind, Label: r.Label, Value: r.Value, Body: r.Body}
		fallback := r.Body
		if r.Kind == "choices" {
			for i, c := range r.Choices {
				spec.Choices = append(spec.Choices, services.ListChoice{ID: c.action(r.Keyword), Title: c.Title})
				fallback += fmt.Sprintf("\n%d. %s", i+1, c.Title)
			}
			fallback += "\n\nBalas *Pilih* diikuti nama pilihan."
		} else if catalog {
			products, err := catalogProducts(agent.ID, r)
			if err != nil {
				return plainInteractive("Katalog belum bisa dibuka. Silakan coba lagi nanti.")
			}
			if !match {
				for i, p := range products {
					if detail && action == fmt.Sprintf("catalog:%d", p.ID) {
						return plainInteractive(buildProductCaption(p))
					}
					if !detail && key == "detail "+interactiveKeyword(p.Name) {
						if found != nil && found.ID != p.ID {
							return plainInteractive("Ada beberapa produk dengan nama itu. Pilih produk dari daftar agar detailnya tepat.")
						}
						found = &products[i]
					}
				}
				continue
			}
			if len(products) == 0 {
				return plainInteractive("Belum ada produk yang tersedia di katalog ini.")
			}
			for i, p := range products {
				spec.Items = append(spec.Items, services.CatalogItem{ID: p.ID, Name: p.Name, Price: p.Price, ImagePath: p.ImagePath})
				fallback += fmt.Sprintf("\n%d. %s", i+1, strings.TrimSpace(p.Name+" "+p.Price))
			}
			fallback += "\n\nBalas *Detail* diikuti nama produk."
			if r.Kind == "catalog" && len(products) < 2 {
				return plainInteractive(fallback)
			}
		} else if r.Kind == "location" {
			fallback += "\nGunakan menu Lampiran → Lokasi di WhatsApp."
		} else {
			fallback += "\n" + r.Label + " · " + r.Value
		}
		return &services.Outbound{Type: "interactive", Text: fallback, Interactive: &spec}
	}
	if detail {
		return plainInteractive("Pilihan ini sudah tidak tersedia. Minta katalog terbaru, ya.")
	}
	if found != nil {
		return plainInteractive(buildProductCaption(*found))
	}
	return nil
}

func interactiveStillCurrent(agent models.Agent, text, action string, out services.Outbound) bool {
	var fresh models.Agent
	if database.DB.Select("id", "interactive_config", "ai_enabled").First(&fresh, agent.ID).Error != nil || !fresh.AIEnabled || fresh.InteractiveConfig != agent.InteractiveConfig {
		return false
	}
	out.To = ""
	return reflect.DeepEqual(&out, renderInteractive(fresh, text, action))
}
