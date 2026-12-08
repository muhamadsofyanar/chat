# ChatLoop v1.11.0 untuk Windows

Paket Windows ini disiapkan agar Anda tidak perlu memasang XAMPP, Node.js, atau Go. Saat setup pertama, hubungkan komputer ke internet dan pastikan tanggal, jam, serta zona waktu Windows benar.

1. Ekstrak seluruh isi ZIP ke folder baru. Jangan menjalankan program langsung dari dalam ZIP.
2. Klik dua kali **ChatLoop.exe**. File pendukung ada di folder `runtime`; biarkan folder tersebut bersama program.
3. Pada pemakaian pertama, masukkan key lisensi, pilih username (bawaan `superadmin`), lalu buat password. Simpan username dan password tersebut.
4. Halaman login akan terbuka otomatis ketika aplikasi siap. Username sudah terisi; masukkan password akun Anda.
5. Sambungkan nomor WhatsApp lewat QR di dashboard, lalu ikuti panduan **Asisten AI** dan **Simulasi AI** sebelum mengaktifkan balasan otomatis.

Untuk penggunaan berikutnya, cukup klik dua kali **ChatLoop.exe**. Lisensi dan akun tersimpan di komputer ini; key tidak perlu dimasukkan ulang. Aplikasi membuka halaman login setelah siap, dengan username yang tersimpan.

Untuk menutup aplikasi dan database dengan rapi, buka **Pengaturan / tutup ChatLoop** dari halaman login (atau `http://127.0.0.1:13330/`), lalu klik **Tutup ChatLoop**. Menutup tab browser saja membuat ChatLoop tetap berjalan. Komputer harus tetap menyala dan ChatLoop berjalan agar jadwal, follow-up, dan balasan otomatis diproses.

Data pribadi tersimpan di `%LOCALAPPDATA%\ChatLoop`, terpisah dari folder program. Saat memperbarui versi, tutup ChatLoop, ekstrak paket baru ke folder baru, lalu jalankan `ChatLoop.exe` dari folder baru. Jangan hapus folder data tersebut. Backup yang dapat dipulihkan harus mencakup database MySQL/MariaDB, sesi WhatsApp, media, dan konfigurasi; fitur backup otomatis masih dalam pengembangan.

Jika halaman tidak terbuka, buka `http://127.0.0.1:13330/` secara manual. Pesan kesalahan awal tampil di halaman ini. Klik **Unduh laporan diagnostik** untuk menyimpan status teknis tanpa password atau lisensi. Log lokal ada di `%LOCALAPPDATA%\ChatLoop\logs`; periksa dulu isinya sebelum dibagikan karena dapat memuat informasi operasional.

Jika pernah memakai preview pertama, gunakan username **superadmin** dan password yang Anda buat saat itu. Paket terbaru membaca lisensi dan data lama secara otomatis. **Ganti lisensi** adalah pilihan tambahan jika Anda menerima key pengganti, bukan langkah wajib setiap membuka aplikasi.

Jika preview lama menampilkan **Permintaan tidak valid** setelah mengirim form setup atau menutup aplikasi, gunakan **revisi 3 atau yang lebih baru**. Restart Windows agar launcher lama berhenti, ekstrak paket terbaru ke folder baru, lalu jalankan **ChatLoop.exe**. Buka halaman baru dari launcher tersebut; folder data tidak perlu dihapus.

Revisi 4 juga memperbaiki warna halaman login pada mode gelap agar judul, tab, dan kolom isian tetap terbaca.

Revisi 5 menambahkan impor pengetahuan dari PDF teks, pemeriksaan kesiapan AI,
dan perbaikan keputusan pengalihan ke CS. Buka **Asisten AI → Pengetahuan →
Tambah bahan → Unggah PDF**, tinjau dan terbitkan hasilnya, lalu uji di Simulasi
AI sebelum mengaktifkan balasan otomatis. PDF hasil scan perlu OCR terlebih dahulu.

Versi aplikasi **1.10.0** memperbarui profil dan instruksi Asisten AI, Inbox, serta Blast dan Jadwal Blast dengan variabel custom. Contoh CSV/Excel dapat diunduh langsung dari dialog impor penerima. Nomor revisi launcher terpisah dari versi aplikasi; rilis 1.10.0 memakai launcher revisi 5.

Versi **1.10.1** memperbaiki jawaban Asisten AI dan pemuatan dokumentasi API, merapikan Integrasi API, serta menambahkan pemilih emoji pada Alur Otomatis. Panduan pembaruan ada pada `docs/UPDATE-v1.10.1.md` di dalam paket.

Versi **1.10.2** memperkuat lisensi perangkat dan memakai izin tersimpan yang ditandatangani LMS. Paket Windows revisi **7** memperbaiki terminal yang dapat muncul saat proses AI dan pembaca media/dokumen berjalan. Proses tersebut berjalan di latar belakang; log diagnostik tetap tersedia. Panduan pembaruan ada di `docs/UPDATE-v1.10.2.md`.

Paket belum memiliki sertifikat penerbit Windows (Authenticode). Windows dapat menampilkan peringatan penerbit tidak dikenal; tanda tangan lisensi LMS tetap diwajibkan. Paket berlabel **preview** dibuat untuk pengujian dan memerlukan uji pada Windows bersih serta verifikasi database dan lisensi nyata sebelum distribusi luas.

Jika Windows Security mendeteksi ancaman pada file ChatLoop, hentikan setup dan laporkan nama deteksi serta versi paket kepada penyedia ChatLoop. Biarkan file dikarantina dan perlindungan Windows aktif. Pemeriksaan ancaman berbeda dari peringatan penerbit tidak dikenal; revisi 7 belum membuktikan deteksi pada revisi 6 sudah terselesaikan. Member tidak perlu menambah Exclusions untuk mengikuti panduan setup ini.

<!-- NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3 -->
