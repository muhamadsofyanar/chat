// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { ENDPOINTS, type Endpoint } from './reference.ts';

type Schema = {
  type?: string;
  properties?: Record<string, Schema>;
  additionalProperties?: Schema | boolean;
  items?: Schema;
  required?: string[];
  description?: string;
  example?: unknown;
  enum?: (string | boolean)[];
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
const contactProperties: Record<string, Schema> = {
  name: { type: 'string', description: 'Nama kontak.' },
  notes: { type: 'string', description: 'Catatan tentang kontak.' },
  tags: { type: 'string', description: 'Tag dipisahkan koma.', example: 'pelanggan,vip' },
  lead_stage: { type: 'string', enum: ['new', 'cold', 'warm', 'hot', 'customer', 'unqualified'], description: 'Pilihan manual; tidak ditimpa penilaian AI.' },
};

function messageSchema(group: boolean): Schema {
  const common: Record<string, Schema> = group ? {} : { to: phone };
  const required = group ? [] : ['to'];
  return {
    oneOf: [
      { type: 'object', required: [...required, 'text'], properties: {
        ...common,
        type: { type: 'string', enum: ['text'], default: 'text' },
        text: { type: 'string', pattern: '\\S', description: 'Isi pesan WhatsApp; tidak boleh kosong atau hanya spasi.' },
        reply_to: { type: 'string', description: 'Opsional: message_id yang ingin dibalas.' },
      } },
      { type: 'object', required: [...required, 'type', 'media_url'], properties: {
        ...common,
        type: { type: 'string', enum: ['image', 'video', 'document'] },
        media_url: { type: 'string', format: 'uri', pattern: '^https?://', description: 'URL HTTP/HTTPS publik file media. HTTPS disarankan; host jaringan internal ditolak.' },
        caption: { type: 'string', description: 'Keterangan media.' },
        filename: { type: 'string', description: 'Nama file dokumen.' },
        text: { type: 'string', description: 'Dipakai sebagai caption jika caption kosong.' },
      } },
      ...(!group ? [{ type: 'object', required: ['to', 'type', 'contact_number'], properties: {
        ...common,
        type: { type: 'string', enum: ['contact'] },
        contact_number: phone,
        contact_name: { type: 'string', description: 'Nama pada kartu kontak.' },
        text: { type: 'string', description: 'Pesan pengantar kartu kontak.' },
      } } as Schema] : []),
    ],
  };
}

function requestSchema(endpoint: Endpoint): Schema {
  switch (endpoint.id) {
    case 'send-message': return messageSchema(false);
    case 'group-message': return messageSchema(true);
    case 'check-number': return { type: 'object', required: ['numbers'], properties: {
      numbers: { type: 'array', items: phone, minItems: 1, maxItems: 100 },
    } };
    case 'save-contact': return { type: 'object', required: ['number'], properties: { number: phone, ...contactProperties } };
    case 'update-contact': return { type: 'object', anyOf: Object.keys(contactProperties).map(name => ({ required: [name] })), properties: contactProperties };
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
      description: ({ number: 'Nomor WhatsApp kontak atau percakapan.', jid: 'JID grup, berakhiran @g.us.', message_id: 'ID pesan WhatsApp.', cid: 'ID baris riwayat pesan.', id: 'ID broadcast.' } as Record<string, string>)[name],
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
  return [...path, ...query];
}

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: { type: 'object', properties: { error: { type: 'string' } }, required: ['error'] } } },
});

