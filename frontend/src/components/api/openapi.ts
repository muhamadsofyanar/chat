// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { ENDPOINTS, IDEMPOTENT_OPERATIONS, type Endpoint } from './reference.ts';

type Schema = {
  type?: string;
  properties?: Record<string, Schema>;
  additionalProperties?: Schema | boolean;
  items?: Schema;
  required?: string[];
  description?: string;
  example?: unknown;
  enum?: (string | number | boolean)[];
  format?: string;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  minProperties?: number;
  default?: unknown;
  oneOf?: Schema[];
  anyOf?: Schema[];
  pattern?: string;
  nullable?: boolean;
  not?: Schema;
};

// Examples describe response shapes; request validation is defined explicitly below.
function exampleSchema(value: unknown): Schema {
  if (value === null) return {};
  if (Array.isArray(value)) return { type: 'array', items: value.length ? exampleSchema(value[0]) : {} };
  if (typeof value === 'object') return {
    type: 'object',
    properties: Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, exampleSchema(item)])),
  };
  return { type: typeof value === 'number' && Number.isInteger(value) ? 'integer' : typeof value, example: value };
}

const phone: Schema = { type: 'string', pattern: '[0-9]', description: 'Nomor pribadi dengan kode negara, misalnya +65…, +81…, +62…, atau digit internasional. Awalan 00 diterima. Format lokal 0… dianggap Indonesia. Nomor berawalan 8 tidak otomatis ditambah 62. Hasil normalisasi 7–15 digit; bukan verifikasi terdaftar di WhatsApp.', example: '6281234567890' };
const chatTarget: Schema = { type: 'string', pattern: '\\S', description: 'Nomor WhatsApp pribadi dengan kode negara atau JID grup (@g.us).', example: '6281234567890' };
const contactProperties: Record<string, Schema> = {
  name: { type: 'string', description: 'Nama kontak.' },
  notes: { type: 'string', description: 'Catatan tentang kontak.' },
  tags: { type: 'string', description: 'Tag dipisahkan koma.', example: 'pelanggan,vip' },
  lead_stage: { type: 'string', enum: ['new', 'cold', 'warm', 'hot', 'customer', 'unqualified'], description: 'Pilihan manual; tidak ditimpa penilaian AI.' },
};

const locationObject: Schema = {
  type: 'object',
  required: ['latitude', 'longitude'],
  properties: {
    name: { type: 'string', description: 'Nama lokasi opsional (maksimal 120 karakter).' },
    latitude: { type: 'number', minimum: -90, maximum: 90 },
    longitude: { type: 'number', minimum: -180, maximum: 180 },
  },
};

const pollObject: Schema = {
  type: 'object',
  required: ['question', 'options'],
  properties: {
    question: { type: 'string', pattern: '\\S', description: 'Pertanyaan polling (maksimal 255 karakter).' },
    options: { type: 'array', minItems: 2, maxItems: 12, items: { type: 'string', pattern: '\\S' }, description: '2 sampai 12 pilihan unik.' },
    multiple: { type: 'boolean', default: false, description: 'Izinkan penerima memilih lebih dari satu opsi.' },
  },
};

const interactiveObject: Schema = {
  type: 'object',
  required: ['kind', 'body'],
  properties: {
    kind: { type: 'string', enum: ['buttons', 'choices', 'url', 'copy', 'call', 'location'] },
    body: { type: 'string', pattern: '\\S', description: 'Isi teks utama pesan interaktif.' },
    footer: { type: 'string', description: 'Teks footer opsional (untuk buttons).' },
    label: { type: 'string', description: 'Label tombol atau daftar (wajib untuk choices, url, copy, call).' },
    value: { type: 'string', description: 'URL http/https, kode salin, atau nomor telepon (untuk url, copy, call).' },
    buttons: {
      type: 'array', minItems: 1, maxItems: 3,
      items: { type: 'object', required: ['id', 'text'], properties: { id: { type: 'string', pattern: '\\S' }, text: { type: 'string', pattern: '\\S' } } },
    },
    choices: {
      type: 'array', minItems: 2, maxItems: 10,
      items: { type: 'object', required: ['id', 'title'], properties: { id: { type: 'string', pattern: '\\S' }, title: { type: 'string', pattern: '\\S' } } },
    },
  },
};

