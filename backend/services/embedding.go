// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"

	"wa-assistant/backend/database"
	"wa-assistant/backend/embeddingruntime"
	"wa-assistant/backend/models"

	openai "github.com/sashabaranov/go-openai"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// KBItem = satu knowledge dengan vektor embedding yang sudah di-parse (siap pakai).
type KBItem struct {
	K   models.Knowledge
	Vec []float32
}

// Cache knowledge per-agent di memori: hindari query DB + unmarshal JSON tiap pesan masuk.
var (
	kbCache   = map[uint][]KBItem{}
	kbDirty   = map[uint]bool{}
	kbVersion = map[uint]uint64{}
	kbMu      sync.RWMutex
)

// InvalidateKB menandai cache knowledge sebuah agent perlu dimuat ulang (dipanggil saat ada perubahan).
func InvalidateKB(agentID uint) {
	kbMu.Lock()
	kbDirty[agentID] = true
	kbVersion[agentID]++
	kbMu.Unlock()
}

// KnowledgeFor mengembalikan knowledge agent dari cache memori (embedding sudah di-parse).
// DB hanya di-query saat pertama kali atau setelah ada perubahan (create/update/delete).
func KnowledgeFor(agentID uint) []KBItem { return KnowledgeForContext(context.Background(), agentID) }

// Legacy convenience API. Agentic callers use LoadKnowledgeForContext so a
// failed read cannot be mistaken for a successful search with no matches.
func KnowledgeForContext(ctx context.Context, agentID uint) []KBItem {
	items, _ := LoadKnowledgeForContext(ctx, agentID)
	return items
}

func LoadKnowledgeForContext(ctx context.Context, agentID uint) ([]KBItem, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if agentID == 0 || database.DB == nil {
		return nil, errKnowledgeUnavailable
	}
	kbMu.RLock()
	items, ok := kbCache[agentID]
	dirty := kbDirty[agentID]
	version := kbVersion[agentID]
	kbMu.RUnlock()
	if ok && !dirty {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		return effectiveKnowledgeItems(items, time.Now()), nil
	}

	var rows []models.Knowledge
	query := database.DB.WithContext(ctx).Where("agent_id = ? AND active = ? AND review_status = ?", agentID, true, "published")
	keywordsOnly := keywordOnlyMode()
	if keywordsOnly {
		query = query.Omit("Embedding")
	}
	if err := query.Find(&rows).Error; err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, errKnowledgeUnavailable // Raw SQL/driver errors must not become model context.
	}
	items = make([]KBItem, 0, len(rows))
	if err := ResolveKnowledgeSubjects(database.DB.WithContext(ctx), agentID, rows); err != nil {
		return nil, errKnowledgeUnavailable
	}
	for _, r := range rows {
		var vec []float32
		if r.Embedding != "" {
			_ = json.Unmarshal([]byte(r.Embedding), &vec)
		}
		r.Embedding = "" // hemat memori: vektor sudah disimpan terpisah di Vec
		items = append(items, KBItem{K: r, Vec: vec})
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	kbMu.Lock()
	if kbVersion[agentID] != version {
		kbMu.Unlock()
		return nil, errKnowledgeChanged
	} // publication won the race; never cache stale facts
	if keywordsOnly == keywordOnlyMode() {
		kbCache[agentID] = items
		kbDirty[agentID] = false
	}
	kbMu.Unlock()
	return effectiveKnowledgeItems(items, time.Now()), nil
}

// effectiveKnowledgeItems difilter setiap retrieval (bukan hanya saat cache
// dimuat) agar knowledge otomatis mulai/berhenti berlaku tepat waktu.
func effectiveKnowledgeItems(items []KBItem, now time.Time) []KBItem {
	out := make([]KBItem, 0, len(items))
	for _, item := range items {
		if item.K.ReviewStatus != "" && item.K.ReviewStatus != "published" {
			continue
		}
		if item.K.EffectiveFrom != nil && item.K.EffectiveFrom.After(now) {
			continue
		}
		if item.K.EffectiveUntil != nil && item.K.EffectiveUntil.Before(now) {
			continue
		}
		out = append(out, item)
	}
	return out
}

