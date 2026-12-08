// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

export type ResponseMode = 'short' | 'balanced' | 'detailed';
export const RESPONSE_STYLES = [
  { value: 'short' as const, label: 'Singkat dan jelas', description: 'Inti dan syarat penting, 1–3 kalimat. Maks. 500 karakter.', example: 'Retur maksimal 7 hari dengan bukti pembelian, selama barang belum dipakai.' },
  { value: 'balanced' as const, label: 'Seimbang', description: 'Jawaban inti disertai konteks yang dibutuhkan. Maks. 1.200 karakter.', example: 'Retur dapat diajukan maksimal 7 hari setelah barang diterima. Pastikan barang belum dipakai dan sertakan bukti pembelian.\n\nKirim nomor pesanan untuk memulai pemeriksaan.' },
  { value: 'detailed' as const, label: 'Detail dan terstruktur', description: 'Rincian, syarat, dan langkah dalam poin yang rapi. Maks. 2.600 karakter.', example: 'Syarat retur\n• Maksimal 7 hari setelah diterima.\n• Barang belum dipakai.\n• Sertakan bukti pembelian.\n\nLangkah berikut\nKirim nomor pesanan untuk memulai pemeriksaan.' },
];
export const responseModeLabel = (value?: string) => RESPONSE_STYLES.find(style => style.value === value)?.label || 'Seimbang';