function messageSchema(group: boolean): Schema {
  const common: Record<string, Schema> = group ? {} : { to: phone };
  const required = group ? [] : ['to'];
  const noAttachment: Record<string, Schema> = {
    media_url: { type: 'string', enum: [''] },
    voice_note: { type: 'boolean', enum: [false] },
    audio_seconds: { type: 'integer', minimum: 0, maximum: 0 },
    view_once: { type: 'boolean', enum: [false] },
  };
  return {
    oneOf: [
      { type: 'object', required: [...required, 'text'], properties: {
        ...common, ...noAttachment,
        type: { type: 'string', enum: ['text'], default: 'text' },
        text: { type: 'string', pattern: '\\S', description: 'Isi pesan WhatsApp; tidak boleh kosong atau hanya spasi.' },
        reply_to: { type: 'string', description: 'Opsional: message_id yang ingin dibalas.' },
        link_preview: { type: 'boolean', default: false, description: 'Sertakan pratinjau tautan pertama pada teks.' },
        ...(group ? { mentions: { type: 'array', maxItems: 100, items: { type: 'string', pattern: '\\S' }, description: 'Daftar nomor atau JID anggota grup yang disebut.' } } : {}),
      } },
      { type: 'object', required: [...required, 'type', 'media_url'], properties: {
        ...common,
        type: { type: 'string', enum: ['image', 'video', 'document', 'audio', 'sticker'] },
        reply_to: { type: 'string', description: 'ID pesan yang ingin dibalas.' },
        voice_note: { type: 'boolean', description: 'Khusus audio Ogg/Opus.' },
        audio_seconds: { type: 'integer', minimum: 0, maximum: 7200 },
        view_once: { type: 'boolean', description: 'Khusus image dan video sekali lihat.' },
        media_url: { type: 'string', format: 'uri', pattern: '^https?://', description: 'URL HTTP/HTTPS publik file media. HTTPS disarankan; host jaringan internal ditolak.' },
        caption: { type: 'string', description: 'Keterangan media (tidak berlaku untuk audio/stiker).' },
        filename: { type: 'string', description: 'Nama file dokumen.' },
        text: { type: 'string', description: 'Dipakai sebagai caption jika caption kosong.' },
      }, anyOf: [
        { properties: { type: { enum: ['audio', 'sticker'] }, caption: { enum: [''] }, text: { enum: [''] }, view_once: { enum: [false] } } },
        { properties: { type: { enum: ['image', 'video'] }, voice_note: { enum: [false] }, audio_seconds: { maximum: 0 } } },
        { properties: { type: { enum: ['document'] }, voice_note: { enum: [false] }, audio_seconds: { maximum: 0 }, view_once: { enum: [false] } } },
      ] },
      { type: 'object', required: [...required, 'type', 'location'], properties: {
        ...common, ...noAttachment,
        type: { type: 'string', enum: ['location'] },
        location: locationObject,
      } },
      { type: 'object', required: [...required, 'type', 'poll'], properties: {
        ...common, ...noAttachment,
        type: { type: 'string', enum: ['poll'] },
        poll: pollObject,
      } },
      ...(!group ? [
        { type: 'object', required: ['to', 'type', 'contact_number'], properties: {
          ...common, ...noAttachment, reply_to: { type: 'string', enum: [''] },
          type: { type: 'string', enum: ['contact'] },
          contact_number: phone,
          contact_name: { type: 'string', description: 'Nama pada kartu kontak.' },
          text: { type: 'string', description: 'Pesan pengantar kartu kontak.' },
        } } as Schema,
        { type: 'object', required: ['to', 'type', 'interactive'], properties: {
          ...common, ...noAttachment, reply_to: { type: 'string', enum: [''] },
          type: { type: 'string', enum: ['interactive'] },
          interactive: interactiveObject,
        } } as Schema,
      ] : []),
    ],
  };
}

function uploadSchema(group: boolean): Schema {
  const media = messageSchema(group).oneOf![1];
  const properties = { ...media.properties };
  delete properties.media_url;
  return { type: 'object', required: [...(group ? [] : ['to']), 'type', 'file'], anyOf: media.anyOf, not: { required: ['media_url'] },
    properties: { ...properties, file: { type: 'string', format: 'binary', description: 'Lampiran hingga 16 MB secara bawaan (stiker WebP 512x512 maksimal 500 KB).' } } };
}

