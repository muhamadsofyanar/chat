package customermedia

import (
	"archive/zip"
	"bytes"
	"context"
	"strings"
	"testing"

	"github.com/xuri/excelize/v2"
)

func TestCustomerDocumentsKeepExactValues(t *testing.T) {
	ctx := context.Background()
	for _, file := range []string{"catatan.txt", "catatan.md", "pesanan.csv", "pesanan.json"} {
		doc, err := ReadDocument(ctx, []byte("Nama,Email,Jumlah\nRina,rina@example.test,3"), file, "application/octet-stream")
		if err != nil || !strings.Contains(doc.Text, "rina@example.test,3") {
			t.Fatal(file, doc, err)
		}
	}
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	f, _ := z.Create("word/document.xml")
	f.Write([]byte(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Pengiriman ke Rina</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Jumlah 3</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Model biru</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`))
	z.Close()
	doc, err := ReadDocument(ctx, buf.Bytes(), "pesanan.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
	if err != nil || !strings.Contains(doc.Text, "Jumlah 3") || !strings.Contains(doc.Text, "Model biru") {
		t.Fatal(doc, err)
	}
	x := excelize.NewFile()
	defer x.Close()
	x.SetCellValue("Sheet1", "A1", "Email")
	x.SetCellValue("Sheet1", "B1", "Jumlah")
	x.SetCellValue("Sheet1", "A2", "rina@example.test")
	x.SetCellValue("Sheet1", "B2", 3)
	xlsx, err := x.WriteToBuffer()
	if err != nil {
		t.Fatal(err)
	}
	doc, err = ReadDocument(ctx, xlsx.Bytes(), "pesanan.xlsx", "application/octet-stream")
	if err != nil || !strings.Contains(doc.Text, `"rina@example.test","3"`) {
		t.Fatal(doc, err)
	}
}

func TestCustomerDocumentsRejectUnboundedOrUnreadableInput(t *testing.T) {
	for _, tc := range []struct {
		data []byte
		name string
	}{
		{[]byte("<binary>\x00"), "sample.txt"}, {[]byte("broken zip"), "sample.docx"}, {[]byte("broken zip"), "sample.xlsx"},
		{[]byte("content"), "sample.exe"}, {bytes.Repeat([]byte{'a'}, MaxDocumentBytes+1), "sample.txt"},
		{[]byte(strings.Repeat("a", MaxTextRunes+1)), "sample.txt"},
	} {
		if _, err := ReadDocument(context.Background(), tc.data, tc.name, "application/octet-stream"); err == nil {
			t.Fatal("accepted unreadable input", tc.name)
		}
	}
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	f, _ := z.Create("word/document.xml")
	f.Write(bytes.Repeat([]byte{'x'}, 11<<20))
	z.Close()
	if _, err := ReadDocument(context.Background(), b.Bytes(), "big.docx", ""); err == nil {
		t.Fatal("decompression limit bypassed")
	}
}