var (
	embClient      *openai.Client
	embModel       string
	embDims        int
	embEnabled     bool
	embMu          sync.RWMutex
	embRuntime     *embeddingruntime.OnDemand
	backfillOnWake bool
	wakingForIndex bool
)

const defaultEmbeddingModel = embeddingruntime.Model

var localEmbeddingSlot = make(chan struct{}, 1)

// Reserve the model signature even while its worker is asleep.
func InitEmbedding() {
	embMu.Lock()
	embClient, embModel, embDims, embEnabled = nil, defaultEmbeddingModel, 768, false
	embMu.Unlock()
}

func EmbeddingRuntimeStatus() embeddingruntime.Info {
	info := embeddingruntime.Status()
	if keywordOnlyMode() {
		info.State, info.Message = "disabled", "Pencarian menggunakan kata kunci."
	}
	return info
}

func StartEmbeddingRuntime(ctx context.Context) {
	enabled := database.DB == nil || apiConfigFromDB("embedding_enabled", "", "true") != "false"
	embMu.Lock()
	defer embMu.Unlock()
	if embRuntime != nil {
		return
	}
	backfillOnWake = true
	embRuntime = embeddingruntime.NewOnDemand(ctx, func() {
		embMu.Lock()
		pending := backfillOnWake && embRuntime.Enabled()
		backfillOnWake = false
		embMu.Unlock()
		if pending && database.DB != nil {
			Go("BackfillLocalEmbeddings", BackfillEmbeddings)
		}
	})
	embRuntime.SetEnabled(enabled)
}

func keywordOnlyMode() bool {
	runtime := localEmbeddingRuntime()
	return runtime != nil && !runtime.Enabled()
}

// Apply only after the database commit. Changing search mode never deletes
// stored vectors. Drop parsed vectors on opt-out and reload on the next opt-in.
func SetEmbeddingEnabled(enabled bool) {
	embMu.Lock()
	if embRuntime == nil || embRuntime.Enabled() == enabled {
		embMu.Unlock()
		return
	}
	embRuntime.SetEnabled(enabled)
	backfillOnWake = enabled
	embMu.Unlock()

	kbMu.Lock()
	clear(kbCache)
	kbMu.Unlock()
	productMu.Lock()
	clear(productCache)
	productMu.Unlock()
}

// Enabled describes search capability. Reading settings or index counts must
// never wake a worker; the status endpoint reports its actual lifecycle state.
func EmbeddingEnabled() bool {
	embMu.RLock()
	defer embMu.RUnlock()
	if embRuntime != nil {
		return embRuntime.Enabled()
	}
	return embEnabled
}

func localEmbeddingRuntime() *embeddingruntime.OnDemand {
	embMu.RLock()
	defer embMu.RUnlock()
	return embRuntime
}

// Publishing a batch stays responsive during installation. One warmup lets
// the backfill pick up all committed documents and products when the model is ready.
func deferColdIndex() bool {
	embMu.Lock()
	defer embMu.Unlock()
	runtime := embRuntime
	if runtime != nil && !runtime.Enabled() {
		return true
	}
	if runtime == nil || embeddingruntime.Status().State == "ready" {
		return false
	}
	backfillOnWake = true
	if !wakingForIndex {
		wakingForIndex = true
		Go("WarmEmbeddingIndex", func() {
			_, release, err := runtime.Acquire(context.Background())
			if err == nil {
				release()
			}
			embMu.Lock()
			wakingForIndex = false
			embMu.Unlock()
		})
	}
	return true
}

// embSignature mengidentifikasi konfigurasi embedding aktif (model + dimensi). Disimpan
// bersama tiap vektor agar perubahan model/dimensi terdeteksi & knowledge di-embed ulang
// otomatis — mencegah retrieval "mati senyap" karena dimensi vektor tak cocok.
func embSignature() string {
	embMu.RLock()
	model, dims := embModel, embDims
	embMu.RUnlock()
	return embeddingSignature(model, dims)
}

func embeddingSignature(model string, dims int) string {
	if model == defaultEmbeddingModel && dims == 768 {
		return embeddingruntime.Signature
	}
	if dims > 0 {
		return fmt.Sprintf("%s:%d", model, dims)
	}
	return model
}

