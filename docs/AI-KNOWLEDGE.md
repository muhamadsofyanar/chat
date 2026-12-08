# Pengaturan AI dan pencarian pengetahuan

Model percakapan memakai DeepSeek atau OpenRouter sesuai **AI & Model**.
Pencarian pengetahuan memakai **Google EmbeddingGemma 2** otomatis di mesin/server
ChatLoop. Pencarian ini tidak membutuhkan API key atau saldo embedding.

## Mengaktifkan pencarian semantik

1. Jalankan ChatLoop dengan koneksi internet pada penggunaan pertama. Runtime
   dan model diunduh otomatis, kemudian disimpan untuk penggunaan berikutnya.
2. Buka **AI & Model → Pencarian pengetahuan** dan tunggu status **Aktif**.
3. Buka Pengetahuan pada asisten, terbitkan sumber yang telah ditinjau, dan tunggu
   pengindeksan selesai. Gunakan pembaruan pencarian jika masih ada yang belum
   terindeks.
4. Pastikan status siap, lalu uji pertanyaan melalui simulator. Periksa sumber
   yang dipakai dan hasil pemeriksaan jawaban.

Pencarian memadukan makna, kata kunci, dan konteks produk. Indeks hanya memakai
sumber yang sudah diterbitkan dan masih berlaku. Nama produk membantu menemukan
FAQ umum; fakta harga, akses, dan aturan tetap harus ada dalam isi pengetahuan.

## Mengoreksi jawaban

Gunakan **Koreksi dan Ajarkan** untuk menyiapkan perbaikan, periksa isinya, lalu
terbitkan revisi yang benar. Persona mengatur identitas dan gaya pelayanan;
pengetahuan terbit menjadi rujukan fakta bisnis. Jika dua sumber aktif
bertentangan, selesaikan konflik dan arsipkan versi yang sudah tidak berlaku.

Pergantian model atau format indeks membutuhkan vektor yang sesuai. Jika layanan
embedding gagal, pencarian kata kunci tetap tersedia. Status indeks siap tidak
menjamin semua jawaban benar; lakukan simulasi setelah mengubah pengetahuan.

Key model percakapan tetap disimpan melalui aplikasi. EmbeddingGemma 2 mencari
informasi; model chat/vision menyusun jawaban dan membaca gambar pelanggan.
Pengaturan pembaca gambar muncul pada pengaturan utama bila diperlukan.

Runtime mendukung macOS Intel/Apple Silicon, Windows x64, dan Linux glibc
x64/ARM64. Unduhan model teks sekitar 314 MB, ditambah tokenizer dan runtime.
Sediakan ruang disk dan RAM tambahan untuk proses model; kebutuhan total juga
bergantung pada database, jumlah nomor WhatsApp, dan panjang bahan pengetahuan.
Data model tersimpan di `data/embeddinggemma-2` relatif terhadap folder kerja
backend; operator dapat menentukan lokasi melalui `CHATLOOP_EMBEDDING_DIR`.
Model tidak dimasukkan ke ZIP source. Paket executable membawa kode pengelola
runtime, lalu menyiapkan dependensi secara otomatis pada mesin tujuan.

## Bahan dari PDF

1. Buka **Asisten AI → Pengetahuan → Tambah bahan → Unggah PDF**.
2. Pilih PDF, maksimal **5 MB, 80 halaman, dan 120.000 karakter**.
3. Klik **Baca PDF**, lalu periksa teks setiap halaman, terutama harga dan tabel.
4. Klik **Simpan sebagai draf**, lalu **Tinjau draf PDF**.
5. Cocokkan isi dengan dokumen asli, lalu **Terbitkan** bahan yang benar.

Nama file dan halaman sumber tersimpan pada bahan. Isi PDF tidak diringkas atau
diubah menjadi fakta baru oleh model saat impor. Unggahan ulang PDF yang sama
tidak menggandakan versi yang masih tersedia. File asli tidak dipublikasikan
di folder media; yang disimpan adalah teks draf dan asal halamannya.

PDF hasil scan/gambar belum dibaca dengan OCR otomatis. Jika sebagian halaman
tidak terbaca, aplikasi menampilkan nomor halamannya dan meminta konfirmasi
sebelum menyimpan bagian lainnya. PDF tanpa teks, rusak, atau terkunci ditolak
dengan petunjuk perbaikan. Tata letak kolom/tabel kompleks tetap perlu ditinjau.

Tombol **Unduh contoh bahan untuk diisi** menyediakan struktur teks yang dapat
disalin ke Word/Google Docs, diisi sesuai bisnis, lalu diekspor menjadi PDF.

## Pemeriksaan sebelum mengaktifkan balasan otomatis

Ringkasan **Asisten AI** menampilkan kesiapan persona, penyedia, pengetahuan,
indeks pencarian, simulasi jawaban bisnis, dan simulasi pengalihan ke CS.
Pemeriksaan juga dijalankan oleh server saat mengaktifkan AI. AI tetap dapat
diuji melalui **Simulasi AI** ketika balasan otomatis nonaktif.

Untuk Agentic AI, uji jawaban harus benar-benar memakai sumber dan lolos
pemeriksaan jawaban. Sapaan, kegagalan penyedia, atau sekadar klik tombol tidak
memenuhi uji jawaban. Uji juga permintaan seperti **Tolong hubungkan ke CS**.
Hasil uji terkait dengan persona, model/key, dan pengetahuan saat diuji; perubahan
konfigurasi atau fakta memerlukan uji ulang. Catatan kesiapan berlaku 30 hari
untuk aktivasi berikutnya dan tidak mematikan percakapan yang sudah aktif.

