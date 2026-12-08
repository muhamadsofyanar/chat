# Pembaruan source ChatLoop v1.9.0

Pembaruan 13 September 2026 tetap memakai versi **1.9.0**. Pembaruan mencakup
handoff sesuai konteks, pemeriksaan jawaban, koreksi pengetahuan, persona, dan
pencarian semantik yang menyertakan konteks produk.

## Memperbarui instalasi aktif

1. Buat backup privat database MySQL, `.env`, folder `data/`, database/sesi
   WhatsApp seperti `wa-assistant.db`, dan identitas mesin lisensi jika tersedia.
2. Hentikan aplikasi sebelum mengganti source. Ekstrak paket ke folder terpisah
   untuk diperiksa, lalu perbarui file source pada instalasi aktif.
3. Pertahankan `.env`, `JWT_SECRET`, `LICENSE_KEY`, data, sesi, dan identitas mesin
   instalasi lama. Jangan menggantinya dengan template kosong dari paket.
4. Jalankan `npm run setup` untuk menyelaraskan dependensi. Pada deployment
   production, build ulang frontend dan backend dengan konfigurasi deployment
   yang digunakan, lalu restart servicenya.
5. Periksa login, koneksi WhatsApp, dan simulasi asisten sebelum melanjutkan
   operasi. Akun dan password lama tidak direset oleh pembaruan source.

JWT lama diperlukan untuk membaca konfigurasi yang terenkripsi. Hindari membuat
JWT baru pada instalasi yang sudah berisi data.

## Pengetahuan dan embedding

Key AI diisi atau dipertahankan melalui aplikasi. Pembaruan ini tidak membawa key
atau pengetahuan bisnis milik instalasi pengembang. Pengetahuan bisnis Anda tetap
berasal dari database instalasi sendiri.

FAQ produk kini menyertakan konteks produk pada indeks. Vektor dari format lama
perlu diperbarui meskipun model embedding tidak berubah. Buka menu Pengetahuan,
tunggu indeks selesai, lalu periksa status siap dan jumlah terindeks. Jika belum
lengkap, jalankan pembaruan pencarian dari aplikasi. Pengindeksan memakai layanan
embedding sesuai key dan saldo penyedia Anda.

Uji pertanyaan harga, fitur, aturan bisnis, dan parafrasa melalui simulator.
Periksa sumber jawaban dan aturan bisnis setelah menerbitkan koreksi. Panduan
konfigurasi tersedia di [Pengaturan AI dan pengetahuan](AI-KNOWLEDGE.md).

<!-- NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3 -->