// Equal dimensions alone do not make vectors from different models comparable.
// Unknown legacy signatures retain keyword retrieval until they are re-indexed.
func embeddingMatchesSignature(stored, query string, vector, queryVector []float32) bool {
	return stored != "" && stored == query && len(queryVector) > 0 && len(vector) == len(queryVector)
}

// Embed menghitung vektor embedding untuk satu teks.
func Embed(text string) ([]float32, error) { return EmbedContext(context.Background(), text) }

func EmbedContext(ctx context.Context, text string) ([]float32, error) {
	vec, _, err := embedContextWithSignature(ctx, text)
	return vec, err
}

// Return the configuration used by this request, including when an admin changes
// the active model while the request is in flight. Never label an old vector with
// the new model or compare it with that model's vectors.
func embedContextWithSignature(ctx context.Context, text string) ([]float32, string, error) {
	return embedForTaskWithSignature(ctx, text, false)
}

// One search can rank both products and FAQs. Compute its query vector lazily
// and share it only within that request, never between customers or agents.
type retrievalQuery struct {
	text      string
	once      sync.Once
	vector    []float32
	signature string
	err       error
}

func (q *retrievalQuery) embedding(ctx context.Context) ([]float32, string, error) {
	q.once.Do(func() {
		q.vector, q.signature, q.err = embedContextWithSignature(ctx, q.text)
	})
	return q.vector, q.signature, q.err
}

func embedForTaskWithSignature(ctx context.Context, text string, document bool) ([]float32, string, error) {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	embMu.RLock()
	client, model, dims, enabled, runtime := embClient, embModel, embDims, embEnabled, embRuntime
	embMu.RUnlock()
	if runtime != nil {
		endpoint, release, err := runtime.Acquire(ctx)
		if err != nil {
			return nil, "", err
		}
		defer release()
		cfg := openai.DefaultConfig(endpoint.Token)
		cfg.BaseURL = endpoint.BaseURL
		client = openai.NewClientWithConfig(cfg)
	} else if !enabled || client == nil {
		return nil, "", fmt.Errorf("EmbeddingGemma 2 lokal belum siap")
	}
	if model == defaultEmbeddingModel {
		select {
		case localEmbeddingSlot <- struct{}{}:
			defer func() { <-localEmbeddingSlot }()
		case <-ctx.Done():
			return nil, "", ctx.Err()
		}
		if document {
			text = "title: none | text: " + text
		} else {
			text = "task: search result | query: " + text
		}
	}
	req := openai.EmbeddingRequest{
		Input: []string{text},
		Model: openai.EmbeddingModel(model),
	}
	if dims > 0 {
		req.Dimensions = dims
	}
	resp, err := client.CreateEmbeddings(ctx, req)
	if err != nil {
		return nil, "", err
	}
	if len(resp.Data) != 1 || len(resp.Data[0].Embedding) == 0 {
		return nil, "", fmt.Errorf("embedding kosong")
	}
	var norm float64
	for _, value := range resp.Data[0].Embedding {
		if math.IsNaN(float64(value)) || math.IsInf(float64(value), 0) {
			return nil, "", fmt.Errorf("vektor embedding tidak valid")
		}
		norm += float64(value) * float64(value)
	}
	if norm == 0 || (dims > 0 && len(resp.Data[0].Embedding) != dims) {
		return nil, "", fmt.Errorf("dimensi atau nilai embedding tidak valid")
	}
	return resp.Data[0].Embedding, embeddingSignature(model, dims), nil
}

// EmbeddingModelInfo preserves the read-only catalog contract for older clients.
type EmbeddingModelInfo struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	ContextLength int    `json:"context_length,omitempty"`
}

// LocalEmbeddingModels reports the bundled model without requiring an API key.
func LocalEmbeddingModels() []EmbeddingModelInfo {
	return []EmbeddingModelInfo{{ID: defaultEmbeddingModel, Name: "Google EmbeddingGemma 2 (lokal)", ContextLength: 8192}}
}

