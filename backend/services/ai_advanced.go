// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"context"
	"fmt"
	"log"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"

	"wa-assistant/backend/models"
)

// Prompt layering v2 — prioritas fakta & anti-konflik persona/knowledge.
const (
	// AssistantInstructionsLimit is also enforced by the profile editor and write APIs.
	AssistantInstructionsLimit = 6000
	knowledgeSelectTopK        = 5 // ambil kandidat, lalu resolve konflik → max topK final
	// Bobot hybrid final (jumlah ~1). Semantic menangkap parafrase; keyword nama/kode.
	advWSemantic  = 0.48
	advWKeyword   = 0.30
	advWSource    = 0.12
	advWFreshness = 0.10
	// Tanpa embedding: keyword + prioritas sumber.
	advWKeywordOnly = 0.72
	advWSourceOnly  = 0.16
	advWFreshOnly   = 0.12
	// Ambang skor hybrid final (0–1-ish).
	advSelectMin   = 0.26
	advSelectFloor = 0.18
)

type scoredKnowledgeAdv struct {
	k        models.Knowledge
	score    float64
	sim      float32
	kw       float64
	sourceB  float64
	freshB   float64
	modeHint string
}

// trimPersonaForPrompt memotong persona panjang di batas kalimat agar tidak
// menekan knowledge di context window, sambil menjaga potongan terbaca.
func trimPersonaForPrompt(persona string) string {
	persona = strings.TrimSpace(persona)
	if persona == "" {
		return ""
	}
	// Buang spasi berlebih / baris kosong beruntun.
	lines := strings.Split(persona, "\n")
	var cleaned []string
	for _, ln := range lines {
		ln = strings.TrimSpace(ln)
		if ln == "" {
			if len(cleaned) > 0 && cleaned[len(cleaned)-1] != "" {
				cleaned = append(cleaned, "")
			}
			continue
		}
		cleaned = append(cleaned, ln)
	}
	persona = strings.TrimSpace(strings.Join(cleaned, "\n"))
	r := []rune(persona)
	if len(r) <= AssistantInstructionsLimit {
		return persona
	}
	cut := r[:AssistantInstructionsLimit]
	// Mundur ke akhir kalimat / baris agar tidak putus di tengah kata.
	best := -1
	for i := len(cut) - 1; i >= AssistantInstructionsLimit*2/3; i-- {
		switch cut[i] {
		case '.', '!', '?', '\n':
			best = i + 1
			goto done
		}
	}
	// Fallback: spasi terakhir.
	for i := len(cut) - 1; i >= AssistantInstructionsLimit*2/3; i-- {
		if unicode.IsSpace(cut[i]) {
			best = i
			break
		}
	}
done:
	if best > 0 {
		cut = cut[:best]
	}
	out := strings.TrimSpace(string(cut))
	if out == "" {
		return string(r[:AssistantInstructionsLimit])
	}
	return out + "\n\n[Catatan internal: persona dipotong agar fakta knowledge/produk tetap prioritas.]"
}

// factPriorityInstruction = lapisan eksplisit saat persona + knowledge hidup bersama.
func factPriorityInstruction() string {
	return `

PRIORITAS FAKTA (wajib, tidak bisa diganti persona):
1) BASIS PENGETAHUAN PRODUK AKTIF (jika ada) menang atas semua sumber lain untuk produk itu.
2) BASIS PENGETAHUAN TERPILIH menang atas persona untuk angka, harga, jam, syarat, stok, alamat, kebijakan.
3) Persona hanya untuk identitas, batasan layanan, dan cara melayani — BUKAN sumber angka/harga/jam.
4) Tone hanya mengatur GAYA BAHASA, bukan fakta.
5) Jika sumber aktif saling bertentangan pada cakupan dan periode yang sama, jangan memilih fakta dengan tebakan. Minta peninjauan CS.`
}

// selectKnowledgeAdvanced = retrieval hybrid multi-sinyal + dedupe + resolusi konflik angka.
// Mode: none | keyword | semantic | hybrid | hybrid_conflict_resolved
func selectKnowledgeAdvanced(msg string, items []KBItem) ([]models.Knowledge, string, float64) {
	return selectKnowledgeAdvancedContext(context.Background(), msg, items)
}

