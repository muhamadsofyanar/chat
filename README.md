# NgertiKode.id | ChatLoop v1.11.0

ChatLoop — platform WhatsApp untuk bisnis: auto-reply AI berbasis knowledge base,
inbox multi-agent, blast/broadcast dengan pengaman anti-blokir, CRM, jadwal, status, dan lainnya.

## Auto-reply AI
- Balas pesan WhatsApp otomatis dengan AI.
- **Provider AI**: OpenRouter atau DeepSeek untuk chatbot; konfigurasi model dan pengetahuan tersedia di dashboard.
- **Knowledge base**: isi tanya-jawab manual, generate otomatis dengan AI, atau impor.
- **Web crawler**: latih AI dari isi website (crawl → pilih halaman → train).
- **Semantic search** memakai Google EmbeddingGemma 2 lokal; runtime dan model disiapkan otomatis, tanpa API key embedding. Status tersedia di AI & Model.
- **Lampiran pelanggan**: suara dibaca dengan Whisper lokal; dokumen PDF dengan teks/DOCX/XLSX/CSV/TXT dibaca untuk pertanyaan pelanggan. Video dianalisis melalui cuplikan dan transkrip, dengan batas pembacaan yang jelas. Lihat [panduan media](docs/AI-CUSTOMER-MEDIA.md).
- Pilihan **tone**: ramah, formal, santai, persuasif.
- **Handoff**: alihkan percakapan ke manusia bila perlu.

## Blast / Broadcast
- Kirim pesan massal ke daftar nomor dengan **teks + lampiran** (gambar/video/dokumen).
- **Jadwal blast** ke tanggal & jam tertentu.
- **Blast ke grup**: post satu pesan ke banyak grup sekaligus (terjadwal).
- **Personalisasi** `{nama}`, `{nomor}`, dan variabel custom dari kolom data penerima.
- Impor penerima **CSV/Excel** dengan contoh siap diunduh, validasi data, dan pratinjau pesan per penerima.
- Ambil penerima dari: pernah chat, kontak WA, anggota grup, atau label.
- **Cek nomor terdaftar WhatsApp** sebelum kirim, untuk membuang nomor tidak aktif.

### Pengaman anti-blokir
- **Jeda acak** antar pesan + **istirahat berkala** agar pola kirim tidak seperti bot.
- **Humanized typing** (indikator "mengetik…").
- **Opt-out otomatis**: kontak yang balas STOP/BERHENTI dilewati.
- **Consent tracking** per kategori pesan + **risk level** sebelum blast.
- Lanjut otomatis bila server restart; jeda otomatis bila WhatsApp membatasi.

## Manajemen grup (Anti-Spam)
- Moderasi grup: deteksi link/nomor/kata terlarang & flood.
- Aksi: hapus pesan, tandai untuk dikeluarkan, atau auto-kick (butuh bot admin).
- Log audit tiap tindakan moderasi.

## CRM & kontak
- Simpan kontak, sinkronkan label WhatsApp, beri tag, dan impor massal.
- Pipeline CRM: Baru, Cold, Warm, Hot, Pelanggan, dan Tidak potensial.
- Riwayat chat & analitik percakapan.
- Follow-up otomatis bertahap (multi-step).
- Formulir closing & pencatatan order; cek ongkir (opsional).

## Integrasi & tracking
- **Meta Conversions API (CAPI)**: kirim event konversi ke Meta (rahasia dienkripsi at-rest).
- Google Sheets (opsional).

## Multi-agent
- Kelola beberapa nomor/agent WhatsApp dalam satu dashboard.

## Development lokal

**Member Windows x64:** pasang Node.js LTS sekali, ekstrak source, buka CMD pada
folder yang berisi `package.json`, lalu ketik **`npm.cmd start`**. Komponen lokal
disiapkan otomatis dan halaman setup terbuka di browser. Ikuti
[panduan source Windows](docs/INSTALL-WINDOWS-SOURCE.md) untuk data, pembaruan,
dan cara menutup aplikasi.