Pertanyaan **Apa kebijakan refund?** dijawab dari sumber yang tersedia. Permintaan
**Saya ingin mengajukan refund pesanan saya** atau permintaan berbicara dengan
manusia diteruskan ke CS. Pertanyaan ambigu diberi klarifikasi; fakta yang tetap
tidak tersedia atau bertentangan diteruskan tanpa menebak. Saat CS mengambil
percakapan, balasan AI ditahan sampai kendali dikembalikan melalui aplikasi.

Simulasi tidak mengirim WhatsApp atau membuat antrean pelanggan nyata. Lakukan
uji nomor internal untuk memeriksa sambungan WhatsApp dan penerimaan notifikasi
CS pada instalasi Anda.

## Gambar yang dapat dikirim oleh AI

Untuk melampirkan brosur atau contoh tampilan pada bahan:

1. Pilih nomor CS, lalu buka **Asisten AI → Pengetahuan → Tambah bahan**.
2. Pilih **Teks & gambar**. Isi judul serta informasi faktual yang menjelaskan
   gambar, produk yang terkait, dan kapan gambar tersebut berguna bagi pelanggan.
3. Klik **Upload gambar** pada **Gambar bahan**, lalu periksa pratinjaunya.
4. Simpan, tinjau, lalu **Terbitkan**. Bahan draf atau arsip tidak digunakan AI.

Untuk gambar khusus produk, buka **Produk → Tambah Produk** atau **Edit Produk**,
lalu unggah pada **Info produk → Gambar produk** atau **Pratinjau digital**. Isikan fakta serta ketentuan produk
pada produk dan pengetahuan terkait. Gunakan satu gambar pratinjau untuk setiap
produk/bahan; contoh tampilan tambahan dapat dibuat sebagai bahan terpisah dengan
deskripsi yang jelas.

AI memilih lampiran berdasarkan konteks percakapan dan sumber yang dibaca pada
giliran tersebut. Menyebut produk atau menemukan kata pencarian tidak otomatis
mengirim gambar. Permintaan teks saja, gambar yang sudah terkirim, permintaan
mengirim ulang, dan kecocokan gambar dengan jawaban ikut diperiksa. Jelaskan isi
gambar dalam bahan; jangan mengandalkan AI untuk menyimpulkan spesifikasi dari
visual lampiran semata.

Caption dan gambar dikirim sebagai satu pesan WhatsApp serta ditampilkan dalam
satu balon keluar di Inbox. Gambar terikat pada revisi sumber dan salinan berkas
yang diperiksa. Pengiriman atau percobaan ulang ditahan jika sumber berubah,
diarsipkan, atau berkasnya tidak lagi tersedia. Riwayat gambar yang sudah terkirim
tetap memiliki salinan sendiri meskipun bahan kemudian diedit.

## Produk digital

Pilih jenis **Produk digital**, lalu periksa data checkout yang dibutuhkan.
Konfigurasi bawaan meminta jumlah, nama, email/akun penerima, dan catatan; tidak
meminta alamat pengiriman fisik. Field checkout yang disesuaikan sendiri tetap
diikuti. Mengganti jenis produk tidak boleh membuat field bisnis lama dianggap
benar secara otomatis: tinjau kembali konfigurasinya.

Tuliskan format produk, harga, lingkup lisensi, ketentuan pembaruan, serta cara dan
syarat penyerahan akses berdasarkan bisnis Anda. AI menjawab pertanyaan selingan
saat pemesanan tanpa membuang draf, lalu menyajikan ringkasan untuk konfirmasi.
**Ubah data** hanya mengubah bagian yang dipilih, bukan memulai ulang formulir.

Unggah gambar pratinjau yang memang boleh dibagikan kepada calon pelanggan.
Lampiran ini bukan tempat menyimpan file produk berbayar atau kredensial akses.
Pesanan yang dikonfirmasi berarti pesanan tercatat; hal itu tidak membuktikan
pembayaran. Klaim pelanggan sudah membayar juga bukan bukti terverifikasi.
Penyerahan file/akses setelah pembayaran memerlukan pemeriksaan tim atau
integrasi pembayaran dan pemenuhan pesanan yang sesuai; fitur pratinjau gambar
tidak menyediakan integrasi tersebut.

## Agentic otomatis dan pencatatan percakapan

Agentic menjadi jalur bawaan untuk seluruh nomor, termasuk instalasi lama.
Sakelar Agentic terpisah tidak diperlukan. Izin **Balasan otomatis** tetap
mengikuti pengaturan nomor; pembaruan ini tidak mengaktifkan pengiriman balasan
pada nomor yang sedang dinonaktifkan.

Nama pada persona dipakai sebagai nama CS. AI memperkenalkan diri seperlunya,
menjawab sesuai pengetahuan bisnis, dan jujur mengenai identitas AI jika ditanya
langsung. Instruksi persona tidak menjadi sumber harga atau kebijakan.

Field Form AI adalah panduan pencatatan internal. AI memahami data eksplisit
dari pelanggan dan riwayat pelanggan yang sama, mengajukan maksimal satu
pertanyaan yang relevan, serta menjawab pertanyaan selingan atau menghormati
penundaan sebelum melanjutkan. Contoh pertanyaan field tidak dikirim sebagai
naskah wajib. Data yang sudah diberikan tidak perlu diminta ulang.

Validasi tipe field, ruang lingkup nomor/pelanggan, dan penyimpanan draf tetap
dijalankan server. Data lengkap diringkas untuk konfirmasi; jawaban AI sendiri
tidak dapat mengesahkan permintaan, pembayaran, atau booking. Sesi yang dijeda
harus menampilkan ringkasan lagi sebelum konfirmasi final diterima. Simulasi
menggunakan alur yang sama tanpa menyimpan permintaan sungguhan.

<!-- NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3 -->
