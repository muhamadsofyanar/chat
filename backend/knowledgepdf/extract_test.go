package knowledgepdf

import (
	"context"
	"os"
	"strings"
	"testing"
)

func TestExtractInIsolatedProcess(t *testing.T) {
	for _, tc := range []struct {
		name              string
		pages, unreadable int
		fail              bool
	}{
		{"business.pdf", 3, 0, false}, {"mixed.pdf", 1, 1, false}, {"scan.pdf", 0, 0, true}, {"protected.pdf", 0, 0, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			data, err := os.ReadFile("testdata/" + tc.name)
			if err != nil {
				t.Fatal(err)
			}
			doc, err := Extract(context.Background(), data)
			if tc.fail {
				if err == nil {
					t.Fatal("unreadable document accepted")
				}
				return
			}
			if err != nil || len(doc.Pages) != tc.pages || len(doc.UnreadablePages) != tc.unreadable {
				t.Fatalf("wrong extraction: %+v, %v", doc, err)
			}
			if !strings.Contains(doc.Pages[0].Text, "Rp149.000") || !strings.Contains(doc.Pages[0].Text, "Rp249.000") {
				t.Fatal("prices lost")
			}
			if doc.Pages[0].Number != 1 {
				t.Fatal("wrong page provenance")
			}
		})
	}
}

func TestPDFRejectsInvalidAndOversizedInput(t *testing.T) {
	for _, data := range [][]byte{[]byte("not pdf"), []byte("%PDF-1.7\nbroken"), []byte("%PDF-" + strings.Repeat("x", MaxBytes))} {
		if _, err := Extract(context.Background(), data); err == nil {
			t.Fatal("invalid PDF accepted")
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := Extract(ctx, []byte("%PDF-1.7\nbroken")); err == nil {
		t.Fatal("cancellation ignored")
	}
}

func TestPDFChunksPreserveLongUnicodeContent(t *testing.T) {
	input := strings.Repeat("Rp149.000 — rincian produk. ", 900)
	chunks := Chunks(input)
	if len(chunks) < 2 {
		t.Fatal("large page not divided")
	}
	if strings.Join(strings.Fields(strings.Join(chunks, " ")), " ") != strings.Join(strings.Fields(input), " ") {
		t.Fatal("content lost while splitting")
	}
	for _, chunk := range chunks {
		if len([]rune(chunk)) > 6000 {
			t.Fatal("chunk exceeds review/retrieval limit")
		}
	}
}
