// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

export function whatsappStatusLabel(status?: string) {
  switch (status) {
    case 'connected': return 'Online';
    case 'connecting': return 'Menyambung…';
    case 'checking': return 'Memeriksa…';
    case 'qr': return 'Scan QR';
    case 'pairing': return 'Kode penautan';
    case 'expired': return 'Kode kedaluwarsa';
    case 'pair_error': return 'Penautan belum berhasil';
    case 'session_replaced': return 'Sesi dipakai di tempat lain';
    case 'client_outdated': return 'Klien perlu diperbarui';
    case 'restricted': return 'Akun dibatasi WhatsApp';
    case 'connect_failed': return 'Koneksi ditolak WhatsApp';
    case 'disconnected': return 'Offline';
    default: return 'Status belum tersedia';
  }
}