func selectKnowledgeAdvancedContext(ctx context.Context, msg string, items []KBItem) ([]models.Knowledge, string, float64) {
	return selectKnowledgeWithLimit(ctx, msg, items, adaptiveKnowledgeLimit(msg))
}

func selectKnowledgeWithLimit(ctx context.Context, msg string, items []KBItem, limit int) ([]models.Knowledge, string, float64) {
	q := retrievalQuery{text: msg}
	return q.selectKnowledge(ctx, items, limit)
}

func (q *retrievalQuery) selectKnowledge(ctx context.Context, items []KBItem, limit int) ([]models.Knowledge, string, float64) {
	msg := q.text
	items = selectKnowledgeSubjects(msg, items)
	if len(items) == 0 {
		return nil, "none", 0
	}
	qTokens := knowledgeAspectTokens(msg, items)
	scopeQuery := knowledgeQualifierTerms(msg)
	hasEmbed := EmbeddingEnabled()

	var qVec []float32
	var querySignature string
	if hasEmbed {
		// Leave time inside the tool deadline for keyword fallback and version
		// checks. A slow optional embedding must not consume the whole turn.
		budget := 2 * time.Second
		if localEmbeddingRuntime() != nil && EmbeddingRuntimeStatus().State != "ready" {
			budget = 5 * time.Second
		}
		embedCtx, cancel := context.WithTimeout(ctx, budget)
		vec, signature, err := q.embedding(embedCtx)
		cancel()
		if err == nil {
			qVec, querySignature = vec, signature
		} else {
			log.Printf("Embedding: query gagal di advanced select, lanjut keyword: %v", err)
		}
	}

	ranked := make([]scoredKnowledgeAdv, 0, len(items))
	for _, it := range items {
		kw := keywordScoreRaw(qTokens, it.K)
		sim := float32(0)
		compatibleVector := embeddingMatchesSignature(it.K.EmbeddingModel, knowledgeEmbeddingSignature(it.K, querySignature), it.Vec, qVec)
		if compatibleVector {
			sim = cosineSim(qVec, it.Vec)
		}
		srcB := sourcePriorityBoost(it.K.Source)
		if it.K.Priority != 0 {
			srcB += math.Max(-0.25, math.Min(0.25, float64(it.K.Priority)/100))
			srcB = math.Max(0, math.Min(1.25, srcB))
		}
		frB := freshnessBoost(knowledgeFreshnessTime(it.K))
		score := hybridKnowledgeScore(float64(sim), kw, srcB, frB, compatibleVector)
		// Tanpa sinyal sama sekali → skip.
		if score <= 0 && kw <= 0 && sim < simFloor {
			continue
		}
		// Harus ada minimal jejak relevansi.
		if kw <= 0 && sim < simFloor {
			continue
		}
		// Scope can rank an otherwise relevant fact, never qualify an unrelated one.
		if matchesKnowledgeScope(it.K.Scope, scopeQuery) {
			score += 0.18
		}
		ranked = append(ranked, scoredKnowledgeAdv{
			k: it.K, score: score, sim: sim, kw: kw, sourceB: srcB, freshB: frB,
		})
	}
	if len(ranked) == 0 {
		// Fallback murni keywordSearch lama agar tidak regressed.
		kwItems := keywordSearch(msg, items)
		if len(kwItems) == 0 {
			return nil, "none", 0
		}
		return kwItems, "keyword", 0
	}

	sort.SliceStable(ranked, func(i, j int) bool {
		if ranked[i].score == ranked[j].score {
			if ranked[i].sim == ranked[j].sim {
				if ranked[i].kw != ranked[j].kw {
					return ranked[i].kw > ranked[j].kw
				}
				return ranked[i].k.CreatedAt.After(ranked[j].k.CreatedAt)
			}
			return ranked[i].sim > ranked[j].sim
		}
		return ranked[i].score > ranked[j].score
	})

	// Relative floor vs best.
	best := ranked[0].score
	minKeep := math.Max(advSelectMin, best-0.22)
	if best < advSelectMin {
		minKeep = advSelectFloor
	}

	candidates := make([]scoredKnowledgeAdv, 0, knowledgeSelectTopK)
	for _, r := range ranked {
		if len(candidates) >= knowledgeSelectTopK {
			break
		}
		if r.score < minKeep && len(candidates) > 0 {
			break
		}
		if r.score < advSelectFloor {
			break
		}
		candidates = append(candidates, r)
	}
	if len(candidates) == 0 && ranked[0].score >= advSelectFloor {
		candidates = append(candidates, ranked[0])
	}

	// Detect contradictory facts before near-duplicate removal can hide a
	// one-number difference. Agentic callers hand off when this mode is returned.
	resolved, dropped := resolveKnowledgeConflicts(candidates)
	resolved = dedupeScoredKnowledge(resolved)
	limit = max(1, min(limit, knowledgeSelectTopK))
	if len(resolved) > limit {
		resolved = resolved[:limit]
	}

	mode := "keyword"
	topSim := 0.0
	anySem, anyKw := false, false
	for _, r := range resolved {
		if float64(r.sim) > topSim {
			topSim = float64(r.sim)
		}
		if r.sim >= simFloor {
			anySem = true
		}
		if r.kw > 0 {
			anyKw = true
		}
	}
	switch {
	case anySem && anyKw:
		mode = "hybrid"
	case anySem:
		mode = "semantic"
	case anyKw:
		mode = "keyword"
	}
	if dropped > 0 {
		mode = mode + "_conflict_resolved"
	}

	out := make([]models.Knowledge, 0, len(resolved))
	for _, r := range resolved {
		out = append(out, r.k)
	}
	return out, mode, topSim
}

