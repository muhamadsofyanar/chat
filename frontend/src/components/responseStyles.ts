// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

export const ASSISTANT_INSTRUCTION_LIMIT = 6000;
export function instructionLimitError(value: string) {
  return Array.from(value).length > ASSISTANT_INSTRUCTION_LIMIT
    ? 'Instruksi melebihi 6.000 karakter. Ringkas arahan, lalu pindahkan informasi bisnis ke Pengetahuan atau Produk.'
    : '';
}

export type ResponseMode = 'short' | 'balanced' | 'detailed';
export const RESPONSE_STYLES = [
  { value: 'short' as const, label: 'Singkat dan jelas', description: 'Inti dan syarat penting, 1–3 kalimat. Maks. 500 karakter.', example: 'Retur maksimal 7 hari dengan bukti pembelian, selama barang belum dipakai.' },
  { value: 'balanced' as const, label: 'Seimbang', description: 'Jawaban inti disertai konteks yang dibutuhkan. Maks. 1.200 karakter.', example: 'Retur dapat diajukan maksimal 7 hari setelah barang diterima. Pastikan barang belum dipakai dan sertakan bukti pembelian.\n\nKirim nomor pesanan untuk memulai pemeriksaan.' },
  { value: 'detailed' as const, label: 'Detail dan terstruktur', description: 'Rincian, syarat, dan langkah dalam poin yang rapi. Maks. 2.600 karakter.', example: 'Syarat retur\n• Maksimal 7 hari setelah diterima.\n• Barang belum dipakai.\n• Sertakan bukti pembelian.\n\nLangkah berikut\nKirim nomor pesanan untuk memulai pemeriksaan.' },
];
export const responseModeLabel = (value?: string) => RESPONSE_STYLES.find(style => style.value === value)?.label || 'Seimbang';
