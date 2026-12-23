// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"cmp"
	"context"
	"regexp"
	"slices"
	"strings"

	"gorm.io/gorm"

	"wa-assistant/backend/database"
	"wa-assistant/backend/models"
)

const productSearchLimit = 5

// Only explicit upper bounds from the latest customer message can influence
// ranking. Never derive an amount from the model's query, a price range or a
// quantity (for example, "maksimal 60 orang").
var budgetCeilingPattern = regexp.MustCompile(`(?i)\b(di\s*bawah|kurang\s+dari|maksimal(?:nya)?|maks\.?|max|paling\s+mahal|budget(?:nya)?|bujet(?:nya)?|anggaran(?:nya)?|tidak\s+lebih\s+dari)\s*(?:saya\s*)?[:=]?\s*((?:rp\.?\s*)?[0-9]+(?:[.,][0-9]+)*(?:\s*(?:ribu|rb|juta|jt|k))?(?:\s+rupiah)?)\b`)
var quantityAfterLimit = regexp.MustCompile(`^(?:orang|unit|pcs|keping|buah|box|jam|menit|hari|minggu|bulan|tahun|kg|gram|gr|g|liter|ml|meter|cm|km|lembar|peserta|kursi|kamar|lisensi|akun|kata|halaman|eksemplar|stok|pengguna|porsi|dus|pasang|tiket)\b`)
var priceOnlyPattern = regexp.MustCompile(`^(?:rp\.?\s*)?[0-9]+(?:[.,][0-9]+)*(?:\s*(?:ribu|rb|juta|jt|k))?(?:\s+rupiah)?$`)

func singleCatalogPrice(raw string) (int64, bool) {
	value := strings.ToLower(strings.TrimSpace(raw))
	if !priceOnlyPattern.MatchString(value) {
		return 0, false
	}
	if strings.HasSuffix(value, "k") {
		value = strings.TrimSuffix(value, "k") + "rb"
	}
	return customerNumericAmount(value)
}

func customerPriceCeiling(text string) (int64, bool) {
	text = strings.ToLower(strings.Join(strings.Fields(text), " "))
	matches := budgetCeilingPattern.FindAllStringSubmatchIndex(text, 2)
	if len(matches) != 1 {
		return 0, false
	}
	m := matches[0]
	before, after := strings.TrimSpace(text[:m[0]]), strings.TrimSpace(text[m[1]:])
	for _, word := range []string{"bukan", "jangan", "tidak", "nggak", "gak", "ga"} {
		if before == word || strings.HasSuffix(before, " "+word) {
			return 0, false
		}
	}
	if quantityAfterLimit.MatchString(after) || strings.HasPrefix(after, "%") || strings.HasPrefix(after, "persen") || strings.HasPrefix(after, "-") || strings.HasPrefix(after, "–") || strings.HasPrefix(after, "sampai ") {
		return 0, false
	}
	raw := text[m[4]:m[5]]
	value, ok := singleCatalogPrice(raw)
	if !ok || value < 1000 && strings.Trim(raw, "0123456789.,") == "" {
		return 0, false
	}
	switch text[m[2]:m[3]] {
	case "dibawah", "di bawah", "kurang dari":
		value--
	}
	return value, true
}

