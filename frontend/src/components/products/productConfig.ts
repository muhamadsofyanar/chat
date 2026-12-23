// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { KnowledgeItem, CheckoutStepConfig, CheckoutStepType, ProductButtonAction, ProductButtonConfig, Product, ProductDetailItem, ProductType } from '../../types';

export const buttonActions: { value: ProductButtonAction; label: string }[] = [
  { value: 'checkout', label: 'Mulai checkout' },
  { value: 'ai', label: 'Jawab dengan AI' },
  { value: 'reply', label: 'Jawaban manual' },
  { value: 'handoff', label: 'Teruskan ke CS' },
];

export const buttonIcons = ['none', '🛒', '💬', 'ℹ️', '👤', '📋', '📞', '✅', '🎁', '📅'];

export function defaultButtonIcon(action: ProductButtonAction) {
  if (action === 'checkout') return '🛒';
  if (action === 'ai') return '💬';
  if (action === 'handoff') return '👤';
  return 'ℹ️';
}

export const stepTypes: { value: CheckoutStepType; label: string }[] = [
  { value: 'text', label: 'Teks' },
  { value: 'number', label: 'Angka' },
  { value: 'select', label: 'Pilihan' },
];

export const productTypes: { value: ProductType; label: string; helper: string }[] = [
  { value: 'physical', label: 'Produk fisik', helper: 'Barang yang dikirim atau diambil.' },
  { value: 'digital', label: 'Produk digital', helper: 'File, aplikasi, template, atau akses digital.' },
  { value: 'service', label: 'Jasa / layanan', helper: 'Pengerjaan, konsultasi, atau layanan profesional.' },
  { value: 'subscription', label: 'Langganan', helper: 'Membership atau layanan berulang.' },
  { value: 'event', label: 'Acara / kelas', helper: 'Kelas, webinar, workshop, atau acara.' },
  { value: 'donation', label: 'Donasi / penjemputan', helper: 'Donasi barang, pengumpulan, atau penjemputan.' },
  { value: 'other', label: 'Lainnya', helper: 'Gunakan informasi khusus buatan sendiri.' },
];

export const productDetailPresets: Record<ProductType, string[]> = {
  physical: ['Varian / model', 'Ukuran', 'Warna', 'Bahan', 'Stok', 'Berat', 'Pengiriman', 'Garansi / retur'],
  digital: ['Format / jenis file', 'Cara akses', 'Cara pengiriman', 'Kompatibilitas', 'Lisensi penggunaan', 'Masa akses', 'Update', 'Dukungan'],
  service: ['Cakupan layanan', 'Hasil yang diterima', 'Durasi pengerjaan', 'Area layanan', 'Jadwal tersedia', 'Syarat pelanggan', 'Yang tidak termasuk', 'Revisi / garansi'],
  subscription: ['Durasi paket', 'Manfaat', 'Batas penggunaan', 'Cara akses', 'Perpanjangan', 'Pembatalan', 'Dukungan'],
  event: ['Tanggal dan waktu', 'Lokasi / platform', 'Durasi', 'Kapasitas', 'Fasilitas', 'Syarat peserta', 'Rekaman', 'Pembatalan'],
  donation: ['Barang yang diterima', 'Kondisi barang', 'Barang yang tidak diterima', 'Area penjemputan', 'Jadwal', 'Syarat penjemputan', 'Biaya'],
  other: ['Informasi penting', 'Pilihan tersedia', 'Cara memperoleh', 'Syarat dan batasan'],
};