// adaptiveKnowledgeLimit menjaga pertanyaan spesifik tetap fokus. Knowledge lebih
// banyak hanya diberikan saat pelanggan memang meminta daftar/perbandingan.
func adaptiveKnowledgeLimit(msg string) int {
	lower := strings.ToLower(strings.TrimSpace(msg))
	for _, marker := range []string{"apa saja", "semua ", "daftar ", "pilihan ", "katalog", "tersedia apa"} {
		if strings.Contains(lower, marker) {
			return 5
		}
	}
	for _, marker := range []string{"banding", "perbedaan", "beda ", " vs ", " versus ", " atau "} {
		if strings.Contains(lower, marker) {
			return 3
		}
	}
	return 2
}

func knowledgeFreshnessTime(k models.Knowledge) time.Time {
	if k.VerifiedAt != nil && !k.VerifiedAt.IsZero() {
		return *k.VerifiedAt
	}
	if !k.UpdatedAt.IsZero() {
		return k.UpdatedAt
	}
	return k.CreatedAt
}

func hybridKnowledgeScore(sim, kw, sourceB, freshB float64, hasSemantic bool) float64 {
	kwNorm := kw / 12.0
	if kwNorm > 1 {
		kwNorm = 1
	}
	if kwNorm < 0 {
		kwNorm = 0
	}
	simN := sim
	if simN < 0 {
		simN = 0
	}
	if simN > 1 {
		simN = 1
	}
	if hasSemantic {
		// Semantic lemah tapi keyword kuat tetap hidup.
		if simN < simFloor && kwNorm < 0.15 {
			return 0
		}
		return advWSemantic*simN + advWKeyword*kwNorm + advWSource*sourceB + advWFreshness*freshB
	}
	if kwNorm <= 0 {
		return 0
	}
	return advWKeywordOnly*kwNorm + advWSourceOnly*sourceB + advWFreshOnly*freshB
}

func keywordScoreRaw(qTokens []string, k models.Knowledge) float64 {
	if len(qTokens) == 0 {
		return 0
	}
	questionSet := map[string]bool{}
	answerSet := map[string]bool{}
	tagSet := map[string]bool{}
	for _, t := range tokenizeQuery(k.Question) {
		questionSet[t] = true
	}
	for _, t := range tokenizeQuery(k.Answer) {
		answerSet[t] = true
	}
	for _, t := range tokenizeQuery(k.Tags) {
		tagSet[t] = true
	}
	score := 0.0
	matched := 0
	for _, qt := range qTokens {
		switch {
		case tagSet[qt]:
			score += 4
			matched++
		case questionSet[qt]:
			score += 3
			matched++
		case answerSet[qt]:
			score++
			matched++
		}
	}
	if score <= 0 {
		return 0
	}
	score += (float64(matched) / float64(len(qTokens))) * 2
	return score
}

func sourcePriorityBoost(source string) float64 {
	switch strings.ToLower(strings.TrimSpace(source)) {
	case "manual", "correction", "product", "produk", "":
		return 1
	case "text":
		return .8
	case "import", "dokumen", "document", "pdf":
		return .75
	case "wizard":
		return .7
	case "web", "crawl", "website":
		return .6
	default:
		return .5
	}
}

