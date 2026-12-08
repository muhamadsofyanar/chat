# Pembaruan ChatLoop 1.11.0

Rilis minor tanpa perubahan yang memutus kompatibilitas. Kolom dan tabel database baru bersifat aditif dan dibuat otomatis saat aplikasi pertama kali berjalan. Backup database, konfigurasi, sesi WhatsApp, dan media sebelum memperbarui, seperti biasa.

## Yang baru

- Inbox tampil baru: daftar chat, area percakapan, composer, dan panel detail yang presisi dan responsif. Mode gelap kini memakai abu netral ala Microsoft yang lebih nyaman untuk kerja lama.
- Riwayat panjang tetap cepat: daftar chat dan thread pesan tervirtualisasi, pencarian didebounce, dan pemuatan pesan lama menjaga posisi scroll tetap stabil tanpa getar.
- Seret dan letakkan berkas: jatuhkan gambar, video, audio, atau dokumen langsung ke area chat untuk melihat preview profesional sebelum mengirim. Menempel gambar dari clipboard (Ctrl+V) juga didukung.
- Reaksi emoji dua arah: reaksi dari WhatsApp tampil sebagai chip di pesan yang tepat, dan operator kini dapat memberi, mengganti, atau mencabut reaksi langsung dari inbox (hover pesan atau menu opsi pesan).
- Sematan pesan, arsip chat mengikuti WhatsApp, label percakapan (lihat, pasang, buat, dan lepas) dari inbox.
- Pengalihan ke CS dapat diatur per nomor: frasa pemicu tambahan, teks pemberitahuan, jawab-dulu, dan masa jeda AI.
- Penuntun pertama kali pakai (setup wizard) untuk nomor baru.

## Catatan peningkatan

- Tidak perlu migrasi manual. Instalasi lama langsung memakai kolom baru dengan nilai bawaan yang aman.
- Reaksi di grup memerlukan identitas pengirim yang sudah tersinkron. Bila belum tersedia, jalankan sinkronisasi riwayat dari menu Inbox.
- Paket Windows dan VPS mengikuti langkah pembaruan yang sama seperti rilis sebelumnya: ganti file program pada instalasi yang sama, pertahankan .env dan data.

<!-- NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3 -->