export const productDetailExamples: Record<ProductType, Record<string, string>> = {
  physical: {
    'Varian / model': 'Contoh: Reguler, Premium, Paket 3 pcs',
    Ukuran: 'Contoh: S, M, L, XL',
    Warna: 'Contoh: Hitam, Putih, Navy',
    Bahan: 'Contoh: Cotton combed 24s',
    Stok: 'Contoh: Tersedia atau dibuat sesuai pesanan',
    Berat: 'Contoh: 250 gram per pcs',
    Pengiriman: 'Contoh: JNE dan J&T ke seluruh Indonesia',
    'Garansi / retur': 'Contoh: Penukaran ukuran maksimal 3 hari',
  },
  digital: {
    'Format / jenis file': 'Contoh: PDF, ZIP, PSD, atau akses web',
    'Cara akses': 'Contoh: Tautan unduhan setelah pembayaran',
    'Cara pengiriman': 'Contoh: Dikirim melalui email atau WhatsApp',
    Kompatibilitas: 'Contoh: Windows 10+, macOS, Android',
    'Lisensi penggunaan': 'Contoh: Lisensi pribadi untuk satu pengguna',
    'Masa akses': 'Contoh: Akses selamanya atau selama 12 bulan',
    Update: 'Contoh: Update gratis selama satu tahun',
    Dukungan: 'Contoh: Bantuan instalasi melalui WhatsApp',
  },
  service: {
    'Cakupan layanan': 'Contoh: Konsultasi dan penyusunan strategi',
    'Hasil yang diterima': 'Contoh: Laporan PDF dan sesi konsultasi',
    'Durasi pengerjaan': 'Contoh: 3–5 hari kerja',
    'Area layanan': 'Contoh: Online seluruh Indonesia atau khusus Yogyakarta',
    'Jadwal tersedia': 'Contoh: Senin–Sabtu, pukul 09.00–17.00',
    'Syarat pelanggan': 'Contoh: Menyiapkan brief dan data pendukung',
    'Yang tidak termasuk': 'Contoh: Biaya iklan dan produksi konten',
    'Revisi / garansi': 'Contoh: Maksimal dua kali revisi',
  },
  subscription: {
    'Durasi paket': 'Contoh: Bulanan atau tahunan',
    Manfaat: 'Contoh: Akses semua materi dan grup komunitas',
    'Batas penggunaan': 'Contoh: Maksimal 5 pengguna',
    'Cara akses': 'Contoh: Login menggunakan email terdaftar',
    Perpanjangan: 'Contoh: Diperpanjang manual setiap bulan',
    Pembatalan: 'Contoh: Dapat dibatalkan sebelum periode berikutnya',
    Dukungan: 'Contoh: Dukungan chat pada jam kerja',
  },
  event: {
    'Tanggal dan waktu': 'Contoh: 20 Juli 2026, pukul 09.00 WIB',
    'Lokasi / platform': 'Contoh: Zoom atau Hotel ABC Yogyakarta',
    Durasi: 'Contoh: 2 jam',
    Kapasitas: 'Contoh: Maksimal 50 peserta',
    Fasilitas: 'Contoh: Materi, sertifikat, dan konsumsi',
    'Syarat peserta': 'Contoh: Membawa laptop pribadi',
    Rekaman: 'Contoh: Rekaman tersedia selama 30 hari',
    Pembatalan: 'Contoh: Tiket dapat dialihkan ke peserta lain',
  },
  donation: {
    'Barang yang diterima': 'Contoh: Sofa, meja, lemari, dan pakaian layak pakai',
    'Kondisi barang': 'Contoh: Bersih dan masih layak digunakan',
    'Barang yang tidak diterima': 'Contoh: Barang rusak berat atau limbah berbahaya',
    'Area penjemputan': 'Contoh: Yogyakarta dan sekitarnya',
    Jadwal: 'Contoh: Senin–Sabtu dengan konfirmasi petugas',
    'Syarat penjemputan': 'Contoh: Foto barang dan alamat lengkap',
    Biaya: 'Contoh: Gratis atau sesuai kesepakatan',
  },
  other: {
    'Informasi penting': 'Tuliskan fakta utama yang perlu diketahui pelanggan',
    'Pilihan tersedia': 'Tuliskan pilihan atau paket yang tersedia',
    'Cara memperoleh': 'Jelaskan bagaimana pelanggan mendapatkannya',
    'Syarat dan batasan': 'Tuliskan syarat atau batasan yang berlaku',
  },
};

export function productDetailPlaceholder(type: ProductType, label: string) {
  const examples = productDetailExamples[type] || productDetailExamples.physical || {};
  return examples[label.trim()] || `Tulis informasi untuk ${label.trim() || 'field ini'}`;
}

export function suggestedProductDetails(type: ProductType): ProductDetailItem[] {
  const presets = productDetailPresets[type] || productDetailPresets.physical || [];
  return presets.map(label => ({ label, value: '' }));
}

export function parseProductDetails(raw: string | undefined, type: ProductType): ProductDetailItem[] {
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length && parsed.every(item => typeof item?.label === 'string' && typeof item.value === 'string')) return parsed as ProductDetailItem[];
    } catch { /* tampilkan saran bawaan */ }
  }
  return suggestedProductDetails(type);
}