function requestSchema(endpoint: Endpoint): Schema {
  switch (endpoint.id) {
    case 'send-message': return messageSchema(false);
    case 'group-message': return messageSchema(true);
    case 'react-message': return { type: 'object', required: ['to'], properties: { to: chatTarget, emoji: { type: 'string', description: 'Satu emoji reaksi, atau string kosong untuk mencabut.' } } };
    case 'edit-message': return { type: 'object', required: ['to', 'text'], properties: { to: chatTarget, text: { type: 'string', pattern: '\\S' } } };
    case 'revoke-message': return { type: 'object', required: ['to'], properties: { to: chatTarget } };
    case 'pin-message': return { type: 'object', required: ['to', 'days'], properties: { to: chatTarget, days: { type: 'integer', enum: [0, 1, 7, 30] } } };
    case 'star-message': return { type: 'object', required: ['to', 'starred'], properties: { to: chatTarget, starred: { type: 'boolean' } } };
    case 'forward-message': return { type: 'object', required: ['from', 'to'], properties: { from: chatTarget, to: chatTarget } };
    case 'check-number': return { type: 'object', required: ['numbers'], properties: {
      numbers: { type: 'array', items: phone, minItems: 1, maxItems: 100 },
    } };
    case 'save-contact': return { type: 'object', required: ['number'], properties: { number: phone, ...contactProperties } };
    case 'update-contact': return { type: 'object', anyOf: Object.keys(contactProperties).map(name => ({ required: [name] })), properties: contactProperties };
    case 'chat-read': return { type: 'object', required: ['read'], properties: { read: { type: 'boolean' } } };
    case 'chat-typing': return { type: 'object', required: ['active'], properties: { active: { type: 'boolean' }, recording: { type: 'boolean', default: false } } };
    case 'chat-pin': return { type: 'object', required: ['pinned'], properties: { pinned: { type: 'boolean' } } };
    case 'chat-archive': return { type: 'object', required: ['archived'], properties: { archived: { type: 'boolean' } } };
    case 'chat-disappearing': return { type: 'object', required: ['days'], properties: { days: { type: 'integer', enum: [0, 1, 7, 90] } } };
    case 'set-chat-label': return { type: 'object', required: ['label_id', 'labeled'], properties: { label_id: { type: 'string', pattern: '\\S' }, labeled: { type: 'boolean' } } };
    case 'create-group': return { type: 'object', required: ['name', 'participants'], properties: { name: { type: 'string', pattern: '\\S' }, participants: { type: 'array', minItems: 1, maxItems: 256, items: phone } } };
    case 'update-group': return { type: 'object', minProperties: 1, properties: { name: { type: 'string' }, topic: { type: 'string' }, locked: { type: 'boolean' }, announce: { type: 'boolean' }, approval: { type: 'boolean' } } };
    case 'group-participants': return { type: 'object', required: ['action', 'participants'], properties: { action: { type: 'string', enum: ['add', 'remove', 'promote', 'demote', 'approve', 'reject'] }, participants: { type: 'array', minItems: 1, maxItems: 256, items: { type: 'string', pattern: '\\S' } } } };
    case 'join-group': return { type: 'object', required: ['code'], properties: { code: { type: 'string', pattern: '\\S' }, preview: { type: 'boolean', default: false } } };
    case 'create-label': return { type: 'object', required: ['name'], properties: { name: { type: 'string', pattern: '\\S' }, color: { type: 'integer', minimum: 0, maximum: 19 } } };
    case 'set-blocklist': return { type: 'object', required: ['blocked'], anyOf: [{ required: ['number'] }, { required: ['key'] }], properties: { number: phone, key: { type: 'string' }, blocked: { type: 'boolean' } } };
    case 'create-broadcast': return { type: 'object', required: ['message', 'recipients'], properties: {
      message: { type: 'string', pattern: '\\S', description: 'Isi pesan; {nama}, {nomor}, dan variabel tambahan diganti data setiap penerima. Semua variabel yang digunakan wajib memiliki nilai. Tidak boleh kosong atau hanya spasi.' },
      recipients: { type: 'array', minItems: 1, maxItems: 1000, items: { type: 'object', required: ['number'], properties: { number: phone, name: { type: 'string' }, variables: { type: 'object', description: 'Nilai variabel per penerima, misalnya {paket} atau {tagihan}. Nama variabel memakai huruf kecil, angka, dan garis bawah.', additionalProperties: { type: 'string' }, example: { paket: 'Reguler', tagihan: 'Rp5000000' } } } } },
      min_delay: { type: 'integer', description: 'Jeda minimum dalam detik. Nilai di bawah 8 dinaikkan menjadi 8.', default: 8 },
      max_delay: { type: 'integer', description: 'Jeda maksimum dalam detik. Jika lebih kecil dari minimum hasil normalisasi, dipakai minimum + 20.', default: 28 },
      rest_every: { type: 'integer', description: 'Istirahat setelah sejumlah pesan. Nilai <= 0 mematikan istirahat berkala.', default: 0 },
      rest_duration: { type: 'integer', description: 'Lama istirahat dalam detik. Jika rest_every aktif dan durasi <= 0, dipakai 60 detik.' },
      agent_ids: { type: 'array', items: { type: 'integer', minimum: 0 }, description: 'Opsional: rotasi nomor tersambung milik akun yang sama. ID 0 dan duplikat diabaikan.' },
    } };
    case 'otp-request': return { type: 'object', required: ['to'], properties: {
      to: phone,
      length: { type: 'integer', default: 6, description: '4–8 digit. Nilai di luar rentang memakai 6 digit, bukan ditolak.' },
      minutes: { type: 'integer', default: 5, description: '1–30 menit. Nilai di luar rentang memakai 5 menit, bukan ditolak.' },
      message: { type: 'string', description: 'Template opsional dengan {code} dan {minutes}.' },
    } };
    case 'otp-verify': return { type: 'object', required: ['to', 'code'], properties: { to: phone, code: { type: 'string', pattern: '\\S', example: '123456' } } };
    default: return exampleSchema(endpoint.body);
  }
}

