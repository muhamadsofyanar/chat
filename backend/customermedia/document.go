// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package customermedia

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime/debug"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/xuri/excelize/v2"
	"wa-assistant/backend/knowledgepdf"
	"wa-assistant/backend/processutil"
)

const MaxDocumentBytes = 5 << 20
const MaxTextRunes = 60000
const documentWorkerArg = "--chatloop-read-customer-document"

type Document struct {
	Text  string `json:"text"`
	Note  string `json:"note,omitempty"`
	Error string `json:"error,omitempty"`
}

var documentSlots = make(chan struct{}, 2)

func init() {
	if len(os.Args) != 3 || os.Args[1] != documentWorkerArg {
		return
	}
	debug.SetMemoryLimit(128 << 20)
	debug.SetMaxStack(2 << 20)
	data, err := io.ReadAll(io.LimitReader(os.Stdin, MaxDocumentBytes+1))
	var doc Document
	if err == nil {
		doc, err = readDocument(data, os.Args[2])
	}
	if err != nil {
		doc = Document{Error: err.Error()}
	}
	_ = json.NewEncoder(os.Stdout).Encode(doc)
	os.Exit(0)
}

// ReadDocument runs untrusted ZIP/XML parsers in a disposable process.
func ReadDocument(ctx context.Context, data []byte, fileName, mime string) (Document, error) {
	if len(data) == 0 || len(data) > MaxDocumentBytes {
		return Document{}, errors.New("Gunakan dokumen berukuran maksimal 5 MB.")
	}
	ext := strings.ToLower(filepath.Ext(fileName))
	if bytes.HasPrefix(data, []byte("%PDF-")) || strings.EqualFold(strings.Split(mime, ";")[0], "application/pdf") {
		doc, err := knowledgepdf.Extract(ctx, data)
		if err != nil {
			return Document{}, err
		}
		var out strings.Builder
		for _, page := range doc.Pages {
			fmt.Fprintf(&out, "[Halaman %d]\n%s\n\n", page.Number, page.Text)
		}
		note := ""
		if len(doc.UnreadablePages) > 0 {
			note = fmt.Sprintf("Hanya teks terbaca; halaman %v berupa scan atau belum terbaca.", doc.UnreadablePages)
		}
		return boundedDocument(Document{Text: out.String(), Note: note})
	}
	switch ext {
	case ".txt", ".md", ".csv", ".json", ".docx", ".xlsx":
	default:
		return Document{}, errors.New("Format belum didukung. Kirim PDF dengan teks, DOCX, XLSX, CSV, atau TXT.")
	}
	select {
	case documentSlots <- struct{}{}:
		defer func() { <-documentSlots }()
	default:
		return Document{}, errors.New("Pembaca dokumen sedang sibuk. Coba lagi sebentar.")
	}
	exe, err := os.Executable()
	if err != nil {
		return Document{}, errors.New("Pembaca dokumen belum tersedia.")
	}
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	cmd := processutil.CommandContext(ctx, exe, documentWorkerArg, ext)
	cmd.Stdin = bytes.NewReader(data)
	var out cappedOutput
	out.max = 1 << 20
	cmd.Stdout = &out
	if cmd.Run() != nil {
		return Document{}, errors.New("Dokumen belum bisa dibaca. Coba ekspor ulang atau bagi menjadi file lebih kecil.")
	}
	var doc Document
	if json.Unmarshal(out.Bytes(), &doc) != nil {
		return Document{}, errors.New("Hasil pembacaan dokumen tidak valid.")
	}
	if doc.Error != "" {
		return Document{}, errors.New(doc.Error)
	}
	return boundedDocument(doc)
}

func boundedDocument(doc Document) (Document, error) {
	doc.Text = strings.TrimSpace(strings.Map(func(r rune) rune {
		if unicode.IsControl(r) && r != '\n' && r != '\t' {
			return -1
		}
		return r
	}, doc.Text))
	if doc.Text == "" {
		return Document{}, errors.New("Tidak ada teks yang bisa dibaca dari dokumen ini.")
	}
	if len([]rune(doc.Text)) > MaxTextRunes {
		return Document{}, errors.New("Isi dokumen terlalu panjang. Bagi menjadi beberapa file yang lebih kecil.")
	}
	return doc, nil
}

func checkedZIP(data []byte) (*zip.Reader, error) {
	r, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(r.File) > 2048 {
		return nil, errors.New("Dokumen Office rusak atau terlalu besar setelah dibuka.")
	}
	var total uint64
	for _, f := range r.File {
		// Compare unsigned sizes before passing to readers that use int64.
		if f.UncompressedSize64 > 10<<20 || total > (32<<20)-f.UncompressedSize64 {
			return nil, errors.New("Isi dokumen Office terlalu besar. Bagi file terlebih dahulu.")
		}
		total += f.UncompressedSize64
	}
	return r, nil
}

