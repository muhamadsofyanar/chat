// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

export const getApiBase = () => `${window.location.origin}/api/v1`;
export const LANGS = ['cURL', 'Node.js', 'PHP', 'Python'] as const;
export type Language = typeof LANGS[number];
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
type Category = 'Pesan' | 'Kontak' | 'Percakapan' | 'Broadcast' | 'OTP' | 'Grup' | 'Label & Privasi' | 'Sistem';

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

export const IDEMPOTENT_OPERATIONS = new Set(['send-message', 'group-message', 'forward-message', 'create-broadcast', 'otp-request']);

export const ENDPOINTS: Endpoint[] = [
  {
    id: 'send-message', method: 'POST', path: '/messages', title: 'Kirim pesan', category: 'Pesan',
    description: 'Kirim teks, gambar, video, dokumen, audio, pesan suara, stiker WebP, lokasi, polling, kartu kontak, atau pesan interaktif.',
    notes: [
      'Gunakan JSON untuk teks, lokasi, polling, interaktif, kontak, dan media_url publik. Untuk unggah langsung, gunakan multipart/form-data dengan field file, to, dan type.',
      'Tipe image, video, document, audio, dan sticker mendukung file atau media_url. Gunakan satu sumber media per permintaan. Batas bawaan 16 MB.',
      'view_once hanya berlaku untuk image dan video. link_preview hanya berlaku untuk pesan teks.',
      'Untuk pesan suara gunakan type audio, voice_note true dan Ogg/Opus. Audio dan stiker tidak memakai caption. Stiker harus WebP 512x512.',
      'Kartu kontak memerlukan contact_number. Pesan interaktif (buttons, choices, url, copy, call, location) hanya untuk chat pribadi.',
      'Untuk antrean saat koneksi terputus, gunakan header Prefer dengan nilai respond-async dan Idempotency-Key. HTTP 202 menandakan pesan menunggu. X-Queue-TTL-Seconds menerima 1 hingga 3600 detik, bawaan 900.',
      'Simpan message_id dari respons. Periksa status melalui GET /messages/{message_id}/status.',
      'Gunakan satu Idempotency-Key per transaksi. Permintaan ulang dengan isi yang sama mengembalikan message_id semula dan header Idempotency-Replayed. Jika hasil belum pasti, periksa status sebelum mengirim lagi.',
    ],
    body: { to: '6281234567890', type: 'text', text: 'Pesanan kamu sudah dikirim.' },
    response: { status: 'sent', to: '6281234567890', type: 'text', message_id: '3EB0...' },
  },
  {
    id: 'message-status', method: 'GET', path: '/messages/:message_id/status', samplePath: '/messages/3EB0ABC123/status',
    title: 'Status pengiriman', category: 'Pesan',
    description: 'Periksa pengiriman API atau Blast berdasarkan ID pesan milik nomor pengirim.',
    notes: ['Status pending, sending, sent, delivered, read, played, uncertain, failed, expired, atau cancelled. Status uncertain berarti belum ada kepastian dari WhatsApp. Jangan ulangi dengan kunci baru. Untuk Blast rotasi, gunakan API key nomor yang mengirim pesan.'],
    response: { message_id: '3EB0ABC123', status: 'delivered' },
  },
  {
    id: 'cancel-message', method: 'POST', path: '/messages/:message_id/cancel', samplePath: '/messages/3EB0ABC123/cancel',
    title: 'Batalkan pesan dalam antrean', category: 'Pesan',
    description: 'Batalkan pesan API berstatus pending sebelum proses kirim dimulai. Jika sudah diproses, periksa kembali status pesan.',
    response: { message_id: '3EB0ABC123', status: 'cancelled' },
  },
  {
    id: 'message-media', method: 'GET', path: '/messages/:message_id/media', samplePath: '/messages/3EB0ABC123/media',
    title: 'Unduh media pesan', category: 'Pesan', description: 'Ambil media memakai message_id dari event webhook atau riwayat, termasuk pemulihan media lama bila tersedia.',
    notes: ['Respons berupa file asli, bukan JSON. Simpan body respons sebagai file atau tampilkan sebagai Blob. Jika media lama belum tercache, server mencoba mengunduhnya dari WhatsApp dan meminta unggah ulang dari HP bila kedaluwarsa.'],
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
    id: 'react-message', method: 'POST', path: '/messages/:message_id/reaction', samplePath: '/messages/3EB0ABC123/reaction',
    title: 'Beri atau cabut reaksi emoji', category: 'Pesan',
    description: 'Kirim reaksi emoji pada pesan di chat pribadi atau grup. Kirim emoji kosong untuk mencabut reaksi.',
    body: { to: '6281234567890', emoji: '👍' },
    response: { ok: true, message_id: '3EB0ABC123', to: '6281234567890', emoji: '👍' },
  },
  {
    id: 'edit-message', method: 'POST', path: '/messages/:message_id/edit', samplePath: '/messages/3EB0ABC123/edit',
    title: 'Edit pesan teks', category: 'Pesan',
    description: 'Ubah isi pesan teks yang dikirim oleh nomor ini kurang dari 15 menit lalu.',
    body: { to: '6281234567890', text: 'Pesanan kamu sudah kami kirim hari ini.' },
    response: { ok: true, message_id: '3EB0ABC123', to: '6281234567890', text: 'Pesanan kamu sudah kami kirim hari ini.', edited_at: '2026-10-10T09:15:00Z' },
  },
  {
    id: 'revoke-message', method: 'POST', path: '/messages/:message_id/revoke', samplePath: '/messages/3EB0ABC123/revoke',
    title: 'Tarik pesan untuk semua', category: 'Pesan',
    description: 'Hapus pesan terkirim milik nomor ini untuk semua orang pada percakapan terkait.',
    body: { to: '6281234567890' },
    response: { ok: true, message_id: '3EB0ABC123', to: '6281234567890', revoked: true },
  },
  {
    id: 'pin-message', method: 'POST', path: '/messages/:message_id/pin', samplePath: '/messages/3EB0ABC123/pin',
    title: 'Sematkan atau lepas sematan pesan', category: 'Pesan',
    description: 'Sematkan pesan selama 1, 7, atau 30 hari, atau kirim days: 0 untuk melepas sematan.',
    body: { to: '6281234567890', days: 7 },
    response: { ok: true, message_id: '3EB0ABC123', to: '6281234567890', pinned: true, days: 7 },
  },
  {
    id: 'star-message', method: 'POST', path: '/messages/:message_id/star', samplePath: '/messages/3EB0ABC123/star',
    title: 'Bintangi pesan', category: 'Pesan',
    description: 'Tandai atau hapus bintang pada pesan di percakapan.',
    body: { to: '6281234567890', starred: true },
    response: { ok: true, message_id: '3EB0ABC123', to: '6281234567890', starred: true },
  },
  {
    id: 'forward-message', method: 'POST', path: '/messages/:message_id/forward', samplePath: '/messages/3EB0ABC123/forward',
    title: 'Teruskan pesan', category: 'Pesan',
    description: 'Teruskan pesan teks atau media dari satu percakapan ke nomor pribadi atau grup lain.',
    notes: ['Mendukung Idempotency-Key untuk mencegah penerusan ganda. Tujuan to harus berbeda dari asal from.'],
    body: { from: '6281234567890', to: '6289876543210' },
    response: { status: 'sent', from: '6281234567890', to: '6289876543210', message_id: '3EB0DEF456' },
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
    notes: ['number dapat berupa nomor pribadi atau JID grup.'],
    query: ['q: nomor', 'page: halaman', 'per_page: 1-200'],
    response: { data: [{ number: '6281234567890', name: 'Budi', last_at: '2026-07-10T08:00:00Z', last_message: 'Apakah tersedia?', needs_human: false }], meta: { page: 1, per_page: 50, total: 1, total_pages: 1 } },
  },
  {
    id: 'chat-messages', method: 'GET', path: '/chats/:number/messages', samplePath: '/chats/6281234567890/messages?page=1&per_page=50',
    title: 'Riwayat pesan', category: 'Percakapan', description: 'Ambil riwayat percakapan pribadi atau grup, urutan ID terbaru lebih dahulu. Pesan gambar menyertakan hasil analisis bila tersedia.',
    notes: ['number dapat berupa nomor pribadi atau JID grup (@g.us).', 'Field analisis yang kosong atau bernilai false/0 dapat tidak muncul. wa_msg_id adalah ID pesan WhatsApp; id adalah ID baris riwayat untuk GET /media/{cid}.'],
    query: ['page: halaman', 'per_page: 1-200'],
    response: { data: [{ id: 81, agent_id: 1, sender: '6281234567890', wa_msg_id: '3EB0ABC123', message: 'Apakah tersedia?', reply: 'Tersedia.', media_type: 'image', image_analysis: 'Terlihat sofa abu-abu.', image_analysis_confidence: 0.91, image_analysis_status: 'completed', created_at: '2026-07-10T08:00:00Z' }], meta: { page: 1, per_page: 50, total: 1, total_pages: 1 } },
  },
  {
    id: 'chat-read', method: 'POST', path: '/chats/:number/read', samplePath: '/chats/6281234567890/read',
    title: 'Tandai chat dibaca/belum dibaca', category: 'Percakapan',
    description: 'Ubah status baca percakapan di WhatsApp dan sinkronkan dengan Inbox.',
    body: { read: true },
    response: { ok: true, chat: '6281234567890', read: true },
  },
  {
    id: 'chat-typing', method: 'POST', path: '/chats/:number/typing', samplePath: '/chats/6281234567890/typing',
    title: 'Kirim status mengetik/merekam', category: 'Percakapan',
    description: 'Tampilkan indikator mengetik atau merekam suara sementara pada percakapan tujuan.',
    body: { active: true, recording: false },
    response: { ok: true, chat: '6281234567890', active: true, recording: false },
  },
  {
    id: 'chat-pin', method: 'POST', path: '/chats/:number/pin', samplePath: '/chats/6281234567890/pin',
    title: 'Sematkan percakapan', category: 'Percakapan',
    description: 'Sematkan atau lepas sematan percakapan di WhatsApp.',
    body: { pinned: true },
    response: { ok: true, chat: '6281234567890', pinned: true },
  },
  {
    id: 'chat-archive', method: 'POST', path: '/chats/:number/archive', samplePath: '/chats/6281234567890/archive',
    title: 'Arsipkan percakapan', category: 'Percakapan',
    description: 'Arsipkan atau keluarkan percakapan dari arsip di WhatsApp.',
    body: { archived: true },
    response: { ok: true, chat: '6281234567890', archived: true },
  },
  {
    id: 'chat-disappearing', method: 'POST', path: '/chats/:number/disappearing', samplePath: '/chats/6281234567890/disappearing',
    title: 'Atur pesan sementara', category: 'Percakapan',
    description: 'Atur durasi pesan sementara (0 = nonaktif, 1, 7, atau 90 hari).',
    body: { days: 7 },
    response: { ok: true, chat: '6281234567890', days: 7 },
  },
  {
    id: 'chat-labels', method: 'GET', path: '/chats/:number/labels', samplePath: '/chats/6281234567890/labels',
    title: 'Label percakapan', category: 'Percakapan',
    description: 'Ambil daftar label WhatsApp beserta status keanggotaan pada percakapan ini.',
    response: { data: [{ label_id: '1', name: 'VIP', color: 2, count: 5, member: true }] },
  },
  {
    id: 'set-chat-label', method: 'POST', path: '/chats/:number/labels', samplePath: '/chats/6281234567890/labels',
    title: 'Pasang atau lepas label chat', category: 'Percakapan',
    description: 'Tambahkan atau cabut label WhatsApp pada percakapan ini (khusus akun yang mendukung label).',
    body: { label_id: '1', labeled: true },
    response: { ok: true, chat: '6281234567890', label_id: '1', labeled: true },
  },
  {
    id: 'create-broadcast', method: 'POST', path: '/broadcasts', title: 'Buat broadcast', category: 'Broadcast',
    description: 'Kirim pesan massal asinkron dengan jeda, istirahat, opt-out, dan rotasi nomor.',
    notes: ['Gunakan Idempotency-Key yang sama saat mengulangi permintaan pembuatan broadcast yang sama.', 'Maksimal 1.000 penerima per request. Nomor kosong dan duplikat setelah normalisasi dibuang; total adalah jumlah penerima hasil normalisasi.', 'Endpoint ini membuat broadcast teks ke nomor pribadi. Pengiriman asinkron; pantau status dan hasil per penerima.', 'WhatsApp offline mengembalikan HTTP 400 pada endpoint ini.', 'agent_ids opsional dan hanya boleh berisi nomor lain milik akun yang sama serta sedang tersambung.'],
    body: { message: 'Halo {nama}, promo hari ini tersedia.', recipients: [{ number: '6281234567890', name: 'Budi' }], min_delay: 8, max_delay: 15, rest_every: 30, rest_duration: 120 },
    response: { id: 42, total: 1, status: 'pending' },
  },
  {
    id: 'list-broadcasts', method: 'GET', path: '/broadcasts', samplePath: '/broadcasts?page=1&per_page=20',
    title: 'Daftar broadcast', category: 'Broadcast', description: 'Ambil riwayat broadcast dan filter berdasarkan status.',
    query: ['status: pending, running, resuming, interrupted, wa_restricted, cancel_requested, cancelled, done, failed, expired', 'page: halaman', 'per_page: 1-100'],
    response: { data: [{ id: 42, status: 'running', total: 100, sent: 18, failed: 0, skipped: 0, uncertain: 1 }], meta: { page: 1, per_page: 20, total: 1, total_pages: 1 } },
  },
  {
    id: 'broadcast-status', method: 'GET', path: '/broadcasts/:id', samplePath: '/broadcasts/42',
    title: 'Status broadcast', category: 'Broadcast', description: 'Polling progres dan hasil pengiriman broadcast.',
    notes: ['Status expired berarti batas waktu pengiriman terlewat. Penerima yang masih menunggu dihitung sebagai skipped. Hasil pengiriman sebelumnya tetap tercatat.'],
    response: { id: 42, status: 'running', total: 100, sent: 18, failed: 0, skipped: 0, uncertain: 1 },
  },
  {
    id: 'broadcast-recipients', method: 'GET', path: '/broadcasts/:id/recipients', samplePath: '/broadcasts/42/recipients?page=1&per_page=100',
    title: 'Hasil per penerima', category: 'Broadcast', description: 'Audit nomor yang terkirim, gagal, dilewati, atau masih menunggu.',
    query: ['status: pending, sending, uncertain, sent, failed, skipped', 'page: halaman', 'per_page: 1-500'],
    response: { data: [{ number: '6281234567890', status: 'sent', message_id: '3EB0ABC123', delivery_status: 'read', error: '' }], meta: { page: 1, per_page: 100, total: 1, total_pages: 1 } },
  },
  {
    id: 'cancel-broadcast', method: 'POST', path: '/broadcasts/:id/cancel', samplePath: '/broadcasts/42/cancel',
    title: 'Batalkan broadcast', category: 'Broadcast', description: 'Minta worker berhenti dengan aman setelah proses aktif selesai.',
    notes: ['pending, interrupted, atau wa_restricted langsung menjadi cancelled.', 'running atau resuming menjadi cancel_requested sampai worker berhenti.', 'Broadcast yang selesai (done, failed, cancelled, expired), sedang cancel_requested, atau berubah status mengembalikan HTTP 409.'],
    response: { status: 'cancel_requested' },
    responseExamples: {
      running: { summary: 'Worker sedang berjalan', value: { status: 'cancel_requested' } },
      pending: { summary: 'Broadcast belum berjalan / sedang dijeda', value: { status: 'cancelled' } },
    },
  },
  {
    id: 'otp-request', method: 'POST', path: '/otp/request', title: 'Kirim OTP', category: 'OTP',
    description: 'Buat dan kirim kode OTP dengan masa berlaku terbatas.',
    notes: ['length: 4-8 digit; nilai di luar rentang memakai 6.', 'minutes: 1-30 menit; nilai di luar rentang memakai 5.', 'Gunakan {code} dan {minutes} pada template message. Jika {code} tidak ada, server memakai template bawaan. Satu nomor hanya dapat meminta OTP sekali per 60 detik.', 'Gunakan Idempotency-Key untuk mengulang permintaan yang terputus. Kunci yang sama tidak membuat kode baru atau memperpanjang masa berlaku.'],
    body: { to: '6281234567890', length: 6, minutes: 5, message: 'Kode verifikasi kamu: {code}. Berlaku {minutes} menit.' },
    response: { status: 'sent', to: '6281234567890', message_id: '3EB0ABC123', expires_in: 300 },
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
    id: 'create-group', method: 'POST', path: '/groups', title: 'Buat grup baru', category: 'Grup',
    description: 'Buat grup WhatsApp baru dan tambahkan peserta awal.',
    body: { name: 'Pelanggan VIP', participants: ['6281234567890'] },
    response: { data: { group: '120363000000@g.us', failed: 0 } },
  },
  {
    id: 'get-group', method: 'GET', path: '/groups/:jid', samplePath: '/groups/120363000000@g.us',
    title: 'Detail grup & anggota', category: 'Grup',
    description: 'Ambil informasi lengkap grup, pengaturan, anggota, dan permintaan bergabung (memerlukan hak admin grup).',
    response: { data: { group: '120363000000@g.us', name: 'Komunitas Pelanggan', topic: 'Info promo', locked: false, announce: false, approval: false, members: [{ id: '6281234567890@s.whatsapp.net', number: '6281234567890', admin: true }], requests: [] } },
  },
  {
    id: 'update-group', method: 'PUT', path: '/groups/:jid', samplePath: '/groups/120363000000@g.us',
    title: 'Ubah pengaturan grup', category: 'Grup',
    description: 'Ubah nama, deskripsi (topic), kunci edit info (locked), mode pengumuman (announce), atau persetujuan anggota baru (approval).',
    body: { name: 'Komunitas Pelanggan 2026', announce: false },
    response: { ok: true, group: '120363000000@g.us' },
  },
  {
    id: 'group-message', method: 'POST', path: '/groups/:jid/messages', samplePath: '/groups/120363000000@g.us/messages',
    title: 'Kirim ke grup', category: 'Grup', description: 'Kirim teks (termasuk mentions & link_preview), media, stiker, lokasi, atau polling ke JID grup.',
    notes: ['Tujuan diambil dari JID pada URL. Kartu kontak dan pesan interaktif tidak didukung untuk grup.', 'Teks grup mendukung array mentions (nomor telepon atau JID anggota) dan reply_to. Simpan message_id untuk mengecek status. Gunakan Idempotency-Key per transaksi.'],
    body: { type: 'text', text: 'Pengumuman terbaru untuk anggota grup.' },
    response: { status: 'sent', to: '120363000000@g.us', type: 'text', message_id: '3EB0ABC123' },
  },
  {
    id: 'group-invite-link', method: 'GET', path: '/groups/:jid/invite-link', samplePath: '/groups/120363000000@g.us/invite-link',
    title: 'Ambil tautan undangan grup', category: 'Grup',
    description: 'Dapatkan tautan undangan WhatsApp untuk grup terkait.',
    response: { data: { group: '120363000000@g.us', link: 'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv', can_reset_invite: true } },
  },
  {
    id: 'reset-group-invite-link', method: 'POST', path: '/groups/:jid/invite-link/reset', samplePath: '/groups/120363000000@g.us/invite-link/reset',
    title: 'Ganti tautan undangan grup', category: 'Grup',
    description: 'Cabut tautan lama dan buat tautan undangan grup baru (memerlukan admin grup).',
    response: { data: { group: '120363000000@g.us', link: 'https://chat.whatsapp.com/ZyXwVuTsRqPoNmLkJiHgFe', can_reset_invite: true } },
  },
  {
    id: 'leave-group', method: 'POST', path: '/groups/:jid/leave', samplePath: '/groups/120363000000@g.us/leave',
    title: 'Keluar dari grup', category: 'Grup',
    description: 'Keluarkan nomor WhatsApp aktif dari grup terkait.',
    response: { ok: true, group: '120363000000@g.us' },
  },
  {
    id: 'group-participants', method: 'POST', path: '/groups/:jid/participants', samplePath: '/groups/120363000000@g.us/participants',
    title: 'Kelola anggota grup', category: 'Grup',
    description: 'Tambah, keluarkan, jadikan admin, cabut admin, setujui, atau tolak permintaan bergabung anggota grup.',
    body: { action: 'add', participants: ['6281234567890'] },
    response: { ok: true, group: '120363000000@g.us', action: 'add', failed: 0 },
  },
  {
    id: 'join-group', method: 'POST', path: '/group-invites/join',
    title: 'Pratinjau atau gabung grup via tautan', category: 'Grup',
    description: 'Periksa info undangan grup (preview: true) atau langsung bergabung memakai kode/tautan undangan WhatsApp.',
    body: { code: 'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv', preview: false },
    response: { data: { group: '120363000000@g.us', name: 'Komunitas Pelanggan', count: 25, state: 'joined' } },
  },
  {
    id: 'list-labels', method: 'GET', path: '/labels', title: 'Daftar label WhatsApp', category: 'Label & Privasi',
    description: 'Ambil daftar label WhatsApp Business yang tersinkron beserta jumlah chatnya.',
    response: { data: [{ label_id: '1', name: 'VIP', color: 2, count: 5 }] },
  },
  {
    id: 'create-label', method: 'POST', path: '/labels', title: 'Buat label WhatsApp', category: 'Label & Privasi',
    description: 'Buat label baru di WhatsApp Business.',
    body: { name: 'Follow Up', color: 3 },
    response: { data: { label_id: '4', name: 'Follow Up', color: 3, count: 0 } },
  },
  {
    id: 'sync-labels', method: 'POST', path: '/labels/sync', title: 'Sinkronkan label WhatsApp', category: 'Label & Privasi',
    description: 'Tarik ulang seluruh daftar label dan keanggotaannya dari WhatsApp.',
    response: { data: [{ label_id: '1', name: 'VIP', color: 2, count: 5 }], synced_at: '2026-10-10T09:20:00Z', labels: 1, contacts: 5 },
  },
  {
    id: 'list-blocklist', method: 'GET', path: '/blocklist', title: 'Daftar kontak diblokir', category: 'Label & Privasi',
    description: 'Ambil daftar nomor atau entitas yang sedang diblokir oleh nomor WhatsApp ini.',
    response: { data: [{ key: '0123456789abcdef0123456789abcdef', number: '6281234567890', name: 'Spam' }] },
  },
  {
    id: 'set-blocklist', method: 'POST', path: '/blocklist', title: 'Blokir atau buka blokir kontak', category: 'Label & Privasi',
    description: 'Blokir nomor baru atau buka blokir berdasarkan number atau key dari GET /blocklist.',
    body: { number: '6281234567890', blocked: true },
    response: { ok: true, number: '6281234567890', blocked: true },
  },
  {
    id: 'list-calls', method: 'GET', path: '/calls', samplePath: '/calls?page=1&per_page=50',
    title: 'Riwayat panggilan', category: 'Label & Privasi',
    description: 'Ambil riwayat panggilan suara dan video yang tercatat pada nomor ini.',
    query: ['filter: missed untuk menyaring panggilan tak terjawab', 'page: halaman', 'per_page: 1-200'],
    response: { data: [{ id: 101, sender: '6281234567890', kind: 'voice', status: 'missed', incoming: true, at: '2026-10-10T09:10:00Z' }], meta: { page: 1, per_page: 50, total: 1, total_pages: 1 } },
  },
  {
    id: 'reject-call', method: 'POST', path: '/calls/:call_id/reject', samplePath: '/calls/CALL123456/reject',
    title: 'Tolak panggilan masuk aktif', category: 'Label & Privasi',
    description: 'Tolak panggilan WhatsApp yang sedang berdering menggunakan call_id dari event webhook call.offer.',
    response: { ok: true, call_id: 'CALL123456', from: '6281234567890' },
  },
  {
    id: 'status', method: 'GET', path: '/status', title: 'Status nomor', category: 'Sistem',
    description: 'Antrean opsional tersedia dengan header Prefer bernilai respond-async dan Idempotency-Key. Periksa identitas agent, koneksi, dan pembatasan WhatsApp sebelum mengirim.',
    notes: ['reachout_limited menandakan batas untuk memulai percakapan baru. temporary_ban menghentikan semua pengiriman melalui API dan Blast. Waktu berakhir dapat kosong apabila WhatsApp tidak menyediakannya.'],
    response: { agent_id: 1, number: '628111111111', name: 'CS Utama', connected: true, status: 'connected', health: {
      last_connected_at: '2026-10-10T09:10:00+07:00', last_disconnected_at: '2026-10-10T09:08:00+07:00', last_reason: 'disconnected',
      reconnect_day: '2026-10-10', reconnects_today: 1, temporary_ban: false, ban_until: null, reachout_limited: false, reachout_until: null,
    } },
  },
  {
    id: 'openapi-spec', method: 'GET', path: '/openapi.json', title: 'Spesifikasi OpenAPI JSON', category: 'Sistem',
    description: 'Ambil dokumen OpenAPI 3.0.3 terbaru langsung dari server untuk impor ke Postman, n8n, atau generator SDK.',
    response: { openapi: '3.0.3', info: { title: 'ChatLoop REST API', version: '1.1.0' } },
  },
];
