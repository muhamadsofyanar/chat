// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package handlers

import (
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"path"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"wa-assistant/backend/database"
	"wa-assistant/backend/knowledgepdf"
	"wa-assistant/backend/models"
	"wa-assistant/backend/services"
)

// ImportKnowledgePDF previews on the first upload and saves reviewed source text
// as inactive drafts on confirmation. Originals never enter the public uploads folder.
func ImportKnowledgePDF(c *gin.Context) {
	aid, ok := resolveAgent(c)
	if !ok {
		return
	}
	if !workspacePermissions(c).ManageAI {
		c.JSON(403, gin.H{"error": "Anda tidak memiliki akses mengelola pengetahuan AI."})
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, knowledgepdf.MaxBytes+128*1024)
	if err := c.Request.ParseMultipartForm(knowledgepdf.MaxBytes + 128*1024); err != nil {
		c.JSON(400, gin.H{"error": "Unggah satu PDF, maksimal 5 MB."})
		return
	}
	defer c.Request.MultipartForm.RemoveAll()
	f, header, err := c.Request.FormFile("file")
	if err != nil {
		c.JSON(400, gin.H{"error": "Pilih file PDF terlebih dahulu."})
		return
	}
	defer f.Close()
	name := path.Base(strings.ReplaceAll(header.Filename, "\\", "/"))
	if !strings.EqualFold(path.Ext(name), ".pdf") {
		c.JSON(400, gin.H{"error": "Gunakan file dengan format PDF."})
		return
	}
	name = truncateRunes(strings.Join(strings.Fields(name), " "), 180)
	data, err := io.ReadAll(io.LimitReader(f, knowledgepdf.MaxBytes+1))
	if err != nil {
		c.JSON(400, gin.H{"error": "File PDF belum selesai diunggah."})
		return
	}
	doc, err := knowledgepdf.Extract(c.Request.Context(), data)
	if err != nil {
		c.JSON(422, gin.H{"error": err.Error()})
		return
	}
	digest := fmt.Sprintf("%x", sha256.Sum256(data))
	if c.PostForm("save") != "1" {
		c.JSON(200, gin.H{"document": doc, "filename": name, "digest": digest})
		return
	}
	if c.PostForm("digest") != digest {
		c.JSON(409, gin.H{"error": "File berubah. Baca ulang PDF sebelum menyimpan."})
		return
	}
	if len(doc.UnreadablePages) > 0 && c.PostForm("accept_unreadable") != "1" {
		c.JSON(422, gin.H{"error": "Ada halaman tanpa teks. Periksa halaman tersebut sebelum menyimpan bagian yang terbaca."})
		return
	}
	items := []models.Knowledge{}
	// Repeated page headers do not identify a topic and can create false conflicts.
	headers := map[string]int{}
	for _, page := range doc.Pages {
		headers[strings.TrimSpace(strings.SplitN(page.Text, "\n", 2)[0])]++
	}
	err = database.DB.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		var agent models.Agent
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&agent, aid).Error; err != nil {
			return err
		}
		for _, page := range doc.Pages {
			for i, text := range knowledgepdf.Chunks(page.Text) {
				// Digest+page+part makes repeated uploads idempotent without merging different documents.
				var item models.Knowledge
				res := tx.Where("agent_id = ? AND source_document = ? AND source_page = ? AND source_part = ? AND review_status <> ?", aid, digest, page.Number, i+1, "archived").First(&item)
				if res.Error == nil {
					items = append(items, item)
					continue
				}
				if res.Error != gorm.ErrRecordNotFound {
					return res.Error
				}
				title := strings.TrimSpace(strings.SplitN(text, "\n", 2)[0])
				if headers[title] > 1 {
					for _, line := range strings.Split(text, "\n")[1:] {
						if line = strings.TrimSpace(line); line != "" && headers[line] == 0 {
							title = line
							break
						}
					}
				}
				item = models.Knowledge{AgentID: aid, Question: fmt.Sprintf("%s — %s (halaman %d, bagian %d)", name, truncateRunes(title, 200), page.Number, i+1), Answer: text, Tags: "pdf", Source: "pdf", SourceDocument: digest, SourceName: name, SourcePage: page.Number, SourcePart: i + 1, SourceExcerpt: fmt.Sprintf("%s · halaman %d\n\n%s", name, page.Number, text), Scope: "general", Active: false, ReviewStatus: "draft", CharCount: len([]rune(text))}
				if err := tx.Select("*").Create(&item).Error; err != nil {
					return err
				}
				// GORM's default:true applies even when the struct contains false.
				if err := tx.Model(&item).Update("active", false).Error; err != nil {
					return err
				}
				item.Active = false
				items = append(items, item)
			}
		}
		return nil
	})
	if err != nil {
		c.JSON(500, gin.H{"error": "Draf PDF belum bisa disimpan. Silakan coba lagi."})
		return
	}
	services.InvalidateKB(aid)
	c.JSON(201, gin.H{"data": items, "knowledge": len(items), "filename": name, "unreadable_pages": doc.UnreadablePages})
}
