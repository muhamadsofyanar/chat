# Perlindungan lisensi dan distribusi ChatLoop

## Batas perlindungan

Paket runtime berisi binary backend, bukan source Go. Lisensi menghambat penggunaan tanpa hak; source lengkap tetap dapat dimodifikasi oleh penerimanya. Watermark membantu menelusuri asal paket dan bukan bukti otomatis bahwa pemilik akun sengaja menjualnya. Pemeriksaan admin tetap diperlukan sebelum pencabutan.

## Protokol resmi

ChatLoop 1.10.2 menggunakan POST /api/license/v3/verify. V3 menambahkan bukti kepemilikan kunci instalasi dan izin offline bertanda tangan tanpa mengubah format V1/V2 milik aplikasi lain. Trust authority dan public key tertanam di backend/license/trust.json. Konfigurasi member tidak dapat mengganti public key, URL otoritas, atau batas offline aplikasi resmi.

Permintaan Ed25519 mengikat hash lisensi, produk, hak runtime, identitas instalasi, hash perangkat, public key instalasi, nonce, counter, dan waktu. LMS memverifikasi bukti sebelum mengunci baris lisensi dan memperbarui slot/counter secara atomik. Counter yang diputar ulang ditolak. Identitas perangkat hanya dikirim sebagai hash; pesan WhatsApp dan data pelanggan tidak dikirim ke LMS.

Balasan LMS ditandatangani menggunakan kunci khusus ChatLoop yang disimpan di server. Public key saja masuk paket. Izin mengikat identitas yang sama, hak fitur, jadwal pembaruan, dan batas waktu absolut. Pembaruan berjarak acak 12–24 jam; toleransi total paling lama 48 jam sejak penerbitan. Cache diverifikasi setiap menit secara lokal. Gangguan jaringan memakai retry sekitar satu jam, tetap dibatasi kedaluwarsa izin. Penolakan bertanda tangan menghapus izin lokal, termasuk status penolakan baru yang belum dikenal aplikasi.

Windows menyimpan kunci/cache menggunakan DPAPI pada akun Windows terkait. Linux/macOS memakai file khusus pengguna berizin 600 di luar folder aplikasi. Path identitas mengikat penyimpanan kunci agar menyalin folder tidak menyalin hak aktivasi. Satu identitas hanya dapat dijalankan satu proses pada akun sistem yang sama. Windows DPAPI bukan TPM attestation; administrator yang menguasai seluruh OS atau snapshot VPS tetap berada di luar jaminan anti-kloning mutlak.

Cache memeriksa batas server, perubahan jam mundur, dan tenggat monotonic pada proses yang sedang berjalan. Pemulihan backup identitas/izin beserta manipulasi jam OS oleh administrator tidak dapat dicegah mutlak oleh software lokal. Pencabutan yang dilakukan saat perangkat offline berlaku paling lambat saat izin lama habis.

## Migrasi dan kompatibilitas

V3 mengikat ulang slot yang sama tanpa menghabiskan kuota tambahan. Setelah slot ditingkatkan, V1/V2 tidak boleh memverifikasinya. Lisensi yang sudah memakai V3 hanya dapat mengaktifkan slot baru menggunakan V3, termasuk setelah reset. Slot lama lain pada lisensi yang sama tetap kompatibel sampai ikut diperbarui; selama transisi, perlindungannya tetap mengikuti aplikasi lama. Kunci KulaPOS/Sebarin tidak dapat dipakai untuk ChatLoop.

Perubahan database LMS bersifat tambahan. Urutannya: backup, tambah kolom, siapkan signer khusus, deploy endpoint LMS, uji kontrak, kemudian distribusikan aplikasi. Jangan mengganti signer V1/V2 untuk migrasi ini. Mengganti signer V3 memerlukan distribusi public key baru terlebih dahulu; jangan merotasinya sepihak.

## Distribusi dan beban LMS

Source diberikan melalui unduhan personal LMS. Paket yang sama untuk pembeli, versi, dan master yang sama disimpan privat dan dipakai kembali; izin pemilik serta audit pengiriman diperiksa setiap unduhan. Cache dibatasi sekitar 1 GiB dan tujuh hari. ZIP master merupakan bahan penerbitan, bukan salinan personal untuk dibagikan langsung kepada semua pembeli.

Semua binary runtime memakai stripping debug dan trimpath. Launcher Windows memakai garble v0.17.0. Backend tidak diobfuscate: library AI Eino/Sonic memakai JIT yang tidak kompatibel dengan garble. Aturan lisensi bertanda tangan tetap wajib; algoritma AI yang telah diuji tidak diubah untuk memaksakan obfuscation. Crash diagnostics tetap dipertahankan; tidak menggunakan mode tiny. Build gagal jika trust resmi tidak valid atau, untuk launcher Windows, tool obfuscation yang sesuai tidak tersedia. Untuk build launcher, gunakan instalasi Go 1.26 di luar GOMODCACHE dan pasang garble v0.17.0. Toolchain otomatis yang berada di module cache tidak dapat dipakai oleh linker garble. Verifikasi manifest/checksum memeriksa konsistensi artefak, bukan sertifikasi penerbit Windows.

Tidak ada Authenticode pada rilis ini. Tanda tangan izin LMS tidak menghilangkan peringatan SmartScreen atau menggantikan sertifikat penerbit. Tidak ada proses AI, pemeriksaan per pesan, atau pengiriman riwayat chat ke LMS untuk lisensi.

## Pengujian

Jalankan go test -race ./backend/license dan npm run test:release. Pipeline lintas Windows/macOS/Linux menjalankan pengujian penyimpanan perangkat. Uji backend LMS mencakup migrasi, penolakan downgrade, replay, perangkat berbeda, pencabutan, batas slot, expiry, serta cache paket yang tidak boleh melewati otorisasi.

<!-- NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3 -->
