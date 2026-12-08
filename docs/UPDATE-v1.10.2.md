# Pembaruan ChatLoop 1.10.2

Pembaruan ini memperkuat aktivasi perangkat dan mengurangi pemeriksaan lisensi ke LMS. Fitur WhatsApp dan AI tetap berjalan di instalasi member.

## Sebelum memperbarui

Backup database, konfigurasi, sesi WhatsApp, dan media. Hentikan aplikasi sebelum mengganti file. Jangan menghapus data atau membuat instalasi baru untuk memperbarui instalasi yang sama.

Windows: ekstrak paket baru ke folder program baru. Untuk paket source, jalankan `npm.cmd start` dari folder yang berisi `package.json`; untuk paket aplikasi, jalankan ChatLoop.exe. Gunakan akun Windows yang sama. Launcher mempertahankan direktori data di LocalAppData. Identitas keamanan disimpan terpisah di direktori konfigurasi pengguna Windows dan dilindungi DPAPI.

VPS: ganti binary dan frontend pada direktori instalasi yang sama, dengan pengguna layanan yang sama. Pertahankan .env, data, dan direktori konfigurasi pengguna layanan.

## Aktivasi setelah pembaruan

Pembaruan pertama memerlukan koneksi ke LMS. Slot instalasi lama dimigrasikan, bukan ditambah. Perangkat lain pada lisensi yang sama tetap berjalan selama belum diperbarui; setelah sebuah perangkat dimigrasikan, perangkat tersebut harus memakai versi baru.

Izin resmi diperbarui otomatis setiap 12–24 jam. Gangguan LMS dapat menggunakan izin tersimpan sampai batas yang ditandatangani server, maksimum 48 jam sejak penerbitan, atau lebih singkat bila lisensi berakhir. Restart tidak memperpanjang batas ini. Jam perangkat harus benar.

Jika mengganti komputer, akun sistem, atau direktori instalasi VPS, gunakan menu Lisensi di akun LMS untuk melepas perangkat lama. Data aplikasi tidak perlu dihapus. Salinan folder dan file identitas tidak menggantikan proses pemindahan perangkat.

## Paket Windows

Paket source preview revisi 2 memperbarui Go ke 1.26.9 serta dependensi pemrosesan gambar, jaringan, XPath, JSON, QUIC, dan gRPC yang terdampak advisori keamanan. Semua dependency npm kini memiliki URL unduhan resmi dan checksum SHA-512 di lockfile. Pemeriksaan paket menolak lockfile yang tidak lengkap.

Member cukup memasang Node.js LTS sekali, lalu menjalankan `npm.cmd start`. Perintah ini dapat digunakan di PowerShell tanpa mengubah Execution Policy. Skrip menyiapkan Go dan MariaDB dari unduhan resmi yang diperiksa checksum-nya, membangun aplikasi, lalu membuka halaman setup. Terminal awal tetap terbuka selama aplikasi berjalan; proses pendukung dibuat tanpa jendela konsol tambahan. Lihat [panduan source Windows](INSTALL-WINDOWS-SOURCE.md).

Paket preview revisi 7 memperbaiki pembuatan proses latar belakang di Windows. Mesin AI, instalasi komponen AI, dan pembaca media/dokumen memakai mode tanpa jendela konsol. Penanganan hasil, log, dan batas waktu proses tetap berjalan. Untuk mengganti revisi 6, tutup ChatLoop melalui halaman pengaturan, ekstrak seluruh paket revisi 7 ke folder baru, lalu buka ChatLoop.exe dari folder tersebut dengan akun Windows yang sama. Tidak perlu menghapus data atau memasukkan ulang lisensi.

Paket ini belum memiliki sertifikat penerbit Windows (Authenticode), sehingga Windows dapat menampilkan peringatan penerbit tidak dikenal. Tanda tangan kriptografis lisensi dari LMS tetap diwajibkan dan merupakan mekanisme yang berbeda. Cocokkan checksum dengan saluran unduhan resmi; jangan menonaktifkan antivirus.

Deteksi Defender pada ChatLoop.exe revisi 6 masih memerlukan peninjauan Microsoft; revisi 7 memperbaiki terminal dan tidak menyatakan deteksi tersebut selesai. Jika ada deteksi ancaman, biarkan file dikarantina dan hubungi penyedia ChatLoop. Sertifikat penerbit juga tidak menjamin sebuah file akan lolos pemeriksaan antivirus.

Paket berlabel preview tetap memerlukan uji instalasi pada Windows bersih dengan Defender aktif sebelum dibagikan luas.

<!-- NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3 -->
