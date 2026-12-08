# Menjalankan source ChatLoop di Windows

Untuk Windows 11 x64. Paket ini berisi source code; Anda tidak perlu memasang
Go, XAMPP, atau MySQL sendiri. Siapkan internet dan ruang disk untuk dependency
serta hasil build. Persiapan pertama dapat memerlukan beberapa menit atau lebih,
tergantung komputer dan koneksi. Pembukaan berikutnya menggunakan hasil yang tersimpan.

## Sekali saja: pasang Node.js

Unduh **Node.js LTS untuk Windows x64** dari [nodejs.org](https://nodejs.org/en/download)
dan pasang dengan pengaturan bawaan. Minimum versi 22.12. Setelah selesai,
tutup terminal lama jika ada.

## Buka ChatLoop

1. Ekstrak seluruh ZIP source ke folder baru, misalnya di **Documents**. Jangan
   menjalankan dari dalam ZIP.
2. Masuk ke folder yang berisi **package.json**. Klik kanan di area kosong,
   lalu pilih **Open in Terminal**. Bisa juga ketik **cmd** di kolom alamat folder.
3. Di terminal tersebut, ketik satu perintah:

   ```bat
   npm.cmd start
   ```

4. Tunggu sampai halaman setup terbuka di browser. Masukkan lisensi dari member
   area, pilih username, lalu buat password. Setelah siap, masuk ke dashboard.

Perintah `npm.cmd start` bekerja di PowerShell dan Command Prompt. Tambahan
`.cmd` menghindari pemanggilan `npm.ps1` yang bisa ditolak PowerShell; pengaturan
Execution Policy tidak perlu diubah.

Untuk pemakaian berikutnya, jalankan **npm.cmd start** lagi dari folder source yang
sama. Biarkan terminal tersebut terbuka; proses pendukung tidak membuka terminal
tambahan. Anda bisa meminimalkannya. Untuk berhenti, pilih **Tutup ChatLoop** pada
halaman pengaturan lokal atau tekan **Ctrl+C**, lalu tunggu hingga proses selesai.
Menutup tab browser saja tidak menghentikan aplikasi.

## Data dan pembaruan

Data, konfigurasi, serta sesi WhatsApp disimpan di `%LOCALAPPDATA%\ChatLoop`.
Mode ini memakai lokasi data yang sama dengan paket Windows ChatLoop sebelumnya.
Jangan hapus folder tersebut untuk memperbarui aplikasi.

Tutup ChatLoop, ekstrak ZIP source terbaru ke folder baru, lalu jalankan
`npm.cmd start` dengan akun Windows yang sama. Perubahan source akan dibangun ulang;
data dan lisensi yang sudah tersimpan tetap dipakai. Jika ChatLoop masih berjalan,
perintah hanya membuka aplikasi yang sedang aktif dan meminta Anda menutupnya
terlebih dahulu sebelum memakai source baru.

Untuk instalasi source lama yang memakai **MySQL/XAMPP sendiri** dan `.env` di
folder project, tetap gunakan [panduan instalasi manual](INSTALL-LOCAL.md).
`npm.cmd start` tidak memindahkan database tersebut secara otomatis dan tidak
mengubah `.env` pada folder source.

## Jika ada kendala

- Jika `npm.cmd` tidak dikenali, pasang Node.js dari situs resmi, tutup seluruh
  aplikasi Terminal/PowerShell, lalu buka terminal baru. Periksa `node -v` dan
  `npm.cmd -v`; keduanya harus menampilkan nomor versi sebelum melanjutkan.
- Jika unduhan gagal, periksa koneksi dan jalankan `npm.cmd start` lagi.
- Jika disk penuh, kosongkan ruang di drive sistem dan drive folder source;
  jangan hapus folder data ChatLoop untuk memperbaikinya.
- Jika lisensi belum dapat diperiksa, aktifkan tanggal/jam Windows otomatis,
  cocokkan zona waktu, pilih **Sync now**, lalu coba lagi.
- Halaman pengaturan lokal: `http://127.0.0.1:13330/`. Laporan diagnostik dapat
  diunduh dari sana; log tersimpan di `%LOCALAPPDATA%\ChatLoop\logs`.
- Jika ada deteksi Windows Security, hentikan setup dan laporkan nama deteksi
  serta file yang terkena. Biarkan file dikarantina dan perlindungan aktif.

Source Go tetap dikompilasi menjadi executable lokal saat dijalankan. Mengirim
source tidak menjamin bebas deteksi antivirus. Komponen Go dan MariaDB diunduh
dari situs resmi dengan SHA-256 yang ditetapkan; ChatLoop dibangun dari source
di komputer Anda. Skrip tidak menambahkan Exclusions atau mematikan Defender.

Folder `source-runtime` di dalam data ChatLoop menyimpan alat build dan hasil
kompilasi. Jika file yang sudah terpasang hilang atau berubah, setup berhenti
agar penyebabnya dapat diperiksa, bukan membuat ulang file yang dikarantina
secara berulang. Paket source tidak menyertakan folder runtime milik pengguna.

<!-- NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3 -->