export function defaultButtons(): ProductButtonConfig[] {
  return [
    { key: 'order', label: 'Pesan Sekarang', icon: '🛒', action: 'checkout' },
    { key: 'ask', label: 'Tanya Detail', icon: '💬', action: 'ai' },
  ];
}

export function checkoutStepsForType(type: ProductType): CheckoutStepConfig[] {
  const note = { key: 'note', label: 'Ada catatan tambahan? Ketik lewati jika tidak ada.', type: 'text' as const, required: false };
  switch (type) {
    case 'digital': return [
      { key: 'quantity', label: 'Mau pesan berapa lisensi atau akses?', type: 'number', required: true },
      { key: 'customer_name', label: 'Pesanan ini atas nama siapa?', type: 'text', required: true },
      { key: 'delivery_account', label: 'Kirim akses ke email atau akun mana?', type: 'text', required: true }, note,
    ];
    case 'service': return [
      { key: 'customer_name', label: 'Layanan ini atas nama siapa?', type: 'text', required: true },
      { key: 'need', label: 'Ceritakan kebutuhan atau hasil yang diinginkan.', type: 'text', required: true },
      { key: 'schedule', label: 'Kapan waktu layanan yang diinginkan?', type: 'text', required: true },
      { key: 'location', label: 'Layanan dilakukan online atau di lokasi mana?', type: 'text', required: false }, note,
    ];
    case 'subscription': return [
      { key: 'customer_name', label: 'Langganan ini atas nama siapa?', type: 'text', required: true },
      { key: 'package', label: 'Paket atau durasi mana yang dipilih?', type: 'text', required: true },
      { key: 'account', label: 'Akun atau email yang akan memakai layanan?', type: 'text', required: true },
      { key: 'start_date', label: 'Kapan langganan ingin dimulai?', type: 'text', required: false }, note,
    ];
    case 'event': return [
      { key: 'participant_name', label: 'Pendaftaran peserta atas nama siapa?', type: 'text', required: true },
      { key: 'participants', label: 'Berapa peserta yang akan ikut?', type: 'number', required: true },
      { key: 'session', label: 'Jadwal atau sesi mana yang dipilih?', type: 'text', required: true },
      { key: 'contact', label: 'Email atau kontak peserta yang digunakan?', type: 'text', required: false }, note,
    ];
    case 'donation': return [
      { key: 'donor_name', label: 'Boleh dibantu nama lengkapnya?', type: 'text', required: true },
      { key: 'items', label: 'Barang apa saja yang akan didonasikan?', type: 'text', required: true },
      { key: 'condition', label: 'Bagaimana kondisi barangnya?', type: 'text', required: true },
      { key: 'pickup_address', label: 'Di mana alamat lengkap penjemputannya?', type: 'text', required: true },
      { key: 'pickup_schedule', label: 'Kapan waktu penjemputan yang diharapkan?', type: 'text', required: false }, note,
    ];
    case 'other': return [
      { key: 'customer_name', label: 'Permintaan ini atas nama siapa?', type: 'text', required: true },
      { key: 'need', label: 'Pilihan atau kebutuhan apa yang diinginkan?', type: 'text', required: true }, note,
    ];
    default: return [
      { key: 'quantity', label: 'Mau pesan berapa?', type: 'number', required: true },
      { key: 'customer_name', label: 'Pesanan ini atas nama siapa?', type: 'text', required: true },
      { key: 'address', label: 'Kirim ke alamat lengkap mana?', type: 'text', required: true }, note,
    ];
  }
}

export function defaultSteps(): CheckoutStepConfig[] {
  return checkoutStepsForType('physical');
}

export function safeParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed as T : fallback;
  } catch {
    return fallback;
  }
}

export function cleanKey(value: string, fallback: string) {
  const cleaned = value.toLowerCase().trim().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  return cleaned || fallback;
}