// cosineSim menghitung kemiripan kosinus dua vektor (-1..1).
func cosineSim(a, b []float32) float32 {
	if len(a) != len(b) || len(a) == 0 {
		return 0
	}
	var dot, na, nb float64
	for i := range a {
		dot += float64(a[i]) * float64(b[i])
		na += float64(a[i]) * float64(a[i])
		nb += float64(b[i]) * float64(b[i])
	}
	if na == 0 || nb == 0 {
		return 0
	}
	return float32(dot / (math.Sqrt(na) * math.Sqrt(nb)))
}

func knowledgeText(k *models.Knowledge) string {
	text := k.Question + "\n" + k.Answer + "\n" + k.Tags
	if scope := documentScope(k.Scope); scope != "" {
		text = "Cakupan: " + scope + "\n" + text
	}
	if subject, _ := knowledgeSubject(*k); subject != "" {
		u, _ := url.Parse(subject)
		label := u.Path[strings.LastIndex(u.Path, "/")+1:]
		label = strings.Join(strings.Fields(strings.NewReplacer("-", " ", "_", " ").Replace(label)), " ")
		// Generic FAQs such as "Berapa harga produk ini?" need the same product
		// context as the query. Metadata identifies the product, never its facts.
		text = "Produk: " + label + "\n" + text
	}
	return text
}

func documentScope(scope string) string {
	scope = strings.TrimSpace(scope)
	if strings.EqualFold(scope, "general") {
		return ""
	}
	return scope
}

// Version the document format and resolved product identity independently from
// the provider model. Old context-free vectors must be rebuilt, even when their
// dimensions match. The fixed-length signature fits the existing DB column.
func knowledgeEmbeddingSignature(k models.Knowledge, modelSignature string) string {
	subject, _ := knowledgeSubject(k)
	if scope := documentScope(k.Scope); scope != "" && modelSignature != "" {
		digest := sha256.Sum256([]byte(modelSignature + "\x00" + subject + "\x00" + scope))
		return fmt.Sprintf("kb-scope-v1:%x", digest[:16])
	}
	if subject != "" && modelSignature != "" {
		digest := sha256.Sum256([]byte(modelSignature + "\x00" + subject))
		return fmt.Sprintf("kb-subject-v1:%x", digest[:16])
	}
	return modelSignature
}

// Database collations may ignore case, accents, or trailing spaces. Snapshot
// guards compare bytes so even those edits invalidate an in-flight index. The
// field names below come from internal literals and are quoted as identifiers;
// source text always stays in bound parameters.
func matchEmbeddingSnapshotText(db *gorm.DB, fields map[string]string) *gorm.DB {
	var castType string
	switch db.Dialector.Name() {
	case "mysql":
		castType = "BINARY"
	case "sqlite":
		castType = "BLOB"
	default:
		_ = db.AddError(fmt.Errorf("embedding snapshot comparison: unsupported database dialect %q", db.Dialector.Name()))
		return db
	}
	columns := make([]string, 0, len(fields))
	for column := range fields {
		columns = append(columns, column)
	}
	sort.Strings(columns)
	for _, column := range columns {
		db = db.Where("CAST(COALESCE(?, '') AS "+castType+") = CAST(? AS "+castType+")", clause.Column{Name: column}, fields[column])
	}
	return db
}