Panduan untuk pembeli:
- [Instalasi baru](docs/INSTALL-LOCAL.md).
- [Paket lokal Windows tanpa toolchain](docs/INSTALL-WINDOWS-MEMBER.md) (preview untuk uji perangkat).
- [Pembaruan instalasi v1.11.0](docs/UPDATE-v1.11.0.md).
- [Pembaruan instalasi v1.10.2](docs/UPDATE-v1.10.2.md).
- [Perlindungan lisensi dan batasannya](docs/LICENSE-SECURITY.md).
- [Pengaturan AI dan pencarian pengetahuan](docs/AI-KNOWLEDGE.md).

### Satu perintah (macOS, Windows, Linux)

Setelah dependency terpasang (`npm run setup`) dan file `.env` siap:

```bash
npm run dev
```

Perintah yang sama di semua OS. Alternatif:

| OS | Perintah |
|----|----------|
| Semua | `npm run dev` atau `node scripts/dev.mjs` |
| macOS / Linux | `./scripts/dev.sh` |
| Windows (CMD) | `scripts\dev.bat` |
| Windows (PowerShell) | `powershell -File scripts\dev.ps1` |

Launcher akan:

- Menjalankan **frontend** Vite di `http://127.0.0.1:5173` (hot reload)
- Menjalankan **backend** dengan Air di `http://127.0.0.1:3030` (auto rebuild Go)
- Menginstal Air otomatis bila belum ada
- Menolak start bila port `3030` / `5173` masih dipakai

Tekan `Ctrl+C` untuk menghentikan keduanya.

## Keamanan & operasional
- Login admin dengan password ter-hash (bcrypt) + throttle/lockout.
- JWT untuk sesi; rahasia sensitif dienkripsi di database.
- Sistem lisensi (aktivasi + heartbeat + grace offline).

---
Produk **NgertiKode.id | ChatLoop**. Penggunaan tunduk pada [EULA](docs/EULA.md). **Wajib dibaca.**

Paket source disediakan melalui member area. Instalasi baru memakai JWT dan password admin unik dari `npm run setup:env`; `.env` lama tidak ditimpa.

Versi **v1.10.2** menambahkan izin lisensi bertanda tangan, kunci perangkat, dan cache pembaruan setiap 12–24 jam. Paket runtime Windows dan VPS tersedia terpisah dari source personal LMS. Lihat [panduan pembaruan v1.10.2](docs/UPDATE-v1.10.2.md).

Rilis **v1.10.1**, 11 Oktober 2026, memperbaiki jawaban Asisten AI dan dokumentasi API pada instalasi VPS/web. Tampilan Integrasi API dirapikan, pilihan Alur Otomatis disederhanakan, dan emoji pilihan dapat diubah. Profil Asisten AI dan variabel custom Blast dari v1.10.0 tetap tersedia.
Lihat [catatan perubahan dan panduan pembaruan](docs/UPDATE-v1.10.1.md).
Paket tidak menyertakan akun, lisensi, API key, atau data pelanggan dari instalasi pengembang.

<!-- NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3 -->

## Deployment VPS / Coolify

Lihat [panduan instalasi Coolify](docs/INSTALL-COOLIFY.md).

## Coolify diagnostic patch 1.11.1 (local)

Uses MySQL 8.0.46 Debian as tested on the target VPS. Preserve all existing volumes and runtime credentials. The vendor V3 trust and verification rules are unchanged. Inspect app logs for `[license]` HTTP status and verification status; do not share license keys or device state. LICENSE_API_SECRET is not used by V3. No vendor release version is changed.

## Coolify diagnostic patch 1.11.2 (local)
Non-200 license responses now produce a bounded, classified diagnostic without logging raw vendor messages or credentials. Verification and signed lease rules remain unchanged. An unclassified response requires vendor investigation. Preserve volumes and existing environment variables.