func freshnessBoost(created time.Time) float64 {
	if created.IsZero() {
		return 0.55
	}
	days := time.Since(created).Hours() / 24
	switch {
	case days < 7:
		return 1.0
	case days < 30:
		return 0.9
	case days < 90:
		return 0.78
	case days < 365:
		return 0.62
	default:
		return 0.48
	}
}

// Exact duplicates only. Search tokens intentionally discard negation, short
// numbers and punctuation and therefore cannot establish factual equivalence.
func dedupeScoredKnowledge(in []scoredKnowledgeAdv) []scoredKnowledgeAdv {
	type factKey struct{ subject, scope, question, answer, image string }
	out := make([]scoredKnowledgeAdv, 0, len(in))
	ids := map[uint]bool{}
	facts := map[factKey]bool{}
	for _, row := range in {
		k := row.k
		subject, _ := knowledgeSubject(k)
		key := factKey{subject, k.Scope, strings.TrimSpace(k.Question), strings.TrimSpace(k.Answer), k.ImagePath}
		if (k.ID != 0 && ids[k.ID]) || facts[key] {
			continue
		}
		ids[k.ID], facts[key] = true, true
		out = append(out, row)
	}
	return out
}

// resolveKnowledgeConflicts membuang FAQ skor lebih rendah yang topiknya mirip
// tetapi angka di jawaban saling bertentangan (harga beda, jam beda, dll.).
func resolveKnowledgeConflicts(in []scoredKnowledgeAdv) ([]scoredKnowledgeAdv, int) {
	if len(in) <= 1 {
		return in, 0
	}
	keep := make([]bool, len(in))
	for i := range keep {
		keep[i] = true
	}
	dropped := 0
	for i := 0; i < len(in); i++ {
		if !keep[i] {
			continue
		}
		for j := i + 1; j < len(in); j++ {
			if !keep[j] {
				continue
			}
			if !knowledgePairConflicts(in[i].k, in[j].k) {
				continue
			}
			// i sudah diurut skor lebih tinggi → buang j
			keep[j] = false
			dropped++
			log.Printf("Knowledge conflict: keep id=%d drop id=%d (angka saling bertentangan, topik mirip)", in[i].k.ID, in[j].k.ID)
		}
	}
	out := make([]scoredKnowledgeAdv, 0, len(in))
	for i, r := range in {
		if keep[i] {
			out = append(out, r)
		}
	}
	return out, dropped
}