// IndexKnowledge menghitung embedding satu knowledge lalu menyimpannya ke kolom embedding.
func IndexKnowledge(k *models.Knowledge) {
	if k == nil || k.ID == 0 {
		return
	}
	snapshot := *k
	InvalidateKB(snapshot.AgentID) // isi knowledge berubah -> cache agent ini perlu di-refresh
	if !snapshot.Active || (snapshot.ReviewStatus != "" && snapshot.ReviewStatus != "published") || !EmbeddingEnabled() || deferColdIndex() {
		return
	}
	resolved := []models.Knowledge{snapshot}
	if err := ResolveKnowledgeSubjects(database.DB, snapshot.AgentID, resolved); err != nil {
		log.Printf("Embedding: konteks produk knowledge #%d belum bisa dibaca", snapshot.ID)
		return
	}
	snapshot = resolved[0]
	vec, signature, err := embedForTaskWithSignature(context.Background(), knowledgeText(&snapshot), true)
	if err != nil {
		log.Printf("Embedding: gagal embed knowledge #%d: %v", snapshot.ID, err)
		return
	}
	signature = knowledgeEmbeddingSignature(snapshot, signature)
	b, _ := json.Marshal(vec)
	// The provider request ran outside the database. Commit only if the input
	// and publication are still the same; timestamps alone miss some edits.
	result := matchEmbeddingSnapshotText(database.DB.Model(&snapshot).
		Where("agent_id = ? AND active = ? AND COALESCE(supersedes_id, 0) = ?", snapshot.AgentID, snapshot.Active, snapshot.SupersedesID), map[string]string{
		"review_status": snapshot.ReviewStatus, "question": snapshot.Question, "answer": snapshot.Answer, "tags": snapshot.Tags, "source_url": snapshot.SourceURL, "scope": snapshot.Scope,
	}).
		Updates(map[string]any{"embedding": string(b), "embedding_model": signature})
	InvalidateKB(snapshot.AgentID)
	if result.Error != nil {
		log.Printf("Embedding: gagal simpan embedding knowledge #%d: %v", snapshot.ID, result.Error)
		return
	}
	if result.RowsAffected == 0 {
		return // The source changed or was removed; discard this stale vector.
	}
	k.Embedding, k.EmbeddingModel, k.UpdatedAt = string(b), signature, snapshot.UpdatedAt
	k.SubjectURL = snapshot.SubjectURL
}

// Bound the first search's background work. Only the signature and presence
// of a vector matter here, not the full JSON vector for every published FAQ.
const embeddingBatchSize = 64

func BackfillEmbeddings() {
	if !EmbeddingEnabled() {
		return
	}
	sig := embSignature()
	var rows []models.Knowledge
	err := database.DB.Where("active = ? AND review_status = ?", true, "published").
		Select(`id, agent_id, supersedes_id, source_url, scope,
			CASE WHEN embedding IS NULL OR embedding = '' THEN '' ELSE embedding_model END AS embedding_model`).
		FindInBatches(&rows, embeddingBatchSize, func(_ *gorm.DB, _ int) error {
			byAgent := map[uint][]models.Knowledge{}
			for _, row := range rows {
				byAgent[row.AgentID] = append(byAgent[row.AgentID], row)
			}
			var stale []uint
			for agentID, scoped := range byAgent {
				if !EmbeddingEnabled() {
					return context.Canceled
				}
				if err := ResolveKnowledgeSubjects(database.DB, agentID, scoped); err != nil {
					log.Printf("Embedding: konteks asisten #%d belum bisa dibaca", agentID)
					continue
				}
				for _, item := range scoped {
					if item.EmbeddingModel != knowledgeEmbeddingSignature(item, sig) {
						stale = append(stale, item.ID)
					}
				}
			}
			if len(stale) == 0 {
				return nil
			}
			// Fetch answer text only for entries that need it. Recheck publication
			// before indexing and keep the usual snapshot checks on writes.
			var pending []models.Knowledge
			if err := database.DB.Select("id", "agent_id", "active", "review_status", "supersedes_id", "question", "answer", "tags", "source_url", "scope").
				Where("id IN ? AND active = ? AND review_status = ?", stale, true, "published").Find(&pending).Error; err != nil {
				return err
			}
			for i := range pending {
				if !EmbeddingEnabled() {
					return context.Canceled
				}
				IndexKnowledge(&pending[i])
			}
			return nil
		}).Error
	if err != nil {
		if err != context.Canceled {
			log.Print("Embedding: pengetahuan belum bisa dibaca untuk pembaruan indeks")
		}
		return
	}
	BackfillProductEmbeddings()
}

// ProductItem = satu produk dengan vektor embedding ter-parse untuk hybrid retrieval katalog.
type ProductItem struct {
	P   models.Product
	Vec []float32
}

var (
	productCache   = map[uint][]ProductItem{}
	productDirty   = map[uint]bool{}
	productVersion = map[uint]uint64{}
	productMu      sync.RWMutex
)

// InvalidateProducts menandai cache produk agent perlu dimuat ulang.
func InvalidateProducts(agentID uint) {
	productMu.Lock()
	productDirty[agentID] = true
	productVersion[agentID]++
	productMu.Unlock()
}