// Status codes come from the corresponding handlers; active middleware adds 401/429.
// tenantPlanAllows is always true in this internal edition, so its 403 branch is inactive.
const endpointErrors: Record<string, Record<string, string>> = {
  'send-message': { 400: 'JSON, nomor, tipe pesan, atau URL/unduhan media tidak valid.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Gagal mengirim pesan atau mengunggah media ke WhatsApp.' },
  'message-media': { 404: 'Media tidak ditemukan untuk message_id milik nomor ini.' },
  'history-media': { 404: 'Media tidak ditemukan untuk ID riwayat milik nomor ini. Respons dapat kosong atau teks.' },
  'message-analysis': { 400: 'Pesan bukan gambar atau stiker.', 404: 'Pesan tidak ditemukan untuk nomor ini.' },
  'check-number': { 400: 'Daftar numbers kosong, JSON tidak valid, atau melebihi 100 nomor.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Pengecekan nomor melalui WhatsApp gagal.' },
  'list-contacts': {},
  'save-contact': { 400: 'JSON, nomor, atau lead_stage tidak valid.', 500: 'Kontak gagal disimpan.' },
  'get-contact': { 404: 'Kontak tidak ditemukan untuk nomor ini atau nomor kosong setelah normalisasi.' },
  'update-contact': { 400: 'JSON, lead_stage, atau field pembaruan tidak valid. Kirim minimal satu field yang didukung.', 404: 'Kontak tidak ditemukan untuk nomor ini.', 500: 'Kontak gagal diperbarui.' },
  'delete-contact': { 400: 'Nomor kosong setelah normalisasi.', 404: 'Kontak tidak ditemukan untuk nomor ini.', 500: 'Kontak gagal dihapus.' },
  'list-chats': {},
  'chat-messages': { 400: 'Nomor kosong setelah normalisasi.' },
  'create-broadcast': { 400: 'Input tidak valid, tidak ada penerima valid, WhatsApp offline, atau nomor rotasi tidak valid/offline.', 409: 'Ada broadcast nomor ini yang dijeda WhatsApp.', 500: 'Broadcast gagal disimpan.' },
  'list-broadcasts': {},
  'broadcast-status': { 404: 'Broadcast tidak ditemukan untuk nomor ini.' },
  'broadcast-recipients': { 404: 'Broadcast tidak ditemukan untuk nomor ini.' },
  'cancel-broadcast': { 400: 'ID broadcast tidak valid.', 404: 'Broadcast tidak ditemukan untuk nomor ini.', 409: 'Broadcast selesai, sedang menunggu pembatalan, atau statusnya berubah.', 500: 'Permintaan pembatalan gagal disimpan.' },
  'otp-request': { 400: 'JSON atau nomor tujuan tidak valid.', 409: 'Nomor WhatsApp tidak tersambung.', 500: 'OTP gagal disimpan.', 502: 'OTP gagal dikirim melalui WhatsApp.' },
  'otp-verify': { 400: 'JSON tidak valid atau to/code kosong. Kode salah/kedaluwarsa tetap HTTP 200 dengan verified: false.' },
  'list-groups': { 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Daftar grup gagal diambil dari WhatsApp.' },
  'group-message': { 400: 'JID, JSON, tipe pesan, atau URL/unduhan media tidak valid; kartu kontak tidak didukung.', 409: 'Nomor WhatsApp tidak tersambung.', 502: 'Gagal mengirim pesan atau media ke WhatsApp.' },
  status: {},
};

function successSchema(endpoint: Endpoint): Schema {
  if (endpoint.id === 'otp-verify') return {
    oneOf: [
      { type: 'object', required: ['verified'], properties: { verified: { type: 'boolean', enum: [true] } } },
      { type: 'object', required: ['verified', 'reason'], properties: { verified: { type: 'boolean', enum: [false] }, reason: { type: 'string' } } },
    ],
  };
  const schema = exampleSchema(endpoint.response);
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
        content: { 'application/json': { schema: requestSchema(endpoint), example: endpoint.body } },
      } } : {}),
      responses: {
        '200': {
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
          } : errorResponse(description),
        ])),
      },
    };
  }
  return {
    openapi: '3.0.3',
    info: {
      title: 'ChatLoop REST API', version: '1.0.0',
      description: 'Kirim pesan dan hubungkan data WhatsApp dengan sistem Anda.\n\n**Mulai dari GET /status** untuk memeriksa koneksi. Pilih endpoint, masukkan API key pada Authentication, lalu gunakan Test Request untuk mencoba. Permintaan dikirim ke nomor pemilik API key. Pengiriman dan perubahan data akan benar-benar dijalankan.\n\nSatu API key berlaku untuk satu nomor WhatsApp. Data kontak, riwayat, media, dan broadcast dibatasi ke nomor pemilik key. Batas default mengisi ulang 60 request/menit dengan burst 20; pengaturan server dapat mengubah batas ini. Gunakan API key dari server Anda untuk integrasi website.\n\nGunakan Authorization: Bearer <API_KEY> atau X-API-Key. Untuk kompatibilitas, backend juga menerima Authorization berisi key langsung atau query token; utamakan header agar key tidak masuk ke URL/log. Header Authorization diprioritaskan jika beberapa metode dikirim bersamaan.',
    },
    servers: [{ url: baseUrl, description: 'Server ChatLoop ini' }],
    tags: [
      { name: 'Sistem', description: 'Periksa koneksi WhatsApp sebelum mulai mengirim.' },
      { name: 'Pesan', description: 'Kirim pesan, cek nomor, dan unduh media.' },
      { name: 'Kontak', description: 'Kelola data pelanggan dan status CRM.' },
      { name: 'Percakapan', description: 'Baca percakapan dan riwayat pesan.' },
      { name: 'Broadcast', description: 'Kirim pesan massal dan pantau hasilnya.' },
      { name: 'OTP', description: 'Kirim dan verifikasi kode sekali pakai.' },
      { name: 'Grup', description: 'Lihat grup dan kirim pesan ke anggota grup.' },
    ],
    security: [{ bearerAuth: [] }, { apiKeyHeader: [] }],
    components: { securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'API key', description: 'Masukkan wai_… tanpa awalan Bearer. Buat key di tab Panduan & API key.' },
      apiKeyHeader: { type: 'apiKey', in: 'header', name: 'X-API-Key', description: 'Alternatif header Authorization.' },
    } },
    paths,
  };
}