func knowledgePairConflicts(a, b models.Knowledge) bool {
	if DifferentKnowledgeSubjects(a, b) {
		return false
	}
	if a.Scope != b.Scope && a.Scope != "" && b.Scope != "" {
		return false
	}
	// Shared retrieval tags ("produk", "web", etc.) do not establish that
	// two claims describe the same fact. Require a strong, symmetric match
	// between their questions; weak answer-word overlap must not stop an agent.
	qa, qb := tokenizeQuery(a.Question), tokenizeQuery(b.Question)
	if tokenOverlapFraction(qa, qb) < 0.6 || tokenOverlapFraction(qb, qa) < 0.6 {
		return false
	}
	// Named variants can share almost the whole question. A different
	// qualifier on each side (e.g. S vs XL) needs semantic comparison, not
	// an automatic conflict between their prices.
	first, second := knowledgeQualifierTerms(a.Question), knowledgeQualifierTerms(b.Question)
	if hasDistinctQualifier(first, second) && hasDistinctQualifier(second, first) {
		return false
	}
	// Explicit model/package numbers in the questions identify different
	// subjects, e.g. iPhone 15 vs iPhone 16, not conflicting product prices.
	qaNumbers, qbNumbers := strictAnswerNumbers(a.Question), strictAnswerNumbers(b.Question)
	if len(qaNumbers) > 0 && len(qbNumbers) > 0 {
		if len(qaNumbers) != len(qbNumbers) {
			return false
		}
		for n := range qaNumbers {
			if !qbNumbers[n] {
				return false
			}
		}
	}
	priceFact := func(question []string, answer string) bool {
		if rupiahAmountPattern.MatchString(answer) {
			return true
		}
		for _, token := range question {
			if token == "harga" {
				return true
			}
		}
		return false
	}
	priceA, priceB := priceFact(qa, a.Answer), priceFact(qb, b.Answer)
	if priceA != priceB {
		return false // Prices cannot contradict version numbers or durations.
	}
	numsA := normalizedFactNumbers(a.Answer)
	numsB := normalizedFactNumbers(b.Answer)
	if priceA && priceB {
		// When amounts are explicit, compare amounts rather than unrelated
		// version, stock or duration numbers elsewhere in the same answer.
		if amounts := rupiahAmountPattern.FindAllString(a.Answer, -1); len(amounts) > 0 {
			numsA = normalizedFactNumbers(strings.Join(amounts, " "))
		}
		if amounts := rupiahAmountPattern.FindAllString(b.Answer, -1); len(amounts) > 0 {
			numsB = normalizedFactNumbers(strings.Join(amounts, " "))
		}
	}
	if len(numsA) == 0 || len(numsB) == 0 {
		return false
	}
	onlyA, onlyB, shared := 0, 0, 0
	for n := range numsA {
		if numsB[n] {
			shared++
		} else {
			onlyA++
		}
	}
	for n := range numsB {
		if !numsA[n] {
			onlyB++
		}
	}
	// Konflik: topik sama, masing-masing punya angka unik (klaim berbeda).
	// Shared tinggi + only kecil = pelengkap, bukan konflik.
	if onlyA == 0 || onlyB == 0 {
		return false
	}
	// Minimal satu angka "signifikan" (panjang ≥3 digit) yang bertentangan.
	sigConflict := false
	for n := range numsA {
		if len(n) >= 3 && !numsB[n] {
			sigConflict = true
			break
		}
	}
	for n := range numsB {
		if len(n) >= 3 && !numsA[n] {
			sigConflict = true
			break
		}
	}
	if !sigConflict && shared > 0 {
		return false
	}
	return onlyA > 0 && onlyB > 0
}

func tokenOverlapFraction(a, b []string) float64 {
	if len(a) == 0 || len(b) == 0 {
		return 0
	}
	set := map[string]bool{}
	for _, t := range a {
		set[t] = true
	}
	hit := 0
	for _, t := range b {
		if set[t] {
			hit++
		}
	}
	// precision vs b
	return float64(hit) / float64(len(b))
}

// formatKnowledgeBlock menyusun blok prompt dengan prioritas & peringatan konflik sisa.
func formatKnowledgeBlock(relevant []models.Knowledge) string {
	if len(relevant) == 0 {
		return ""
	}
	var kb strings.Builder
	kb.WriteString("\n\nBASIS PENGETAHUAN TERPILIH (sudah di-rank multi-sinyal; urutan = prioritas):\n")
	kb.WriteString("Gunakan hanya fakta yang tertulis eksplisit di sumber berikut. Jangan melengkapi detail dengan asumsi. ")
	kb.WriteString("Jika sumber umum bertentangan dengan BASIS PENGETAHUAN PRODUK AKTIF, sumber produk yang sedang dibahas selalu menang. ")
	kb.WriteString("Jika masih ada ketidakpastian antar sumber, jelaskan singkat bahwa informasinya belum pasti; jangan menebak dan jangan otomatis eskalasi.\n\n")

	// Deteksi sisa konflik (seharusnya jarang setelah resolve) untuk instruksi eksplisit.
	if notes := remainingConflictNotes(relevant); len(notes) > 0 {
		kb.WriteString("PERINGATAN KONFLIK INTERNAL:\n")
		for _, n := range notes {
			kb.WriteString("- " + n + "\n")
		}
		kb.WriteString("Utamakan sumber nomor lebih kecil (prioritas lebih tinggi). Jangan campur angka dari dua sumber yang konflik.\n\n")
	}

	for i, k := range relevant {
		prio := "normal"
		switch {
		case i == 0:
			prio = "utama"
		case i == 1:
			prio = "tinggi"
		}
		kb.WriteString(fmt.Sprintf("[Sumber %d · prioritas %s", i+1, prio))
		if src := strings.TrimSpace(k.Source); src != "" {
			kb.WriteString(" · " + src)
		}
		if strings.TrimSpace(k.ImagePath) != "" {
			kb.WriteString(fmt.Sprintf(" · lampiran: [[SEND_KB_IMAGE:%d]]", k.ID))
		}
		kb.WriteString("]\n")
		kb.WriteString("Q: " + k.Question + "\n")
		kb.WriteString("A: " + k.Answer + "\n\n")
	}
	return kb.String()
}

