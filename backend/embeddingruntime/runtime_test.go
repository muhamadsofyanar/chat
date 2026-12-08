package embeddingruntime

import (
	"bytes"
	"context"
	"encoding/json"
	"math"
	"net/http"
	"os"
	"testing"
	"time"
)

func TestLocalEmbeddingGemma(t *testing.T) {
	if os.Getenv("CHATLOOP_RUN_LOCAL_EMBEDDING") != "1" {
		t.Skip("opt-in model download and local CPU inference")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
	defer cancel()
	type connection struct{ url, token string }
	connected := make(chan connection, 1)
	done := make(chan struct{})
	go func() {
		defer close(done)
		Run(ctx, func(url, token string) { connected <- connection{url, token} }, func() {})
	}()
	t.Cleanup(func() {
		cancel()
		select {
		case <-done:
		case <-time.After(5 * time.Second):
			t.Error("worker did not stop")
		}
	})
	var target connection
	select {
	case target = <-connected:
	case <-ctx.Done():
		t.Fatalf("model startup: %s", Status().Message)
	}
	embedText := func(input string, authorized bool) []float64 {
		t.Helper()
		body, _ := json.Marshal(map[string]any{"model": Model, "input": []string{input}, "dimensions": 768})
		req, _ := http.NewRequestWithContext(ctx, http.MethodPost, target.url+"/embeddings", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if authorized {
			req.Header.Set("Authorization", "Bearer "+target.token)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		if !authorized {
			if resp.StatusCode != 401 {
				t.Fatal("unauthenticated embedding request accepted")
			}
			return nil
		}
		if resp.StatusCode != 200 {
			t.Fatalf("embedding status %d", resp.StatusCode)
		}
		var result struct {
			Data []struct{ Embedding []float64 }
		}
		if err = json.NewDecoder(resp.Body).Decode(&result); err != nil {
			t.Fatal(err)
		}
		if len(result.Data) != 1 || len(result.Data[0].Embedding) != 768 {
			t.Fatal("wrong embedding dimensions")
		}
		vector := result.Data[0].Embedding
		var norm float64
		for _, v := range vector {
			if math.IsNaN(v) || math.IsInf(v, 0) {
				t.Fatal("non-finite embedding")
			}
			norm += v * v
		}
		if math.Abs(norm-1) > 0.001 {
			t.Fatalf("vector norm=%f", norm)
		}
		return vector
	}
	embedText("Unauthorized fixture", false)
	query := embedText("task: search result | query: Kapan pesanan dikirim ke pelanggan?", true)
	shipping := embedText("title: none | text: Pesanan dikirim melalui kurir setiap hari Senin sampai Jumat setelah pembayaran diterima.", true)
	hours := embedText("title: none | text: Toko tutup pada hari Minggu. Layanan konsultasi tersedia pukul delapan sampai lima sore.", true)
	score := func(a, b []float64) float64 {
		var sum float64
		for i := range a {
			sum += a[i] * b[i]
		}
		return sum
	}
	if score(query, shipping) <= score(query, hours) {
		t.Fatal("Indonesian retrieval ranked an unrelated document first")
	}
	t.Logf("model=%s dimensions=768 normalized=true relevant=%.3f unrelated=%.3f", Model, score(query, shipping), score(query, hours))
}