// ProductsFor mengembalikan katalog agent dari cache memori (embedding sudah di-parse).
func ProductsFor(agentID uint) []ProductItem {
	productMu.RLock()
	items, ok := productCache[agentID]
	dirty := productDirty[agentID]
	version := productVersion[agentID]
	productMu.RUnlock()
	if ok && !dirty {
		return items
	}

	var rows []models.Product
	query := database.DB.Where("agent_id = ?", agentID).Order("id desc").Limit(200)
	keywordsOnly := keywordOnlyMode()
	if keywordsOnly {
		query = query.Omit("Embedding")
	}
	if err := query.Find(&rows).Error; err != nil {
		return nil // A failed read is not an empty catalog and must not be cached.
	}
	items = make([]ProductItem, 0, len(rows))
	for _, r := range rows {
		var vec []float32
		if r.Embedding != "" {
			_ = json.Unmarshal([]byte(r.Embedding), &vec)
		}
		r.Embedding = ""
		items = append(items, ProductItem{P: r, Vec: vec})
	}
	productMu.Lock()
	if productVersion[agentID] != version {
		productMu.Unlock()
		return nil // A product update won the race; the next read loads it again.
	}
	if keywordsOnly == keywordOnlyMode() {
		productCache[agentID] = items
		productDirty[agentID] = false
	}
	productMu.Unlock()
	return items
}

func productEmbedText(p *models.Product) string {
	parts := []string{
		strings.TrimSpace(p.Name),
		strings.TrimSpace(p.ProductType),
		strings.TrimSpace(p.Price),
		strings.TrimSpace(p.Description),
		productDetailsText(p.DetailsJSON),
		strings.TrimSpace(p.Knowledge),
	}
	var b strings.Builder
	for _, part := range parts {
		if part == "" {
			continue
		}
		if b.Len() > 0 {
			b.WriteByte('\n')
		}
		b.WriteString(part)
	}
	return b.String()
}

// IndexProduct menghitung embedding satu produk lalu menyimpannya ke DB + invalidate cache.
func IndexProduct(p *models.Product) {
	if p == nil || p.ID == 0 {
		return
	}
	snapshot := *p
	InvalidateProducts(snapshot.AgentID)
	if !EmbeddingEnabled() {
		return
	}
	text := productEmbedText(&snapshot)
	if strings.TrimSpace(text) == "" || deferColdIndex() {
		return
	}
	vec, signature, err := embedForTaskWithSignature(context.Background(), text, true)
	if err != nil {
		log.Printf("Embedding: gagal embed produk #%d: %v", snapshot.ID, err)
		return
	}
	b, _ := json.Marshal(vec)
	result := matchEmbeddingSnapshotText(database.DB.Model(&snapshot).
		Where("agent_id = ?", snapshot.AgentID), map[string]string{
		"name": snapshot.Name, "product_type": snapshot.ProductType, "price": snapshot.Price,
		"description": snapshot.Description, "details_json": snapshot.DetailsJSON, "knowledge": snapshot.Knowledge,
	}).
		Updates(map[string]any{"embedding": string(b), "embedding_model": signature})
	InvalidateProducts(snapshot.AgentID)
	if result.Error != nil {
		log.Printf("Embedding: gagal simpan embedding produk #%d: %v", snapshot.ID, result.Error)
		return
	}
	if result.RowsAffected == 0 {
		return
	}
	p.Embedding, p.EmbeddingModel, p.UpdatedAt = string(b), signature, snapshot.UpdatedAt
}

// BackfillProductEmbeddings mengisi/re-index embedding katalog produk.
func BackfillProductEmbeddings() {
	if !EmbeddingEnabled() {
		return
	}
	var rows []models.Product
	err := database.DB.Omit("Embedding").
		Where("embedding = '' OR embedding IS NULL OR embedding_model IS NULL OR embedding_model <> ?", embSignature()).
		FindInBatches(&rows, embeddingBatchSize, func(_ *gorm.DB, _ int) error {
			for i := range rows {
				if !EmbeddingEnabled() {
					return context.Canceled
				}
				IndexProduct(&rows[i])
			}
			return nil
		}).Error
	if err != nil && err != context.Canceled {
		log.Print("Embedding: produk belum bisa dibaca untuk pembaruan indeks")
	}
}
