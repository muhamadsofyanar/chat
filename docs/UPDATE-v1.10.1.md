# Pembaruan ChatLoop v1.10.1

11 Oktober 2026. Pembaruan ini memperbaiki Asisten AI dan mempertahankan fitur profil CS serta variabel custom Blast dari v1.10.0.

## Perbaikan

Pertanyaan anggaran mendapat pilihan dan perhitungan dari produk yang tersedia, dengan klarifikasi bila diperlukan.

Pertanyaan gabungan diperiksa per bagian. Informasi yang tersedia tetap dijawab ketika bagian lainnya perlu diperiksa oleh tim.

Harga dan informasi terbaru dari Produk atau Pengetahuan diutamakan dibandingkan riwayat percakapan lama.

Pengantar bantuan tim disertai pencatatan antrean CS. Pertanyaan tambahan saat pendaftaran berlangsung tetap ditangani tanpa menyelesaikan transaksi secara otomatis.

Pemeriksaan jawaban diperketat untuk menjaga kesesuaian fakta, sumber, dan tindakan yang dijanjikan kepada pelanggan.

Alur Otomatis kini memiliki dua pilihan tampilan: **Tombol WhatsApp** dan **Teks bernomor**. Pilihan tombol menyesuaikan menjadi teks jika satu menu berisi lebih dari 3 pilihan atau nama pilihan melebihi 24 karakter. Emoji dapat dipilih, diganti, atau dihapus di kolom Nama pilihan, dan ikut terlihat pada pratinjau serta pesan WhatsApp.

Integrasi API disederhanakan menjadi **Mulai integrasi**, **Dokumentasi API**, dan **Webhook**. Dokumentasi yang gagal terbuka pada instalasi VPS/web diperbaiki. Referensi ringkas dan unduhan OpenAPI tetap tersedia jika tampilan interaktif gagal dimuat.

## Memperbarui paket Windows

1. Tutup ChatLoop melalui **Pengaturan / tutup ChatLoop** pada halaman login. Pastikan aplikasi dan database sudah berhenti.
2. Simpan salinan privat folder `%LOCALAPPDATA%\ChatLoop` selagi aplikasi berhenti. Simpan juga folder program lama sebagai cadangan; jangan menjalankan dua versi bersamaan.
3. Ekstrak seluruh paket Windows v1.10.1 ke folder baru. Biarkan folder `runtime` bersama `ChatLoop.exe`.
4. Jalankan `ChatLoop.exe` dari folder baru. Data tetap dibaca dari `%LOCALAPPDATA%\ChatLoop`; jangan hapus folder data atau mengganti akun/lisensi yang sudah tersimpan.
5. Periksa login, WhatsApp, Pengetahuan, Produk, serta jadwal lama sebelum melanjutkan pekerjaan.

Paket Windows masih berlabel **preview**. Build dan isi arsip sudah diperiksa, tetapi uji instalasi lengkap pada Windows bersih, penandatanganan program, dan penyematan public key verifikasi lisensi belum selesai. Gunakan untuk pengujian terbatas sebelum distribusi umum.

## Memperbarui instalasi source

1. Buat backup privat database MySQL/MariaDB, `.env`, folder `data/`, sesi WhatsApp, dan identitas mesin lisensi. Pastikan backup dapat dipulihkan.
2. Hentikan aplikasi lalu perbarui source. Pertahankan konfigurasi dan data lama, termasuk `JWT_SECRET`, agar pengaturan terenkripsi tetap terbaca.
3. Gunakan Go sesuai `go.mod` dan Node.js minimal 22.12, lalu jalankan `npm run setup`.
4. Build **frontend dan backend** sesuai cara instalasi Anda, kemudian jalankan kembali aplikasi. Perbaikan dokumentasi membutuhkan backend baru dan seluruh isi `frontend/dist`, termasuk folder `vendor`; mengganti frontend saja belum cukup pada instalasi yang dilayani langsung oleh backend.
5. Periksa login, koneksi WhatsApp, Asisten AI, dan jadwal menggunakan nomor penguji sendiri.

Backup otomatis sebelum migrasi belum tersedia. Paket tidak membawa akun, lisensi, API key, data bisnis, atau sesi WhatsApp pengembang.

## Memeriksa hasil pembaruan

Tinjau nama dan instruksi Asisten AI, Pengetahuan yang sudah diterbitkan, serta harga Produk. Coba pertanyaan anggaran, dua pertanyaan sekaligus, perubahan harga, dan permintaan bantuan tim melalui Simulasi AI lalu nomor WhatsApp penguji.

Perbaikan ini diuji melalui percakapan WhatsApp nyata pada runtime macOS dengan model DeepSeek, termasuk perubahan nama profil dan harga produk. Hasilnya berlaku untuk skenario yang diuji; pengujian tersebut tidak menggantikan uji perangkat Windows atau seluruh provider.

Pergantian provider otomatis dan kuota token harian belum ditambahkan pada versi ini.

<!-- NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3 -->