func readDocument(data []byte, ext string) (doc Document, err error) {
	defer func() {
		if recover() != nil {
			doc = Document{}
			err = errors.New("Dokumen rusak atau formatnya belum didukung.")
		}
	}()
	if len(data) == 0 || len(data) > MaxDocumentBytes {
		return Document{}, errors.New("Ukuran dokumen maksimal 5 MB.")
	}
	if ext != ".docx" && ext != ".xlsx" {
		if !utf8.Valid(data) || bytes.Contains(data, []byte{0}) {
			return Document{}, errors.New("Teks harus berformat UTF-8. Ekspor ulang sebagai TXT atau CSV UTF-8.")
		}
		return boundedDocument(Document{Text: strings.TrimPrefix(string(data), "\ufeff")})
	}
	r, err := checkedZIP(data)
	if err != nil {
		return Document{}, err
	}
	if ext == ".docx" {
		var main *zip.File
		for _, f := range r.File {
			if f.Name == "word/document.xml" {
				main = f
				break
			}
		}
		if main == nil {
			return Document{}, errors.New("File ini bukan DOCX yang valid.")
		}
		f, err := main.Open()
		if err != nil {
			return Document{}, errors.New("DOCX rusak.")
		}
		defer f.Close()
		decoder := xml.NewDecoder(io.LimitReader(f, 10<<20))
		var out strings.Builder
		for {
			token, err := decoder.Token()
			if err == io.EOF {
				break
			}
			if err != nil {
				return Document{}, errors.New("Isi DOCX belum bisa dibaca.")
			}
			switch t := token.(type) {
			case xml.StartElement:
				if t.Name.Local == "t" {
					var value string
					if decoder.DecodeElement(&value, &t) != nil {
						return Document{}, errors.New("Teks DOCX tidak valid.")
					}
					out.WriteString(value)
				}
				if t.Name.Local == "tab" {
					out.WriteByte('\t')
				}
				if t.Name.Local == "br" {
					out.WriteByte('\n')
				}
			case xml.EndElement:
				if t.Name.Local == "p" || t.Name.Local == "tr" {
					out.WriteByte('\n')
				}
				if t.Name.Local == "tc" {
					out.WriteByte('\t')
				}
			}
			if out.Len() > 4*MaxTextRunes {
				return Document{}, errors.New("Isi DOCX terlalu panjang.")
			}
		}
		return boundedDocument(Document{Text: out.String(), Note: "Teks dan tabel utama; gambar dan komentar DOCX belum dibaca."})
	}
	f, err := excelize.OpenReader(bytes.NewReader(data), excelize.Options{UnzipSizeLimit: 32 << 20, UnzipXMLSizeLimit: 10 << 20})
	if err != nil {
		return Document{}, errors.New("XLSX rusak atau dilindungi password.")
	}
	defer f.Close()
	if len(f.GetSheetList()) > 20 {
		return Document{}, errors.New("Gunakan XLSX dengan maksimal 20 sheet.")
	}
	var out strings.Builder
	totalRows := 0
	for _, sheet := range f.GetSheetList() {
		fmt.Fprintf(&out, "[Sheet: %s]\n", sheet)
		rows, err := f.Rows(sheet)
		if err != nil {
			return Document{}, errors.New("Sheet XLSX tidak dapat dibaca.")
		}
		rowNumber := 0
		for rows.Next() {
			rowNumber++
			totalRows++
			if totalRows > 5000 {
				rows.Close()
				return Document{}, errors.New("XLSX terlalu banyak baris. Bagi menjadi beberapa file.")
			}
			cols, err := rows.Columns()
			if err != nil || len(cols) > 100 {
				rows.Close()
				return Document{}, errors.New("Baris XLSX rusak atau melebihi 100 kolom.")
			}
			encoded, _ := json.Marshal(cols)
			fmt.Fprintf(&out, "%d: %s\n", rowNumber, encoded)
			if out.Len() > 4*MaxTextRunes {
				rows.Close()
				return Document{}, errors.New("Isi XLSX terlalu panjang.")
			}
		}
		if err := rows.Error(); err != nil {
			rows.Close()
			return Document{}, errors.New("Sheet XLSX belum terbaca utuh.")
		}
		rows.Close()
	}
	return boundedDocument(Document{Text: out.String(), Note: "Nilai sel tersimpan; rumus tidak dihitung ulang, gambar dan grafik belum dibaca."})
}

type cappedOutput struct {
	bytes.Buffer
	max int
}

func (b *cappedOutput) Write(p []byte) (int, error) {
	if b.Len()+len(p) > b.max {
		return 0, errors.New("output too large")
	}
	return b.Buffer.Write(p)
}
