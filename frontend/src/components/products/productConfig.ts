// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import type { CheckoutStepConfig, CheckoutStepType, ProductButtonAction, ProductButtonConfig, ProductDetailItem, ProductType } from '../../types';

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
      if (Array.isArray(parsed) && parsed.length) return parsed as ProductDetailItem[];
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

export function legacyPhysicalSteps(): CheckoutStepConfig[] {
  return [
    { key: 'quantity', label: 'Mau pesan berapa?', type: 'number', required: true },
    { key: 'customer_name', label: 'Pesanan ini atas nama siapa?', type: 'text', required: true },
    { key: 'address', label: 'Kirim ke alamat lengkap mana?', type: 'text', required: true },
    { key: 'note', label: 'Ada catatan untuk pesanan? Ketik lewati jika tidak ada.', type: 'text', required: false },
  ];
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
