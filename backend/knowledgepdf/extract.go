// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

// Package knowledgepdf reads documents in a disposable, time-limited process.
// The member uses the bundled server; no Python, OCR or external PDF utility is required.
package knowledgepdf

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"runtime/debug"
	"strings"
	"time"
	"unicode"

	"github.com/ledongthuc/pdf"
	"wa-assistant/backend/processutil"
)

const MaxBytes = 5 * 1024 * 1024
const MaxPages = 80
const maxChars = 120000
const workerArg = "--chatloop-read-knowledge-pdf"

type Page struct {
	Number int    `json:"number"`
	Text   string `json:"text"`
}
type Document struct {
	Pages           []Page `json:"pages"`
	TotalPages      int    `json:"total_pages"`
	UnreadablePages []int  `json:"unreadable_pages"`
	Error           string `json:"error,omitempty"`
}

func init() {
	if len(os.Args) != 2 || os.Args[1] != workerArg {
		return
	}
	debug.SetMemoryLimit(128 << 20)
	debug.SetMaxStack(2 << 20)
	data, err := io.ReadAll(io.LimitReader(os.Stdin, MaxBytes+1))
	var doc Document
	if err == nil {
		doc, err = read(data)
	}
	if err != nil {
		doc = Document{Error: err.Error()}
	}
	_ = json.NewEncoder(os.Stdout).Encode(doc)
	os.Exit(0)
}

var workers = make(chan struct{}, 2)

func Extract(ctx context.Context, data []byte) (Document, error) {
	if len(data) > MaxBytes {
		return Document{}, errors.New("Ukuran PDF maksimal 5 MB.")
	}
	if !bytes.HasPrefix(data, []byte("%PDF-")) {
		return Document{}, errors.New("File ini bukan PDF yang valid.")
	}
	select {
	case workers <- struct{}{}:
		defer func() { <-workers }()
	default:
		return Document{}, errors.New("Pembacaan PDF sedang sibuk. Coba lagi sebentar.")
	}
	exe, err := os.Executable()
	if err != nil {
		return Document{}, errors.New("Pembaca PDF belum tersedia.")
	}
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	cmd := processutil.CommandContext(ctx, exe, workerArg)
	cmd.Stdin = bytes.NewReader(data)
	// Child output contains extracted material only; no environment or parser errors.
	out, err := cmd.Output()
	if err != nil || len(out) > 2<<20 {
		return Document{}, errors.New("PDF belum bisa dibaca. Coba ekspor ulang PDF atau bagi menjadi file yang lebih kecil.")
	}
	var doc Document
	if json.Unmarshal(out, &doc) != nil {
		return Document{}, errors.New("Hasil pembacaan PDF tidak valid.")
	}
	if doc.Error != "" {
		return Document{}, errors.New(doc.Error)
	}
	return doc, nil
}

func read(data []byte) (doc Document, err error) {
	defer func() {
		if recover() != nil {
			doc = Document{}
			err = errors.New("PDF rusak atau formatnya belum didukung. Coba ekspor ulang PDF.")
		}
	}()
	if len(data) > MaxBytes {
		return doc, errors.New("Ukuran PDF maksimal 5 MB.")
	}
	r, err := pdf.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return doc, errors.New("PDF rusak atau dilindungi password. Gunakan PDF yang dapat dibuka tanpa password.")
	}
	doc.TotalPages = r.NumPage()
	doc.Pages = []Page{}
	doc.UnreadablePages = []int{}
	if doc.TotalPages < 1 || doc.TotalPages > MaxPages {
		return doc, fmt.Errorf("Gunakan PDF berisi 1 sampai %d halaman.", MaxPages)
	}
	chars := 0
	for n := 1; n <= doc.TotalPages; n++ {
		p := r.Page(n)
		text, e := p.GetPlainText(nil)
		if e != nil {
			return doc, fmt.Errorf("Halaman %d gagal dibaca. Coba ekspor ulang PDF.", n)
		}
		text = strings.TrimSpace(strings.Map(func(r rune) rune {
			if unicode.IsControl(r) && r != '\n' && r != '\t' {
				return -1
			}
			return r
		}, text))
		letters := 0
		for _, r := range text {
			if unicode.IsLetter(r) {
				letters++
			}
		}
		if letters < 8 {
			doc.UnreadablePages = append(doc.UnreadablePages, n)
			continue
		}
		chars += len([]rune(text))
		if chars > maxChars {
			return doc, errors.New("Isi PDF melebihi 120.000 karakter. Bagi menjadi beberapa PDF.")
		}
		doc.Pages = append(doc.Pages, Page{Number: n, Text: text})
	}
	if len(doc.Pages) == 0 {
		return doc, errors.New("PDF tidak memiliki teks yang bisa dibaca, kemungkinan hasil scan. Ekspor sebagai PDF dengan teks atau gunakan OCR terlebih dahulu.")
	}
	return doc, nil
}

// Chunks preserves every rune and paragraph; facts are never summarized by a model.
func Chunks(text string) []string {
	var out []string
	runes := []rune(text)
	for len(runes) > 6000 {
		n := 6000
		for i := 5999; i > 3000; i-- {
			if unicode.IsSpace(runes[i]) {
				n = i + 1
				break
			}
		}
		out = append(out, strings.TrimSpace(string(runes[:n])))
		runes = runes[n:]
	}
	if rest := strings.TrimSpace(string(runes)); rest != "" {
		out = append(out, rest)
	}
	return out
}