func remainingConflictNotes(items []models.Knowledge) []string {
	var notes []string
	for i := 0; i < len(items); i++ {
		for j := i + 1; j < len(items); j++ {
			if knowledgePairConflicts(items[i], items[j]) {
				notes = append(notes, fmt.Sprintf(
					"Sumber %d dan %d punya angka berbeda untuk topik mirip — pakai Sumber %d",
					i+1, j+1, i+1,
				))
			}
		}
	}
	if len(notes) > 3 {
		notes = notes[:3]
	}
	return notes
}

// replyHasUngroundedNumbers: angka di jawaban yang tidak ada di knowledge/produk terpilih.
// Qty kecil dan total = harga_satuan × qty diizinkan (bukan halusinasi harga baru).
func replyHasUngroundedNumbers(reply string, relevant []models.Knowledge, productCtx string) bool {
	var src strings.Builder
	for _, k := range relevant {
		src.WriteString(k.Question)
		src.WriteByte('\n')
		src.WriteString(k.Answer)
		src.WriteByte('\n')
	}
	if productCtx != "" {
		src.WriteString(productCtx)
	}
	srcNums := normalizedFactNumbers(src.String())
	if len(srcNums) == 0 {
		// Knowledge tanpa angka: jawaban yang menyisipkan angka spesifik dicurigai.
		replyNums := normalizedFactNumbers(reply)
		for n := range replyNums {
			if len(n) >= 3 && !isBenignOrderQuantityDigits(n) { // 75_000, jam 08, dll.
				return true
			}
		}
		return false
	}
	for n := range normalizedFactNumbers(reply) {
		if srcNums[n] || isBenignOrderQuantityDigits(n) || isPlausiblePriceTimesQty(n, srcNums) {
			continue
		}
		return true
	}
	return false
}

// isBenignOrderQuantityDigits = qty/ukuran-numerik kecil (1–999), bukan harga.
func isBenignOrderQuantityDigits(digits string) bool {
	if len(digits) == 0 || len(digits) > 3 {
		return false
	}
	n, err := strconv.Atoi(digits)
	return err == nil && n >= 1 && n <= 999
}

// isPlausiblePriceTimesQty: total order = salah satu harga di sumber × qty 2..99.
// Mencegah grounding membunuh "2 × Rp68.250 = Rp136.500".
func isPlausiblePriceTimesQty(digits string, srcNums map[string]bool) bool {
	total, err := strconv.ParseInt(digits, 10, 64)
	if err != nil || total < 1000 {
		return false
	}
	for src := range srcNums {
		if len(src) < 4 {
			continue // lewati % diskon / angka pendek
		}
		unit, err := strconv.ParseInt(src, 10, 64)
		if err != nil || unit < 1000 {
			continue
		}
		if total%unit != 0 {
			continue
		}
		qty := total / unit
		if qty >= 2 && qty <= 99 {
			return true
		}
	}
	return false
}

// answerGroundingOK menggabungkan overlap token + validasi angka.
// productCtx ikut jadi sumber angka (harga produk) agar tidak false-positive.
func answerGroundingOK(reply string, relevant []models.Knowledge, productCtx string) (overlap float64, ok bool, reason string) {
	overlap = answerKnowledgeOverlap(reply, relevant)
	if productCtx != "" {
		if po := tokenOverlapRatio(reply, contentTokenSet(productCtx)); po > overlap {
			overlap = po
		}
	}
	// Angka di jawaban harus ada di knowledge dan/atau blok produk.
	if replyHasUngroundedNumbers(reply, relevant, productCtx) {
		return overlap, false, "ungrounded_numbers"
	}
	// Tanpa knowledge terpilih: cukup lolos validasi angka (+ overlap produk opsional).
	if len(relevant) == 0 {
		return overlap, true, ""
	}
	if looksLikeInventedSpecifics(reply, relevant) && replyHasUngroundedNumbers(reply, relevant, productCtx) {
		return overlap, false, "invented_specifics"
	}
	if overlap < knowledgeOverlapMin {
		return overlap, false, "low_overlap"
	}
	return overlap, true, ""
}
