# CHATLOP GoodWorks • Panduan pembaruan 23 Desember 2026

**Jangan langsung deploy.** Paket ini khusus instalasi lama chat.goodworks.biz.id dengan konfigurasi docker-compose.yml dari chat-main. Kerjakan saat trafik sepi. Selama pemeliharaan sambungan WA ke server akan terputus sementara. Jangan logout, hapus nomor, atau pindai QR baru selama pemeriksaan.

## 1. Persiapan tanpa mengubah layanan

- Di Coolify, catat commit aktif, resource, nama project Compose dan nama volume asli. Simpan konfigurasi environment secara privat. Pertahankan seluruh nilai lama, terutama DB_PASS, MYSQL_ROOT_PASSWORD, JWT_SECRET, SECRET_ENCRYPTION_KEY, LICENSE_KEY dan SUPERADMIN_PASSWORD. Jangan salin .env dari laptop. Jangan unggah data sesi ke Git.
- Pastikan perangkat masih terdaftar di WhatsApp pada HP. Dashboard 0/1 berarti koneksi belum terkonfirmasi. Periksa antrean blast, follow-up, AI dan jadwal karena worker dapat melanjutkan pekerjaan setelah restart.
- Matikan auto-deploy sementara. Siapkan isi ZIP sebagai satu versi utuh di branch privat. Gunakan folder bersih agar file Go lama tidak tercampur. Pertahankan riwayat Git dan commit lama untuk pemulihan. Pastikan Dockerfile, docker-compose.yml, .dockerignore, frontend, backend dan scripts berada di akar repository. README dan petunjuk Windows bawaan hanya untuk penggunaan lokal.
- Di host VPS yang menjalankan Docker, ekstrak ZIP ke direktori privat baru di luar volume aktif. Perlu ruang untuk build, dump, seluruh media, salinan sesi, serta MySQL uji. Periksa dengan df -h dan docker system df. Jangan jalankan dari terminal /app atau mysql.

## 2. Backup dan uji salinan di VPS

Masuk ke direktori hasil ekstrak yang memuat Dockerfile. Jalankan saat siap memulai masa pemeliharaan.

```bash
sudo bash CEK-DAN-BACKUP.sh
```

Skrip mengenali satu app berdasarkan domain dan label Compose, memeriksa provider AI dan volume, lalu membangun image. Setelah MySQL uji siap, skrip menghentikan app lama. MySQL asli tetap hidup. File disimpan privat di /root/goodworks-backup-… termasuk mysql.sql.gz, app-data.tar, license-state.tar, volumes.txt dan SHA256SUMS. Simpan juga salinan cadangan terenkripsi di lokasi terpisah. Jangan bagikan arsip, kredensial atau isi log mentah.

Skrip memulihkan dump ke MySQL sementara tanpa jaringan luar, menguji migrasi, membuka salinan sesi SQLite tanpa menghubungi WA dan membandingkan jumlah baris chat. Container uji dihapus setelah selesai. Hanya lanjutkan jika muncul **LULUS**. Catat jumlahnya. Angka 52.485 pada screenshot adalah pesan belum dibaca, bukan total baris.

Jika gagal, hentikan proses pembaruan. Bila app sudah dihentikan dan belum ada deploy baru, periksa docker ps. Setelah memastikan tidak ada app pengganti, jalankan docker start diikuti ID app lama yang dicetak skrip. Ulangi backup sebelum percobaan berikutnya. Jika perangkat hilang atau sesi tidak valid, periksa volume dan perangkat tertaut terlebih dahulu.

## 3. Satu kali deploy

1. Setelah LULUS biarkan app lama berhenti. Gunakan resource Coolify yang sama, commit baru dan Docker Compose yang sama. Hindari dua instance aktif. Jangan pilih reset volume, hapus database atau menjalankan docker compose down -v.
2. Cocokkan mount lama mysql-data ke /var/lib/mysql, app-data ke /app/data, license-state ke /home/chatlop/.config dan /etc/machine-id hanya baca. Pertahankan port 3030 serta nama database wa_assistant. Redeploy sekali.
3. Periksa log [upgrade] chat sebelum dan sesudah, lalu Database ready. Bandingkan dengan hasil backup. /healthz hanya memeriksa layanan dan MySQL. Buka /app dengan akun server lama. Periksa chat lama dan terbaru, lampiran, kontak, label, pengaturan AI serta nomor yang sama. Pastikan status 1/1 lalu uji kirim dan terima dengan nomor sendiri. Aktifkan kembali auto-deploy bila sebelumnya aktif setelah verifikasi.
4. Jika 0/1 berlanjut, cek log koneksi dan perangkat tertaut di HP. Jangan reset volume. Sesi yang dicabut WhatsApp mungkin perlu ditautkan ulang menggunakan nomor yang sama setelah riwayat dipastikan aman.

## Pemulihan jika deploy baru sudah mulai

Hentikan app baru dan simpan snapshot kondisi terbaru, termasuk pesan yang masuk setelah backup. Migrasi MySQL tidak seluruhnya dapat di-rollback otomatis. Jangan langsung menimpa volume aktif atau menjalankan kode lama pada SQLite yang sudah dimigrasikan. Verifikasi sha256sum -c SHA256SUMS dari folder backup. Pulihkan ketiga cadangan ke volume terpisah dengan izin pemilik asli, impor dump ke database wa_assistant yang kosong pada MySQL 8.0.46 terisolasi, lalu cocokkan jumlah chat. Gunakan commit lama, environment lama dan ketiga volume hasil pemulihan bersama-sama. Pastikan hanya satu app yang memegang sesi. Rekonsiliasi pesan baru sebelum beralih. Jika ragu, berhenti sebelum menulis ke volume aktif.

## Cakupan dan batasan

Kode aplikasi mengikuti rilis lokal 1.12.0. Label 1.13.8 pada chat-main adalah penyesuaian terpisah berbasis 1.11.0. UI mengikuti versi lokal, termasuk login server tanpa launcher Windows. Fitur khusus lama seperti preset grup, panel detail grup dan provider Coding Portal/Custom AI tidak dipindahkan. Tabel preset lama tidak dihapus. Pemeriksa berhenti jika provider khusus masih aktif.

Paket menjaga jalur sesi, menolak riwayat kosong dan ketidakcocokan perangkat, memblokir perpindahan nomor, menonaktifkan pembersihan media dan pesan sistem saat startup serta menolak penggabungan duplikat. Pantau ruang disk. Mode ini khusus upgrade dan dapat menahan startup juga pada restart berikutnya jika sesi dicabut. Pemeriksaan jumlah tidak menjamin isi setiap baris identik. Sinkronisasi normal WA tetap berjalan setelah tersambung.

Build frontend dan backend Linux amd64 serta pengujian router, struktur kolom lama dan sesi SQLite contoh lulus di lingkungan pengembangan. Skrip Bash diperiksa sintaksnya. Docker, migrasi MySQL asli, lisensi aktif dan status sambungan WhatsApp perlu diverifikasi di VPS.
