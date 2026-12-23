// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

export type BlastProtection = {
  reason?: string;
  review_at?: string;
  samples: number;
  failed: number;
  uncertain: number;
  stops: number;
};

const reasons: Record<string, { title: string; advice: string }> = {
  safety_failures: { title: 'Pengiriman gagal berulang', advice: 'Periksa koneksi dan nomor penerima.' },
  safety_stops: { title: 'Beberapa penerima meminta berhenti', advice: 'Tinjau izin penerima. Kontak yang mengirim STOP akan dilewati.' },
  safety_uncertain: { title: 'Pengiriman belum terkonfirmasi', advice: 'Periksa riwayat chat agar pesan tidak terkirim dua kali.' },
  safety_unavailable: { title: 'Pemeriksaan belum berhasil', advice: 'Perbarui kondisi nomor sebelum mencoba lagi.' },
};

export function protectionReason(reason?: string) {
  return reason && Object.hasOwn(reasons, reason) ? reasons[reason] : undefined;
}

const wib = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', second: '2-digit' });
export function reviewTime(value?: string) {
  const date = Date.parse(value || '');
  return Number.isFinite(date) ? wib.format(date) + ' WIB' : '';
}