// Price is owner-authored text. Read only labels and prices in batches and
// retain a bounded list before loading full facts. A tiered/conditional price
// remains searchable normally, but is never advertised as a fixed price.
func catalogUnderLimit(query *gorm.DB, limit int64) ([]models.Product, error) {
	type hit struct {
		id    uint
		price int64
	}
	best := make([]hit, 0, productSearchLimit+1)
	var batch []models.Product
	err := query.Session(&gorm.Session{}).Select("id", "price").FindInBatches(&batch, 256, func(_ *gorm.DB, _ int) error {
		for _, p := range batch {
			price, ok := singleCatalogPrice(p.Price)
			if !ok || price > limit {
				continue
			}
			at, _ := slices.BinarySearchFunc(best, price, func(entry hit, n int64) int { return cmp.Compare(entry.price, n) })
			if at >= productSearchLimit {
				continue
			}
			best = slices.Insert(best, at, hit{p.ID, price})
			if len(best) > productSearchLimit {
				best = best[:productSearchLimit]
			}
		}
		return nil
	}).Error
	if err != nil || len(best) == 0 {
		return nil, err
	}
	ids := make([]uint, 0, len(best))
	for _, p := range best {
		ids = append(ids, p.id)
	}
	var rows []models.Product
	if err := query.Session(&gorm.Session{}).Select(agentProductColumns).Where("id IN ?", ids).Find(&rows).Error; err != nil {
		return nil, err
	}
	ordered := make([]models.Product, 0, len(best))
	for _, candidate := range best {
		for _, p := range rows {
			if p.ID == candidate.id {
				if current, ok := singleCatalogPrice(p.Price); ok && current <= limit {
					ordered = append(ordered, p)
				}
			}
		}
	}
	return ordered, nil
}

func lookupCatalog(ctx context.Context, agentID uint, rawQuery, customer string) ([]models.Product, string, error) {
	db := database.DB.WithContext(ctx).Model(&models.Product{}).Where("agent_id = ?", agentID)
	filter := strings.TrimSpace(clipContextText(rawQuery, 160))
	search := func(term string) *gorm.DB {
		pattern := agentSearchPattern(term)
		return db.Session(&gorm.Session{}).Where("(name LIKE ? OR description LIKE ?)", pattern, pattern)
	}
	if ceiling, ok := customerPriceCeiling(customer); ok {
		// Remove the price phrase from a discovery query, not the requested product.
		term := strings.TrimSpace(budgetCeilingPattern.ReplaceAllString(filter, ""))
		var scoped *gorm.DB
		if term != "" {
			scoped = search(term)
		}
		if scoped != nil {
			rows, err := catalogUnderLimit(scoped, ceiling)
			if err != nil || len(rows) > 0 {
				return rows, "Hasil sesuai batas harga satuan. Periksa kecocokan kebutuhan dan syaratnya.", err
			}
		}
		// The planner can pass a prose query such as "produk di bawah Rp60.000".
		// Offer real alternatives even if that literal text matches no product.
		rows, err := catalogUnderLimit(db, ceiling)
		if err != nil {
			return nil, "", err
		}
		if len(rows) > 0 {
			// Preserve direct queries for a named, more expensive product.
			if term != "" && strings.Contains(catalogWords(customer), catalogWords(term)) {
				var named []models.Product
				if err := db.Session(&gorm.Session{}).Select(agentProductColumns).Where("LOWER(name) = ?", strings.ToLower(term)).Order("id DESC").Limit(1).Find(&named).Error; err != nil {
					return nil, "", err
				}
				if len(named) > 0 {
					rows = append(named, rows...)
				}
			}
			return rows, "Pilihan katalog berdasarkan harga satuan. Cocokkan kategori dan batas harga pelanggan sebelum merekomendasikan. Daftar ini belum tentu lengkap.", nil
		}
	}
	var rows []models.Product
	if err := search(filter).Select(agentProductColumns).Order("id DESC").Limit(productSearchLimit).Find(&rows).Error; err != nil {
		return nil, "", err
	}
	// Customers may omit duration/version words in the middle of a name.
	terms := strings.Fields(filter)
	if len(rows) == 0 && len(terms) > 1 && len(terms) <= 12 {
		query := db.Session(&gorm.Session{}).Select(agentProductColumns)
		for _, term := range terms {
			part := agentSearchPattern(term)
			query = query.Where("(name LIKE ? OR description LIKE ?)", part, part)
		}
		if err := query.Order("id DESC").Limit(productSearchLimit).Find(&rows).Error; err != nil {
			return nil, "", err
		}
	}
	return rows, "", nil
}