function parameters(endpoint: Endpoint) {
  const path = [...endpoint.path.matchAll(/:(\w+)/g)].map((match, index) => {
    const name = match[1];
    const example = (endpoint.samplePath || '').split('?')[0].split('/')[endpoint.path.split('/').indexOf(`:${name}`)];
    const numeric = name === 'id' || name === 'cid';
    return {
      name, in: 'path', required: true,
      description: ({ number: 'Nomor WhatsApp kontak/percakapan atau JID grup.', jid: 'JID grup, berakhiran @g.us.', message_id: 'ID pesan WhatsApp.', cid: 'ID baris riwayat pesan.', id: 'ID broadcast.', call_id: 'ID panggilan WhatsApp dari event call.offer.' } as Record<string, string>)[name],
      schema: numeric ? { type: 'integer', minimum: 1 } : { type: 'string', ...(name === 'jid' ? { pattern: '@g\\.us$' } : {}) },
      example: numeric ? Number(example || index + 1) : example,
    };
  });
  const query: { name: string; in: string; required: boolean; description: string; schema: Schema }[] = (endpoint.query || []).map(item => {
    const [name, ...description] = item.split(':');
    const numeric = name === 'page' || name === 'per_page';
    const maximum = name === 'per_page' ? Number(item.match(/1-(\d+)/)?.[1]) : undefined;
    const sample = new URLSearchParams(endpoint.samplePath?.split('?')[1]).get(name);
    return {
      name, in: 'query', required: false, description: description.join(':').trim(),
      schema: numeric ? { type: 'integer', minimum: 1, ...(maximum ? { maximum } : {}), ...(sample ? { default: Number(sample) } : {}) } : { type: 'string' },
    };
  });
  const perPage = query.find(parameter => parameter.name === 'per_page');
  if (perPage) query.push({
    name: 'limit', in: 'query', required: false,
    description: 'Alias lama per_page, hanya dipakai jika per_page tidak diisi. Nilai melebihi maksimum dibatasi; nilai tidak valid memakai default.',
    schema: { type: 'integer', minimum: 1, maximum: perPage.schema.maximum },
  });
  if (IDEMPOTENT_OPERATIONS.has(endpoint.id)) {
    query.push({ name: 'Idempotency-Key', in: 'header', required: false,
      description: 'Satu kunci unik per transaksi dan nomor pengirim. Permintaan identik memakai hasil sebelumnya. Perubahan isi ditolak dengan HTTP 409.',
      schema: { type: 'string', pattern: '^[!-~]{1,128}$' } });
  }
  if (['send-message', 'group-message'].includes(endpoint.id)) {
    query.push(
      { name: 'Prefer', in: 'header', required: false, description: 'Gunakan respond-async untuk antrean. Sertakan Idempotency-Key.', schema: { type: 'string', enum: ['respond-async'] } },
      { name: 'X-Queue-TTL-Seconds', in: 'header', required: false, description: 'Batas waktu antrean dalam detik.', schema: { type: 'integer', minimum: 1, maximum: 3600, default: 900 } },
    );
  }
  return [...path, ...query];
}

