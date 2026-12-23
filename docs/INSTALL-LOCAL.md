# Instalasi dengan MySQL atau MariaDB sendiri

Gunakan Node.js LTS minimal 22.12, npm, Go 1.26.11, dan satu database kosong khusus ChatLoop. Siapkan akun database dengan izin untuk database tersebut dan kode lisensi dari akun member.

## Siapkan aplikasi

Di folder yang berisi `package.json`, jalankan kedua perintah berikut.

```sh
npm run setup:env
npm run setup
```

Buka file `.env` yang baru dibuat. Isi `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` dan `DB_PASS` sesuai database Anda. Masukkan lisensi pada `LICENSE_KEY`. Pertahankan `JWT_SECRET` dan `SUPERADMIN_PASSWORD` acak yang dibuat untuk instalasi Anda.

## Jalankan

```sh
npm run build
go run ./backend
```

Buka http://127.0.0.1:3030/app dan masuk dengan `SUPERADMIN_USERNAME` serta `SUPERADMIN_PASSWORD` pada `.env`. Sambungkan WhatsApp dari dashboard. Biarkan terminal terbuka. Tekan Ctrl+C untuk berhenti.

Untuk membuka kembali, jalankan `go run ./backend` dari folder yang sama. Jika Anda mengubah tampilan, jalankan `npm run build` sebelum membuka kembali.

<!-- NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d -->
