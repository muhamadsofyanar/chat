// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

export const getApiBase = () => `${window.location.origin}/api/v1`;
export const LANGS = ['cURL', 'Node.js', 'PHP', 'Python'] as const;
export type Language = typeof LANGS[number];
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
type Category = 'Pesan' | 'Kontak' | 'Percakapan' | 'Broadcast' | 'OTP' | 'Grup' | 'Sistem';

export type Endpoint = {
  id: string;
  method: Method;
  path: string;
  samplePath?: string;
  title: string;
  description: string;
  category: Category;
  query?: string[];
  notes?: string[];
  body?: Record<string, unknown>;
  response: unknown;
  responseExamples?: Record<string, { summary: string; value: unknown }>;
  responseType?: 'json' | 'binary';
};

export const ENDPOINTS: Endpoint[] = [
  {
    id: 'send-message', method: 'POST', path: '/messages', title: 'Kirim pesan', category: 'Pesan',
    description: 'Kirim teks, gambar, video, dokumen, kartu kontak, atau balasan pesan.',
    notes: [
      'type: text membutuhkan text.',
      'type: image, video, atau document membutuhkan media_url HTTP/HTTPS publik; caption dan filename bersifat opsional.',
      'type: contact membutuhkan contact_number; contact_name bersifat opsional.',
      'reply_to hanya digunakan pada type: text.',
      'message_id terisi untuk teks pribadi tanpa reply_to. Pengiriman media, kartu kontak, balasan, dan pesan grup mengembalikan message_id kosong.',
      'Unduhan media dibatasi 16 MB secara default (mengikuti pengaturan server), timeout 30 detik. Host jaringan internal ditolak.',
    ],
    body: { to: '6281234567890', type: 'text', text: 'Pesanan kamu sudah dikirim.' },
    response: { status: 'sent', to: '6281234567890', type: 'text', message_id: '3EB0...' },
  },
  {
    id: 'message-media', method: 'GET', path: '/messages/:message_id/media', samplePath: '/messages/3EB0ABC123/media',
    title: 'Unduh media pesan', category: 'Pesan', description: 'Ambil media memakai message_id dari event webhook.',
    notes: ['Respons berupa file asli, bukan JSON. Simpan body respons sebagai file atau tampilkan sebagai Blob.'],
    response: 'File biner dengan Content-Type media asli', responseType: 'binary',
  },
  {
    id: 'history-media', method: 'GET', path: '/media/:cid', samplePath: '/media/81',
    title: 'Unduh media dari riwayat', category: 'Pesan',
    description: 'Unduh file media memakai ID baris riwayat pesan milik nomor ini.',
    response: 'File biner dengan Content-Type media asli', responseType: 'binary',
  },
  {
    id: 'message-analysis', method: 'GET', path: '/messages/:message_id/analysis', samplePath: '/messages/3EB0ABC123/analysis',
    title: 'Hasil analisis gambar', category: 'Pesan', description: 'Ambil hasil vision, jawaban alur, kecocokan produk, dan kebutuhan validasi CS dari gambar atau stiker masuk.',
    notes: ['status dapat bernilai pending, completed, atau failed. Hasil yang belum tersedia tetap HTTP 200 dengan nilai kosong/default.'],
    response: { data: { message_id: '3EB0ABC123', from: '6281234567890', status: 'completed', analysis: 'Terlihat sofa warna abu-abu dalam kondisi cukup baik.', answer: 'Sofa abu-abu', product_id: 12, confidence: 0.91, needs_human: false, model: 'openai/gpt-4.1-mini' } },
  },
  {
    id: 'check-number', method: 'POST', path: '/check', title: 'Cek nomor WhatsApp', category: 'Pesan',
    description: 'Periksa maksimal 100 nomor dalam satu permintaan.',
    body: { numbers: ['081234567890', '628987654321'] },
    notes: ['Nomor dengan format tidak valid dilewati; nomor duplikat diperiksa sekali. Jika tidak ada nomor valid setelah normalisasi, data bernilai null. input berisi nomor yang dikirim ke WhatsApp dalam format internasional +kode-negara…, bukan teks input awal.'],
    response: { data: [{ input: '+6281234567890', number: '6281234567890', registered: true }, { input: '+628987654321', number: '628987654321', registered: false }] },
  },
  {
    id: 'list-contacts', method: 'GET', path: '/contacts', samplePath: '/contacts?page=1&per_page=50',
    title: 'Daftar kontak', category: 'Kontak', description: 'Cari dan filter kontak tersimpan.',
    query: ['q: nama atau nomor', 'tags: pencarian substring pada teks tag; bukan daftar kondisi terpisah', 'page: halaman', 'per_page: 1-500'],
    response: { data: [{ number: '6281234567890', name: 'Budi', tags: 'pelanggan' }], meta: { page: 1, per_page: 50, total: 1, total_pages: 1 } },
  },
  {
    id: 'save-contact', method: 'POST', path: '/contacts', title: 'Simpan kontak', category: 'Kontak',
    description: 'Buat kontak baru atau perbarui data jika nomornya sudah ada.',
    notes: ['Untuk kontak yang sudah ada, name, notes, dan tags yang tidak dikirim akan dikosongkan. Gunakan PUT /contacts/{number} untuk pembaruan sebagian.', 'lead_stage opsional: new, cold, warm, hot, customer, atau unqualified. Status yang dikirim lewat API dianggap pilihan manual.'],
    body: { number: '081234567890', name: 'Budi', notes: 'Pelanggan Jakarta', tags: 'pelanggan,vip', lead_stage: 'warm' },
    response: { data: { id: 12, number: '6281234567890', name: 'Budi', tags: 'pelanggan,vip', lead_stage: 'warm', lead_stage_source: 'manual' } },
  },
  {
    id: 'get-contact', method: 'GET', path: '/contacts/:number', samplePath: '/contacts/6281234567890',
    title: 'Detail kontak', category: 'Kontak', description: 'Ambil satu kontak berdasarkan nomor.',
    response: { data: { id: 12, number: '6281234567890', name: 'Budi', notes: 'Pelanggan Jakarta', tags: 'pelanggan,vip', lead_stage: 'warm', lead_stage_source: 'ai', lead_stage_reason: 'Menanyakan harga produk' } },
  },
  {
    id: 'update-contact', method: 'PUT', path: '/contacts/:number', samplePath: '/contacts/6281234567890',
    title: 'Perbarui kontak', category: 'Kontak', description: 'Ubah nama, catatan, tag, atau status CRM tanpa membuat kontak baru.',
    notes: ['Jika lead_stage dikirim, status dikunci sebagai pilihan manual agar tidak langsung ditimpa penilaian AI.'],
    body: { name: 'Budi Santoso', tags: 'pelanggan,vip', lead_stage: 'hot' },
    response: { data: { id: 12, number: '6281234567890', name: 'Budi Santoso', tags: 'pelanggan,vip', lead_stage: 'hot', lead_stage_source: 'manual', lead_stage_locked: true } },
  },
  {
    id: 'delete-contact', method: 'DELETE', path: '/contacts/:number', samplePath: '/contacts/6281234567890',
    title: 'Hapus kontak', category: 'Kontak', description: 'Hapus data kontak tersimpan. Riwayat percakapan tidak ikut dihapus.',
    response: { status: 'deleted', number: '6281234567890' },
  },
  {
    id: 'list-chats', method: 'GET', path: '/chats', samplePath: '/chats?page=1&per_page=50',
    title: 'Daftar percakapan', category: 'Percakapan', description: 'Ambil percakapan terbaru beserta kontak dan status handoff.',
    notes: ['number dapat berupa nomor pribadi atau JID grup. Endpoint riwayat /chats/{number}/messages saat ini hanya mendukung nomor pribadi.'],
    query: ['q: nomor', 'page: halaman', 'per_page: 1-200'],
    response: { data: [{ number: '6281234567890', name: 'Budi', last_at: '2026-07-10T08:00:00Z', last_message: 'Apakah tersedia?', needs_human: false }], meta: { page: 1, per_page: 50, total: 1, total_pages: 1 } },
  },
  {
    id: 'chat-messages', method: 'GET', path: '/chats/:number/messages', samplePath: '/chats/6281234567890/messages?page=1&per_page=50',
    title: 'Riwayat pesan', category: 'Percakapan', description: 'Ambil riwayat percakapan pribadi, urutan ID terbaru lebih dahulu. Pesan gambar menyertakan hasil analisis bila tersedia.',
    notes: ['number harus nomor pribadi, bukan JID grup.', 'Field analisis yang kosong atau bernilai false/0 dapat tidak muncul. wa_msg_id adalah ID pesan WhatsApp; id adalah ID baris riwayat untuk GET /media/{cid}.'],
    query: ['page: halaman', 'per_page: 1-200'],
    response: { data: [{ id: 81, agent_id: 1, sender: '6281234567890', wa_msg_id: '3EB0ABC123', message: 'Apakah tersedia?', reply: 'Tersedia.', media_type: 'image', image_analysis: 'Terlihat sofa abu-abu.', image_analysis_confidence: 0.91, image_analysis_status: 'completed', created_at: '2026-07-10T08:00:00Z' }], meta: { page: 1, per_page: 50, total: 1, total_pages: 1 } },
  },
  {
    id: 'create-broadcast', method: 'POST', path: '/broadcasts', title: 'Buat broadcast', category: 'Broadcast',
    description: 'Kirim pesan massal asinkron dengan jeda, istirahat, opt-out, dan rotasi nomor.',
    notes: ['Maksimal 1.000 penerima per request. Nomor kosong dan duplikat setelah normalisasi dibuang; total adalah jumlah penerima hasil normalisasi.', 'Endpoint ini membuat broadcast teks ke nomor pribadi. Pengiriman asinkron; pantau status dan hasil per penerima.', 'WhatsApp offline mengembalikan HTTP 400 pada endpoint ini.', 'agent_ids opsional dan hanya boleh berisi nomor lain milik akun yang sama serta sedang tersambung.'],
    body: { message: 'Halo {nama}, promo hari ini tersedia.', recipients: [{ number: '6281234567890', name: 'Budi' }], min_delay: 8, max_delay: 15, rest_every: 30, rest_duration: 120 },
    response: { id: 42, total: 1, status: 'pending' },
  },
  {
    id: 'list-broadcasts', method: 'GET', path: '/broadcasts', samplePath: '/broadcasts?page=1&per_page=20',
    title: 'Daftar broadcast', category: 'Broadcast', description: 'Ambil riwayat broadcast dan filter berdasarkan status.',
    query: ['status: pending, running, resuming, interrupted, wa_restricted, cancel_requested, cancelled, done, failed', 'page: halaman', 'per_page: 1-100'],
    response: { data: [{ id: 42, status: 'running', total: 100, sent: 18, failed: 0 }], meta: { page: 1, per_page: 20, total: 1, total_pages: 1 } },
  },
  {
    id: 'broadcast-status', method: 'GET', path: '/broadcasts/:id', samplePath: '/broadcasts/42',
    title: 'Status broadcast', category: 'Broadcast', description: 'Polling progres dan hasil pengiriman broadcast.',
    response: { id: 42, status: 'running', total: 100, sent: 18, failed: 0, skipped: 0 },
  },
  {
    id: 'broadcast-recipients', method: 'GET', path: '/broadcasts/:id/recipients', samplePath: '/broadcasts/42/recipients?page=1&per_page=100',
    title: 'Hasil per penerima', category: 'Broadcast', description: 'Audit nomor yang terkirim, gagal, dilewati, atau masih menunggu.',
    query: ['status: pending, sent, failed, skipped', 'page: halaman', 'per_page: 1-500'],
    response: { data: [{ number: '6281234567890', status: 'sent', error: '' }], meta: { page: 1, per_page: 100, total: 1, total_pages: 1 } },
  },
  {
    id: 'cancel-broadcast', method: 'POST', path: '/broadcasts/:id/cancel', samplePath: '/broadcasts/42/cancel',
    title: 'Batalkan broadcast', category: 'Broadcast', description: 'Minta worker berhenti dengan aman setelah proses aktif selesai.',
    notes: ['pending, interrupted, atau wa_restricted langsung menjadi cancelled.', 'running atau resuming menjadi cancel_requested sampai worker berhenti.', 'Broadcast yang selesai (done, failed, cancelled), sedang cancel_requested, atau berubah status mengembalikan HTTP 409.'],
    response: { status: 'cancel_requested' },
    responseExamples: {
      running: { summary: 'Worker sedang berjalan', value: { status: 'cancel_requested' } },
      pending: { summary: 'Broadcast belum berjalan / sedang dijeda', value: { status: 'cancelled' } },
    },
  },
  {
    id: 'otp-request', method: 'POST', path: '/otp/request', title: 'Kirim OTP', category: 'OTP',
    description: 'Buat dan kirim kode OTP dengan masa berlaku terbatas.',
    notes: ['length: 4-8 digit; nilai di luar rentang memakai 6.', 'minutes: 1-30 menit; nilai di luar rentang memakai 5.', 'Gunakan {code} dan {minutes} pada template message. Jika {code} tidak ada, server memakai template bawaan. Satu nomor hanya dapat meminta OTP sekali per 60 detik.'],
    body: { to: '6281234567890', length: 6, minutes: 5, message: 'Kode verifikasi kamu: {code}. Berlaku {minutes} menit.' },
    response: { status: 'sent', to: '6281234567890', expires_in: 300 },
  },
  {
    id: 'otp-verify', method: 'POST', path: '/otp/verify', title: 'Verifikasi OTP', category: 'OTP',
    description: 'Validasi kode OTP terbaru untuk nomor yang sama.',
    notes: ['Respons tetap HTTP 200 untuk kode benar maupun salah. Periksa field verified.', 'OTP hanya dapat dipakai sekali dan dibatalkan setelah 5 percobaan salah.'],
    body: { to: '6281234567890', code: '123456' }, response: { verified: true },
    responseExamples: {
      valid: { summary: 'Kode valid', value: { verified: true } },
      invalid: { summary: 'Kode salah', value: { verified: false, reason: 'Kode salah.' } },
      expired: { summary: 'Kode kedaluwarsa', value: { verified: false, reason: 'OTP sudah kedaluwarsa.' } },
      missing: { summary: 'Tidak ada kode aktif / sudah dipakai', value: { verified: false, reason: 'Tidak ada OTP aktif untuk nomor ini.' } },
    },
  },
  {
    id: 'list-groups', method: 'GET', path: '/groups', title: 'Daftar grup', category: 'Grup',
    description: 'Ambil grup WhatsApp yang dapat diakses nomor ini.', response: { data: [{ jid: '120363000000@g.us', name: 'Komunitas Pelanggan', participants: 15, bot_is_admin: false }] },
  },
  {
    id: 'group-message', method: 'POST', path: '/groups/:jid/messages', samplePath: '/groups/120363000000@g.us/messages',
    title: 'Kirim ke grup', category: 'Grup', description: 'Kirim teks atau media ke JID grup.',
    notes: ['to di body tidak digunakan; tujuan diambil dari jid pada URL. Kartu kontak tidak didukung untuk grup.', 'reply_to hanya untuk pesan teks. message_id pada respons pengiriman grup saat ini berupa string kosong.'],
    body: { type: 'text', text: 'Pengumuman terbaru untuk anggota grup.' },
    response: { status: 'sent', to: '120363000000@g.us', type: 'text', message_id: '' },
  },
  {
    id: 'status', method: 'GET', path: '/status', title: 'Status nomor', category: 'Sistem',
    description: 'Periksa identitas agent dan koneksi WhatsApp sebelum mengirim.',
    response: { agent_id: 1, number: '628111111111', name: 'CS Utama', connected: true },
  },
];