export const setupKinds = ['physical', 'digital', 'service'] as const;
export type SetupKind = typeof setupKinds[number];
export const setupKindsInfo = {
  physical: {
    label: 'Barang fisik', hint: 'Dikirim atau diambil', name: 'Kopi Gayo 250 g', price: 'Rp85.000',
    description: 'Varian dan spesifikasi', example: 'Arabika, biji utuh atau bubuk',
    detail: 'Pengiriman', detailExample: 'Dikirim dari Bandung setiap hari kerja',
    question: 'Bagaimana pengiriman', orderFields: 'Jumlah, nama dan alamat pengiriman',
  },
  digital: {
    label: 'Produk digital', hint: 'File, aplikasi, akses', name: 'Paket Desain Pro', price: 'Rp99.000',
    description: 'Isi dan format produk', example: '30 templat desain dalam format PSD',
    detail: 'Cara akses', detailExample: 'Tautan dikirim ke email setelah pembayaran',
    question: 'Bagaimana cara mengakses', orderFields: 'Jumlah, nama dan email atau akun penerima',
  },
  service: {
    label: 'Jasa', hint: 'Konsultasi atau pengerjaan', name: 'Konsultasi desain', price: 'Rp150.000 per sesi',
    description: 'Cakupan layanan', example: 'Diskusi desain dan saran perbaikan via video',
    detail: 'Durasi pengerjaan', detailExample: '60 menit per sesi',
    question: 'Berapa lama durasi', orderFields: 'Nama, kebutuhan dan jadwal yang diinginkan',
  },
};

export type SetupProductDraft = {
  name: string; price: string; description: string; detail: string; checkout: boolean; pickup: boolean; pickupLocation: string;
};

export function emptySetupProduct(): SetupProductDraft {
  return { name: '', price: '', description: '', detail: '', checkout: false, pickup: false, pickupLocation: '' };
}

export function validProductOptions(options?: string[]) {
  if (!Array.isArray(options) || !options.every(item => typeof item === 'string')) return false;
  const values = options.map(item => item.trim().toLowerCase());
  return values.length >= 2 && values.length <= 10 && values.every(Boolean) && new Set(values).size === values.length;
}

function validConfigRows(rows: { key: string; label: string }[], max: number, maxLabel: number) {
  return rows.length > 0 && rows.length <= max && rows.every(item => typeof item?.key === 'string' && /^[a-z0-9_]{1,40}$/.test(item.key)
    && typeof item.label === 'string' && !!item.label.trim() && Array.from(item.label).length <= maxLabel)
    && new Set(rows.map(item => item.key)).size === rows.length;
}

function savedButtons(raw?: string) {
  if (!raw?.trim()) return defaultButtons();
  const buttons = safeParse<ProductButtonConfig[]>(raw, []);
  return validConfigRows(buttons, 3, 24) && buttons.every(item => buttonActions.some(option => option.value === item.action)
    && (item.icon == null || typeof item.icon === 'string' && Array.from(item.icon.trim()).length <= 8)
    && (item.response == null || typeof item.response === 'string') && (item.action !== 'reply' || !!item.response?.trim()))
    ? buttons : null;
}

type SavedOrder = Pick<Product, 'buttons_json' | 'product_type' | 'details_json' | 'checkout_steps_json'>;

export function readOrderConfig(product: SavedOrder | null) {
  const kind = product?.product_type || 'physical';
  const pickup = kind === 'physical' && pickupOnly(safeParse(product?.details_json, []));
  const preset = orderSteps(kind, pickup);
  const raw = product?.checkout_steps_json;
  const fields = raw?.trim() ? safeParse<CheckoutStepConfig[]>(raw, []) : preset;
  const valid = validConfigRows(fields, 12, 500) && fields.every(field => !field.key.startsWith('_')
    && stepTypes.some(item => item.value === field.type) && (field.required == null || typeof field.required === 'boolean')
    && (field.options == null || Array.isArray(field.options) && field.options.every(value => typeof value === 'string'))
    && (field.type !== 'select' || validProductOptions(field.options)));
  const effective = valid ? fields.filter(field => !(pickup && field.key === 'address')) : [];
  const inquiry = defaultButtons().filter(b => b.action === 'ai');
  const saved = product ? savedButtons(product.buttons_json) : inquiry;
  const buttons = saved?.filter(b => b.action !== 'checkout' || effective.length > 0);
  return { fields: effective.length ? effective : preset, buttons: buttons?.length ? buttons : inquiry, repaired: !saved || !effective.length };
}

export function productAcceptsOrders(product: SavedOrder) {
  return readOrderConfig(product).buttons.some(b => b.action === 'checkout');
}

export function pickupOnly(items: ProductDetailItem[]) {
  return items.some(d => typeof d?.label === 'string' && typeof d.value === 'string' && d.label.trim().toLowerCase() === 'pengiriman' && d.value.trim().replace(/[.!]+$/, '').toLowerCase() === 'hanya ambil di tempat');
}

