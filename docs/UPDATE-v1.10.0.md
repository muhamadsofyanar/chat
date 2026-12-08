# Pembaruan ChatLoop v1.10.0

Dirilis 10 Oktober 2026. Pembaruan ini melanjutkan v1.9.0 dengan fitur baru dan perbaikan penggunaan sehari-hari.

## Yang baru

Profil dan instruksi Asisten AI lebih mudah diisi, mengikuti nama CS, dan tetap bisa diedit.

Jawaban AI lebih memperhatikan pengetahuan bisnis, produk, konteks percakapan, dan kebutuhan bantuan tim.

Blast dan Jadwal Blast mendukung variabel custom dengan data penerima dan pratinjau pesan berdampingan.

Impor CSV/Excel dilengkapi contoh siap diunduh, pengenalan kolom otomatis, dan pemeriksaan data yang belum lengkap.

Inbox, lampiran, kontak WhatsApp, dan tampilan dashboard diperbarui agar lebih nyaman digunakan.

Paket aplikasi dilengkapi berkas pendukung terbaru dan pembaruan keamanan dependensi.

## Memperbarui paket Windows

1. Buat backup database, sesi WhatsApp, media, dan konfigurasi instalasi Anda.
2. Tutup ChatLoop melalui **Pengaturan / tutup ChatLoop** pada halaman login.
3. Ekstrak seluruh paket Windows v1.10.0 ke folder baru. Pertahankan folder `runtime` di sebelah `ChatLoop.exe`.
4. Jalankan `ChatLoop.exe` dari folder baru. Data tetap dibaca dari `%LOCALAPPDATA%\ChatLoop`; jangan hapus folder tersebut.
5. Periksa login, nomor WhatsApp, pengetahuan, dan jadwal yang tersimpan sebelum melanjutkan pekerjaan.

Paket Windows yang berlabel **preview** adalah paket pengujian. Hasil build dan pemeriksaan isi ZIP tidak menggantikan pengujian pada perangkat Windows.

## Memperbarui instalasi source

1. Backup privat database MySQL, `.env`, folder `data/`, sesi WhatsApp, dan identitas mesin lisensi.
2. Hentikan aplikasi sebelum memperbarui source. Pertahankan konfigurasi dan data instalasi lama.
3. Gunakan Go sesuai `go.mod` dan Node.js minimal 22.12, lalu jalankan `npm run setup`.
4. Build frontend dan backend sesuai cara deployment Anda, lalu jalankan kembali aplikasi.
5. Periksa login, koneksi WhatsApp, Asisten AI, dan Blast melalui pratinjau serta nomor penguji sendiri.

Pertahankan `JWT_SECRET` lama agar pengaturan terenkripsi tetap terbaca. Akun, lisensi, dan pengetahuan bisnis berasal dari instalasi Anda; paket pembaruan tidak membawa data bisnis pengembang.

## Setelah pembaruan

Buka Asisten AI untuk meninjau nama dan instruksi CS. Periksa sumber Pengetahuan dan Produk, lalu uji jawaban melalui Simulasi AI sebelum mengaktifkan balasan otomatis.

Pada Blast atau Jadwal Blast, unduh **Contoh CSV** atau **Contoh Excel** dari dialog impor. Ganti nomor contoh dengan nomor penerima sendiri. Kolom tambahan seperti Paket dan Tagihan menjadi `{paket}` dan `{tagihan}` pada pesan; isi nilainya untuk setiap penerima.

Panduan tambahan: [Instalasi lokal](INSTALL-LOCAL.md), [Paket Windows](INSTALL-WINDOWS-MEMBER.md), dan [Pengaturan AI dan pengetahuan](AI-KNOWLEDGE.md).

<!-- NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3 -->