const errorResponse = (description: string, delivery = false) => ({
  description,
  content: { 'application/json': { schema: { type: 'object', properties: {
    error: { type: 'string' },
    ...(delivery ? { message_id: { type: 'string' }, status: { type: 'string', enum: ['sending', 'uncertain', 'failed', 'expired', 'cancelled'] } } : {}),
  }, required: ['error'] } } },
});

// Status codes come from the corresponding handlers; active middleware adds 401/429.
// tenantPlanAllows is always true in this internal edition, so its 403 branch is inactive.
const endpointErrors: Record<string, Record<string, string>> = {
  'send-message': { 400: 'JSON, nomor, tipe pesan, atau URL/unduhan media tidak valid.', 409: 'Koneksi atau pengiriman dibatasi, kunci berbeda isi, masih diproses, atau hasil belum pasti.', 503: 'Status belum dapat disimpan. Periksa ID lebih dahulu.', 502: 'Gagal mengirim pesan atau mengunggah media ke WhatsApp.' },
  'cancel-message': { 404: 'Pesan tidak ditemukan untuk nomor ini.', 409: 'Pesan sudah diproses atau dibatalkan.', 503: 'Antrean belum dapat diperbarui.' },
  'message-status': { 404: 'ID pengiriman tidak ditemukan pada nomor ini.', 503: 'Status belum dapat dibaca.' },
  'message-media': { 404: 'Media tidak ditemukan untuk message_id milik nomor ini.', 410: 'Media lama sudah kedaluwarsa di WhatsApp atau pesan telah dihapus.', 500: 'Media gagal disimpan ke cache lokal.', 502: 'Media gagal diunduh dari WhatsApp.', 503: 'WhatsApp belum tersambung untuk mengambil media.', 504: 'Pengambilan media melewati batas waktu.' },
  'history-media': { 404: 'Media tidak ditemukan untuk ID riwayat milik nomor ini. Respons dapat kosong atau teks.' },
  'message-analysis': { 400: 'Pesan bukan gambar atau stiker.', 404: 'Pesan tidak ditemukan untuk nomor ini.' },
  'react-message': { 400: 'Tujuan, ID pesan, atau emoji tidak valid.', 404: 'Pesan tidak ditemukan pada percakapan ini.', 409: 'Pesan tidak dapat diberi reaksi atau WhatsApp offline.', 502: 'Reaksi gagal dikirim ke WhatsApp.' },
  'edit-message': { 400: 'Tujuan atau teks pengganti tidak valid.', 404: 'Pesan tidak ditemukan pada percakapan ini.', 409: 'Pesan tidak bisa diedit (>15 menit / bukan pesan teks keluar) atau WhatsApp offline.', 500: 'Pesan berubah di WhatsApp tetapi gagal dicatat lokal.', 502: 'Perubahan belum terkonfirmasi oleh WhatsApp.' },
  'revoke-message': { 400: 'Tujuan atau ID pesan tidak valid.', 404: 'Pesan tidak ditemukan pada percakapan ini.', 409: 'Bukan pesan keluar terkirim atau WhatsApp offline.', 500: 'Pesan ditarik tetapi gagal dicatat lokal.', 502: 'WhatsApp belum menerima penghapusan pesan.' },
  'pin-message': { 400: 'Tujuan atau durasi days (0, 1, 7, 30) tidak valid.', 404: 'Pesan tidak ditemukan pada percakapan ini.', 409: 'Pesan tidak dapat disematkan atau WhatsApp offline.', 500: 'Sematan berubah tetapi gagal dicatat lokal.', 502: 'Sematan belum terkonfirmasi oleh WhatsApp.' },
  'star-message': { 400: 'Tujuan atau field starred tidak valid.', 404: 'Pesan tidak ditemukan pada percakapan ini.', 409: 'Pesan tidak dapat dibintangi atau WhatsApp offline.', 500: 'Status bintang gagal dicatat lokal.', 502: 'Status bintang belum tersinkron ke WhatsApp.' },
  'forward-message': { 400: 'Field from, to, message_id, atau Idempotency-Key tidak valid.', 404: 'Pesan asal tidak ditemukan.', 409: 'Pesan tidak dapat diteruskan, WhatsApp offline/dibatasi, atau konflik idempotensi.', 502: 'Gagal meneruskan pesan ke WhatsApp.', 503: 'Status pengiriman belum dapat disimpan.' },
  'check-number': { 400: 'Daftar numbers kosong, JSON tidak valid, atau melebihi 100 nomor.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Pengecekan nomor melalui WhatsApp gagal.' },
  'list-contacts': {},
  'save-contact': { 400: 'JSON, nomor, atau lead_stage tidak valid.', 500: 'Kontak gagal disimpan.' },
  'get-contact': { 404: 'Kontak tidak ditemukan untuk nomor ini atau nomor kosong setelah normalisasi.' },
  'update-contact': { 400: 'JSON, lead_stage, atau field pembaruan tidak valid. Kirim minimal satu field yang didukung.', 404: 'Kontak tidak ditemukan untuk nomor ini.', 500: 'Kontak gagal diperbarui.' },
  'delete-contact': { 400: 'Nomor kosong setelah normalisasi.', 404: 'Kontak tidak ditemukan untuk nomor ini.', 500: 'Kontak gagal dihapus.' },
  'list-chats': {},
  'chat-messages': { 400: 'Nomor atau JID grup tidak valid.' },
  'chat-read': { 400: 'Target chat atau field read tidak valid.', 409: 'Nomor WhatsApp tidak tersambung.', 500: 'Status chat gagal dibaca.', 502: 'Perubahan status baca ditolak WhatsApp.' },
  'chat-typing': { 400: 'Target chat atau field active tidak valid.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Gagal mengirim indikator mengetik.' },
  'chat-pin': { 400: 'Target chat atau field pinned tidak valid.', 409: 'WhatsApp offline atau chat masih diarsipkan.', 500: 'Status sematan gagal disimpan lokal.', 502: 'Sematan chat ditolak WhatsApp.' },
  'chat-archive': { 400: 'Target chat atau field archived tidak valid.', 409: 'Nomor WhatsApp tidak tersambung.', 500: 'Status arsip gagal disimpan lokal.', 502: 'Perubahan arsip ditolak WhatsApp.' },
  'chat-disappearing': { 400: 'Target chat atau days (0, 1, 7, 90) tidak valid.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Durasi pesan sementara belum terkonfirmasi.' },
  'chat-labels': { 400: 'Nomor atau JID grup tidak valid.' },
  'set-chat-label': { 400: 'Target chat, label_id, atau labeled tidak valid.', 409: 'Nomor WhatsApp tidak tersambung.', 422: 'Akun WhatsApp belum mendukung label.', 502: 'WhatsApp menolak perubahan label.' },
  'create-broadcast': { 400: 'Input tidak valid, tidak ada penerima valid, WhatsApp offline, atau nomor rotasi tidak valid/offline.', 409: 'WhatsApp membatasi nomor atau Idempotency-Key dipakai untuk isi berbeda.', 500: 'Broadcast gagal disimpan.' },
  'list-broadcasts': {},
  'broadcast-status': { 404: 'Broadcast tidak ditemukan untuk nomor ini.' },
  'broadcast-recipients': { 404: 'Broadcast tidak ditemukan untuk nomor ini.' },
  'cancel-broadcast': { 400: 'ID broadcast tidak valid.', 404: 'Broadcast tidak ditemukan untuk nomor ini.', 409: 'Broadcast selesai, sedang menunggu pembatalan, atau statusnya berubah.', 500: 'Permintaan pembatalan gagal disimpan.' },
  'otp-request': { 400: 'JSON atau nomor tujuan tidak valid.', 409: 'Perangkat dibatasi, offline, kunci berbeda isi, sedang diproses, atau hasil belum pasti.', 502: 'OTP gagal dikirim melalui WhatsApp.', 503: 'OTP atau statusnya belum bisa disimpan.' },
  'otp-verify': { 400: 'JSON tidak valid atau to/code kosong. Kode salah/kedaluwarsa tetap HTTP 200 dengan verified: false.', 503: 'Verifikasi OTP belum tersedia.' },
  'list-groups': { 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Daftar grup gagal diambil dari WhatsApp.' },
  'create-group': { 400: 'Nama grup atau daftar peserta tidak valid.', 403: 'Tidak diizinkan oleh WhatsApp.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Pembuatan grup gagal di WhatsApp.' },
  'get-group': { 400: 'JID grup tidak valid.', 403: 'Nomor ini bukan admin grup.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Info grup gagal dimuat.' },
  'update-group': { 400: 'JID grup atau field pembaruan tidak valid.', 403: 'Izin admin grup tidak mencukupi.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Pembaruan grup gagal.' },
  'group-message': { 400: 'JID, JSON, tipe pesan, atau URL/unduhan media tidak valid; kartu kontak dan interaktif tidak didukung.', 409: 'Koneksi atau pengiriman dibatasi, kunci berbeda isi, masih diproses, atau hasil belum pasti.', 503: 'Status belum dapat disimpan. Periksa ID lebih dahulu.', 502: 'Gagal mengirim pesan atau media ke WhatsApp.' },
  'group-invite-link': { 400: 'JID grup tidak valid.', 403: 'Izin tautan undangan tidak mencukupi.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Tautan undangan gagal diambil.' },
  'reset-group-invite-link': { 400: 'JID grup tidak valid.', 403: 'Hanya admin grup yang dapat mengganti tautan.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Gagal mengganti tautan undangan.' },
  'leave-group': { 400: 'JID grup tidak valid.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Gagal keluar dari grup.' },
  'group-participants': { 400: 'JID grup, action, atau participants tidak valid.', 403: 'Izin admin grup tidak mencukupi.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Perubahan anggota grup gagal.' },
  'join-group': { 400: 'Kode atau tautan undangan tidak valid.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Gagal memproses undangan grup.' },
  'list-labels': {},
  'create-label': { 400: 'Nama label wajib diisi (maksimal 40 karakter).', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'WhatsApp menolak pembuatan label.' },
  'sync-labels': { 409: 'Nomor WhatsApp tidak tersambung.', 500: 'Gagal menyimpan hasil sinkronisasi label.', 502: 'Sinkronisasi label dari WhatsApp gagal.' },
  'list-blocklist': { 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Daftar blokir gagal dimuat.' },
  'set-blocklist': { 400: 'Field blocked dan number/key tidak valid.', 409: 'WhatsApp offline atau entri blokir tidak ditemukan.', 502: 'Perubahan daftar blokir gagal.' },
  'list-calls': {},
  'reject-call': { 400: 'call_id tidak valid.', 404: 'Panggilan aktif tidak ditemukan atau sudah berakhir.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Gagal menolak panggilan.' },
  status: {},
  'openapi-spec': { 500: 'Spesifikasi OpenAPI gagal dimuat.' },
};

function successSchema(endpoint: Endpoint): Schema {
  if (endpoint.id === 'otp-verify') return {
    oneOf: [
      { type: 'object', required: ['verified'], properties: { verified: { type: 'boolean', enum: [true] } } },
      { type: 'object', required: ['verified', 'reason'], properties: { verified: { type: 'boolean', enum: [false] }, reason: { type: 'string' } } },
    ],
  };
  const schema = exampleSchema(endpoint.response);
  if (endpoint.id === 'message-status' && schema.properties) {
    schema.properties.status.enum = ['pending', 'sending', 'sent', 'delivered', 'read', 'played', 'failed', 'uncertain', 'expired', 'cancelled'];
  }
  if (endpoint.id === 'status' && schema.properties?.health?.properties) {
    for (const name of ['last_connected_at', 'last_disconnected_at', 'ban_until', 'reachout_until']) {
      schema.properties.health.properties[name] = { type: 'string', format: 'date-time', nullable: true };
    }
  }
  if (endpoint.id === 'cancel-broadcast' && schema.properties) schema.properties.status.enum = ['cancel_requested', 'cancelled'];
  if (endpoint.id === 'check-number' && schema.properties) schema.properties.data.nullable = true;
  return schema;
}

export function buildOpenApiDocument(baseUrl: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const endpoint of ENDPOINTS) {
    const path = endpoint.path.replace(/:(\w+)/g, '{$1}');
    paths[path] ??= {};
    paths[path][endpoint.method.toLowerCase()] = {
      operationId: endpoint.id,
      tags: [endpoint.category],
      summary: endpoint.title,
      description: [endpoint.description, ...(endpoint.notes || []).map(note => `- ${note}`)].join('\n\n'),
      parameters: parameters(endpoint),
      ...(endpoint.body ? { requestBody: {
        required: true,
        content: {
          'application/json': { schema: requestSchema(endpoint), example: endpoint.body },
          ...(['send-message', 'group-message'].includes(endpoint.id) ? {
            'multipart/form-data': { schema: uploadSchema(endpoint.id === 'group-message') },
          } : {}),
        },
      } } : {}),
      responses: {
        ...(['send-message', 'group-message'].includes(endpoint.id) ? { '202': {
          description: 'Pesan masuk antrean. Simpan message_id untuk memeriksa atau membatalkan pengiriman.',
          headers: { 'Preference-Applied': { schema: { type: 'string', enum: ['respond-async'] } } },
          content: { 'application/json': { schema: exampleSchema(endpoint.response), example: { ...(endpoint.response as object), status: 'pending' } } },
        } } : {}),
        '200': {
          ...(IDEMPOTENT_OPERATIONS.has(endpoint.id) ? { headers: {
            'Idempotency-Replayed': { description: 'Bernilai true ketika ChatLoop mengembalikan hasil pengiriman terdahulu.', schema: { type: 'boolean' } },
          } } : {}),
          description: endpoint.responseType === 'binary' ? 'File media asli.' : 'Permintaan berhasil. Contoh respons di bawah menampilkan field utama.',
          content: endpoint.responseType === 'binary'
            ? { '*/*': { schema: { type: 'string', format: 'binary' } } }
            : { 'application/json': { schema: successSchema(endpoint), ...(endpoint.responseExamples ? { examples: endpoint.responseExamples } : { example: endpoint.response }) } },
        },
        '401': errorResponse('API key tidak ada atau tidak valid. Periksa Authorization: Bearer <API_KEY>.'),
        '429': { ...errorResponse(endpoint.id === 'otp-request' ? 'Batas permintaan per nomor tercapai, atau belum 60 detik sejak permintaan OTP terakhir ke tujuan yang sama.' : 'Batas permintaan per nomor tercapai. Tunggu sebelum mencoba lagi.'), headers: {
          'Retry-After': { description: 'Waktu tunggu dalam detik untuk batas request per nomor. Tidak disertakan pada cooldown OTP.', schema: { type: 'integer' } },
        } },
        ...Object.fromEntries(Object.entries(endpointErrors[endpoint.id] || {}).map(([status, description]) => [status,
          endpoint.responseType === 'binary' ? {
            description,
            ...(endpoint.id === 'message-media' ? { content: { ...errorResponse(description).content, 'text/plain': { schema: { type: 'string' } } } } : {}),
          } : errorResponse(description, ['send-message', 'group-message', 'forward-message', 'otp-request'].includes(endpoint.id) && ['409', '502', '503'].includes(status)),
        ])),
      },
    };
  }
  return {
    openapi: '3.0.3',
    info: {
      title: 'ChatLoop REST API', version: '1.1.0',
      description: 'Cek koneksi dengan **GET /status**. Masukkan kunci untuk satu nomor WhatsApp di **Authentication**.\n\n**Test Request** menjalankan tindakan nyata, termasuk pengiriman dan perubahan data. Jangan masukkan kunci ke URL.',
    },
    servers: [{ url: baseUrl, description: 'Server ChatLoop ini' }],
    tags: [
      { name: 'Sistem', description: 'Periksa koneksi WhatsApp dan unduh spesifikasi OpenAPI.' },
      { name: 'Pesan', description: 'Kirim pesan kaya, aksi pesan (reaksi/edit/tarik/pin/bintang/forward), cek nomor, dan unduh media.' },
      { name: 'Kontak', description: 'Kelola data pelanggan dan status CRM.' },
      { name: 'Percakapan', description: 'Baca riwayat, tandai baca, indikator mengetik, pin/arsip chat, pesan sementara, dan label.' },
      { name: 'Broadcast', description: 'Kirim pesan massal dan pantau hasilnya.' },
      { name: 'OTP', description: 'Kirim dan verifikasi kode sekali pakai.' },
      { name: 'Grup', description: 'Buat, kelola anggota/pengaturan, tautan undangan, dan kirim pesan grup.' },
      { name: 'Label & Privasi', description: 'Kelola label WhatsApp, daftar blokir, dan riwayat/tolak panggilan.' },
    ],
    security: [{ bearerAuth: [] }, { apiKeyHeader: [] }],
    components: { securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'API key', description: 'Buat kunci di tab Akses API. Masukkan wai_… tanpa awalan Bearer.' },
      apiKeyHeader: { type: 'apiKey', in: 'header', name: 'X-API-Key', description: 'Alternatif header Authorization.' },
    } },
    paths,
  };
}