export function pickupDetails(location: string) {
  const details = [{ label: 'Pengiriman', value: 'Hanya ambil di tempat.' }];
  if (location.trim()) details.push({ label: 'Lokasi pengambilan', value: location.trim() });
  return details;
}

export function orderSteps(kind: ProductType, pickup: boolean) {
  return checkoutStepsForType(kind).filter(step => !(kind === 'physical' && pickup && step.key === 'address'));
}

export function usesOrderPreset(kind: ProductType, pickup: boolean, fields: CheckoutStepConfig[]) {
  const preset = orderSteps(kind, pickup);
  return fields.length === preset.length && fields.every((field, i) => {
    const expected = preset[i];
    if (field.key !== expected.key || field.type !== expected.type || !!field.required !== !!expected.required || field.options?.length) return false;
    return field.label === expected.label || (kind === 'physical' && field.key === 'note' && [
      'Ada catatan untuk pesanan? Ketik lewati jika tidak ada.',
      'Ada catatan untuk pesanan? Ketik *lewati* jika tidak ada.',
    ].includes(field.label));
  });
}

export function setupDetails(kind: SetupKind, draft: SetupProductDraft): ProductDetailItem[] {
  if (kind === 'physical' && draft.pickup) return pickupDetails(draft.pickupLocation);
  return draft.detail.trim() ? [{ label: setupKindsInfo[kind].detail, value: draft.detail.trim() }] : [];
}

export function setupProductData(kind: SetupKind, draft: SetupProductDraft) {
  const fd = new FormData();
  const buttons = defaultButtons().filter(button => draft.checkout || button.action !== 'checkout');
  const steps = orderSteps(kind, draft.pickup);
  const details = setupDetails(kind, draft);
  for (const [key, value] of Object.entries({
    product_type: kind, name: draft.name.trim(), price: draft.price.trim(), description: draft.description.trim(),
    details_json: JSON.stringify(details), buttons_json: JSON.stringify(buttons),
    checkout_steps_json: JSON.stringify(steps), checkout_handoff: 'true',
  })) fd.set(key, value);
  return fd;
}

export function productHasInformation(product: Product) {
  return !!product.name?.trim() && (!!product.price?.trim() || !!product.description?.trim() || !!product.knowledge?.trim()
    || safeParse<ProductDetailItem[]>(product.details_json, []).some(item => item?.label?.trim() && item.value?.trim()));
}

export function productQuestion(product: Pick<Product, 'name' | 'product_type' | 'price' | 'details_json'>) {
  const name = product.name.trim();
  if (product.price?.trim()) return 'Berapa harga ' + name + '?';
  const kind = setupKinds.find(type => product.product_type === type);
  if (kind) {
    const info = setupKindsInfo[kind];
    const details = safeParse<ProductDetailItem[]>(product.details_json, []);
    if (kind === 'physical' && details.some(item => item?.label === 'Lokasi pengambilan' && item.value?.trim())) return 'Di mana saya bisa mengambil ' + name + '?';
    if (details.some(item => item?.label === info.detail && item.value?.trim())) return info.question + ' ' + name + '?';
  }
  return 'Boleh jelaskan ' + name + '?';
}

export type SetupExample = { key: string; updated?: number; title: string; question: string; order?: string };

// The wizard supplies only active, published knowledge. Keep IDs in separate
// namespaces because catalog and FAQ IDs can coincide.
export function setupExamples(products: Product[], active: KnowledgeItem[]): SetupExample[] {
  const examples: SetupExample[] = products.filter(productHasInformation).map(p => ({
    key: 'product-' + p.id, title: p.name.trim(), question: productQuestion(p), updated: Date.parse(p.updated_at || '') || 0,
    order: productAcceptsOrders(p) ? 'Saya mau pesan ' + p.name.trim() : undefined,
  }));
  for (const item of active) {
    const subject = item.question?.trim();
    if (!subject) continue;
    const scope = item.scope?.trim();
    const specific = scope && scope.toLowerCase() !== 'general' && !subject.toLowerCase().includes(scope.toLowerCase());
    const question = specific ? 'Untuk ' + scope + ', ' + subject : subject;
    examples.push({ key: 'knowledge-' + item.id, title: question, question, updated: Date.parse(item.updated_at || '') || 0 });
  }
  // A revised older item or newly published FAQ should lead the examples.
  // Preserve API order on equal dates and on legacy rows without timestamps.
  return examples.sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
}
