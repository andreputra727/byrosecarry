# Spesifikasi Porting: BYROSECARRY ke Next.js + React

Dokumen ini mencatat perilaku aplikasi Laravel yang sekarang berjalan, supaya versi Next.js + React punya fitur yang sama persis.

- Sumber: kode di branch `master`, commit `2944b74` (11 November 2026).
- Cakupan tes saat dokumen ditulis: 187 metode tes, 199 kasus (ada tes yang diulang dengan beberapa data), 1.034 pemeriksaan, semua lulus.
- Bila dokumen ini berbeda dengan kode Laravel, kode Laravel yang benar. Perbaiki dokumennya.
- Scope tetap 6 modul di aturan proyek. Porting tidak menambah modul atau fitur, kecuali yang tercatat di § 9.
- Dokumen pendamping yang tetap berlaku: `docs/desain/STYLE.md` untuk detail visual.

Daftar isi:

0. [Yang perlu diketahui lebih dulu](#0-yang-perlu-diketahui-lebih-dulu)
1. [Halaman, URL, dan hak akses](#1-halaman-url-dan-hak-akses)
2. [Aturan bisnis dan rumus](#2-aturan-bisnis-dan-rumus)
3. [Validasi dan kasus ekstrem](#3-validasi-dan-kasus-ekstrem)
4. [Aturan keamanan](#4-aturan-keamanan)
5. [Struktur database](#5-struktur-database)
6. [Daftar tes per fitur](#6-daftar-tes-per-fitur)
7. [Fitur pendukung](#7-fitur-pendukung)
8. [Teks UI penting](#8-teks-ui-penting)
9. [Fitur baru dan perubahan di versi Next.js](#9-fitur-baru-dan-perubahan-di-versi-nextjs)
10. [Kandidat fitur setelah port](#10-kandidat-fitur-setelah-port)

---

## 0. Yang perlu diketahui lebih dulu

### 0.1 Beberapa hal tidak seperti yang biasa dibayangkan

| Topik | Kondisi sebenarnya di aplikasi | Akibat untuk porting |
|---|---|---|
| Reset password | **Tidak ada perintah terminal khusus.** Reset dilakukan admin di menu Pengguna (ikon gembok, membuka `/users/{id}/edit#reset-password`). Halaman lupa/reset password bawaan Breeze sudah dihapus. | Tiru alur lewat menu. Bila satu-satunya admin lupa password, di Laravel hanya bisa diperbaiki manual lewat `php artisan tinker` atau database. Perintah reset password adalah **fitur baru di versi Next.js** (§ 9.1), bukan perilaku Laravel. |
| Backup | **Bukan fitur aplikasi.** Tidak ada tombol, perintah, atau jadwal backup. Selama ini backup dilakukan manual: dump MySQL disimpan di luar folder proyek. | Catatan cara lama ada di § 7.7. Backup adalah **fitur baru di versi Next.js** (§ 9.2), bukan perilaku Laravel. |
| Modal dan profit bagi tim | Angka profit diblokir, tetapi tim tetap melihat total tagihan, total modal Yuan, kurs snapshot, dan ongkir per barang (detail pesanan dan Excel). Secara matematis profit bisa dihitung sendiri dari angka itu. | **Keputusan pemilik:** angka modal tetap terlihat oleh tim, karena tim memang menginput harga beli Yuan. Yang wajib: angka profit tidak pernah ditampilkan atau dikirim ke tim (§ 4.1). |
| Fitur Breeze sisa | Route `verify-email`, `email/verification-notification`, dan `confirm-password` masih ada, tetapi tidak dipakai alur mana pun. Model `User` tidak mengaktifkan verifikasi email, jadi middleware `verified` selalu lolos. | Tetap ada di daftar URL dan tes. Boleh ditiru persis atau dibuang bila pemilik setuju; tes terkait ada di § 6.1. |

### 0.2 Perilaku janggal yang tetap harus sama

Ini perilaku aktual Laravel. Semua nomor sudah diputuskan pemilik: **Perbaiki di Next.js** berarti versi Next.js mengikuti aturan di § 9, **Tiru** berarti versi Next.js sama persis dengan Laravel.

| No | Perilaku Laravel | Dampak | Keputusan |
|---|---|---|---|
| 1 | Kolom Yuan membaca `1.234` sebagai 1,234 (bukan seribu dua ratus dst.), karena hanya ada satu pemisah. | Harga bisa terbaca 1000 kali lebih kecil. Bacaan "= ¥ 1,23" di bawah kolom satu-satunya peringatan. | **Perbaiki di Next.js** (§ 9.3) |
| 2 | Kolom Ongkir membaca `25,5` sebagai 25 dan `1.50` sebagai 1, karena satu atau dua digit setelah pemisah terakhir dianggap sen lalu dibuang. | Ongkir yang salah ketik diam-diam mengecil, dan tagihan ikut kurang. | **Perbaiki di Next.js** (§ 9.4) |
| 3 | Harga Yuan boleh lebih dari 2 desimal saat dihitung, tetapi tersimpan dibulatkan 2 desimal oleh kolom database. Tagihan memakai nilai sebelum dibulatkan. | Harga yang tampil dan tersimpan (¥ 12,35) tidak persis sama dengan dasar hitung tagihan (¥ 12,345). Selisih kecil, tetapi angkanya tidak bisa ditelusuri. | **Perbaiki di Next.js** (§ 9.5) |
| 4 | Saat draf sudah berisi 50 barang tanpa baris kosong, "Hitung / Pesan" tidak menambah barang, tetapi keterangan "ditambahkan ke draf" tetap tampil. | Pengguna mengira barang masuk, padahal tidak. Jarang terjadi, tetapi menyesatkan. | **Perbaiki di Next.js** (§ 9.6) |
| 5 | Pencarian memakai `LIKE` tanpa meng-escape `%` dan `_` dari pengguna. Dua karakter itu berlaku sebagai wildcard. | Mencari `_` atau `%` menampilkan terlalu banyak hasil. Tidak membuka data di luar hak akses. | **Perbaiki di Next.js** (§ 9.7) |
| 6 | Tombol Bayar boleh mengubah pesanan yang sudah dikirim atau selesai menjadi Dibatalkan atau Refunded. Yang ditolak hanya kembali ke Belum Lunas atau DP. | Pesanan terkirim bisa hilang dari omset dan profit bila salah pilih. Refund setelah barang sampai adalah kasus nyata. | **Tiru** |
| 7 | Popup Status Kirim menimpa `orders.catatan`, yaitu kolom yang sama dengan catatan saat pesanan dibuat. Popup terisi nilai lama lebih dulu. | Catatan awal bisa tertimpa bila dihapus di popup, tetapi tidak hilang tanpa sengaja. | **Tiru** |
| 8 | Pelanggan lama yang nomor WA-nya diketik ulang di mode manual tidak diperbarui nama atau alamatnya. Pesanan langsung masuk ke pelanggan lama itu. | Nama atau alamat baru yang diketik diabaikan, invoice memakai data lama. Modal sudah memberi keterangan soal nomor terdaftar. | **Tiru** |
| 9 | Katalog dengan rekomendasi harga jual `0` ditampilkan "Belum diisi". | Sangat kecil. Harga jual 0 tidak punya arti bisnis. | **Tiru** |
| 10 | Rekap Keuangan Excel hanya memuat bulan yang punya data, sedangkan grafik Dashboard selalu 6 bulan berturut-turut termasuk bulan kosong. | Bulan tanpa pesanan tidak muncul sebagai baris 0. Total tidak terpengaruh. | **Tiru** |
| 11 | "Pesanan Aktif" di kartu Dashboard hanya menghitung Lunas + DP. Istilah "pesanan aktif" pada Omset dan Profit mencakup juga Belum Lunas. | Istilah sama dengan cakupan berbeda bisa membingungkan developer. Definisinya berasal dari aturan proyek modul 2. | **Tiru.** Di kode, bedakan nama variabelnya. |
| 12 | Kolom "Pesanan" dan "Pesanan Terakhir" di Pelanggan menghitung semua pesanan termasuk Dibatalkan dan Refunded, sedangkan "Total Belanja" hanya status aktif. | Jumlah pesanan bisa tampak besar dibanding total belanja. Keterangan di bawah tabel sudah menjelaskan total belanja. | **Tiru** |
| 13 | Tidak ada fitur ubah atau hapus pesanan, dan tidak ada fitur ubah atau hapus pelanggan. Pesanan hanya bisa berubah status bayar, status kirim, resi, dan catatan. | Salah input harus dibatalkan lalu dibuat ulang. Nomor WA pelanggan yang tersimpan salah tidak bisa dibetulkan dari aplikasi. | **Tiru.** Dicatat di § 10, **jangan dikerjakan saat porting**. |

### 0.3 Perilaku framework Laravel yang harus ditiru manual

| Perilaku Laravel | Yang harus dibuat di Next.js |
|---|---|
| `TrimStrings` | Semua input teks di-trim sebelum divalidasi, kecuali `password`, `current_password`, `password_confirmation`. |
| `ConvertEmptyStringsToNull` | String kosong menjadi `null`, jadi `nullable` lolos dan kolom menjadi NULL. |
| CSRF | Semua POST/PUT/PATCH/DELETE dari sesi login wajib terlindungi. Kegagalan dijawab 419 di aplikasi lama. Pesan klien untuk 401 dan 419 sama (§ 3.5). |
| Sesi | Driver database, masa 120 menit, cookie tanpa `domain`, `secure` mati, `SameSite=Lax`. Aplikasi jalan di HTTP. |
| Flash | `status` (toast) dan `highlight` (kedip baris) hanya hidup untuk satu request berikutnya. `splash` juga. |
| `back()` setelah simpan | Popup Bayar dan Status Kirim kembali ke halaman asal (Dashboard, Tabel Pesanan, atau Detail). Kurs manual juga. |
| Validasi gagal di form biasa | Kembali ke form dengan input lama dan pesan per kolom. Popup yang gagal terbuka lagi dengan isian terakhir. |
| Password hash | Bcrypt format `$2y$`. Akun lama harus tetap bisa login, jadi pustaka harus menerima prefix itu. |
| `Str::random(40)` | Huruf besar, huruf kecil, dan angka dari sumber acak kriptografis. |
| Zona waktu | `Asia/Jakarta` di server. Kolom `date` dan `timestamp` berisi waktu WIB tanpa offset. Jangan biarkan driver menggeser `tanggal` ke UTC; perlakukan `tanggal` sebagai teks `YYYY-MM-DD`. |
| Locale | `id`. Nama bulan bahasa Indonesia. Label singkat: Jan, Feb, Mar, Apr, Mei, Jun, Jul, Agu, Sep, Okt, Nov, Des. |

---

## 1. Halaman, URL, dan hak akses

Keterangan kolom: ✓ boleh, 403 ditolak, Login berarti tamu dialihkan ke `/login` (JSON: 401), Publik berarti tanpa login.

### 1.1 Semua URL

| Method | URL | Fungsi | Tamu | Tim | Admin |
|---|---|---|---|---|---|
| GET | `/` | Alihkan ke `/dashboard` | Publik | ✓ | ✓ |
| GET | `/up` | Pemeriksaan kesehatan server | Publik | ✓ | ✓ |
| GET | `/login` | Halaman masuk (yang sudah login dialihkan ke `/dashboard`) | Publik | alih | alih |
| POST | `/login` | Proses masuk | Publik | alih | alih |
| POST | `/logout` | Keluar, sesi dihapus, alihkan ke `/` | Login | ✓ | ✓ |
| GET | `/dashboard` | Dashboard | Login | ✓ tanpa profit | ✓ |
| GET | `/profile` | Halaman Profil | Login | ✓ | ✓ |
| PATCH | `/profile` | Simpan nama dan email sendiri | Login | ✓ | ✓ |
| PUT | `/password` | Ganti password sendiri | Login | ✓ | ✓ |
| GET | `/orders` | Tabel Pesanan | Login | ✓ | ✓ |
| POST | `/orders` | Buat pesanan (JSON) | Login | ✓ | ✓ |
| GET | `/orders/{order}` | Detail pesanan | Login | ✓ tanpa profit | ✓ |
| PATCH | `/orders/{order}/payment` | Popup Bayar | Login | ✓ | ✓ |
| PATCH | `/orders/{order}/shipping` | Popup Status Kirim | Login | ✓ | ✓ |
| GET | `/customers` | Basis Data Pelanggan | Login | ✓ | ✓ |
| GET | `/customers/search` | Pencarian CRM (JSON) | Login | ✓ | ✓ |
| GET | `/catalog` | Katalog Barang | Login | ✓ | ✓ |
| GET | `/catalog/create` | Form tambah barang | Login | ✓ | ✓ |
| POST | `/catalog` | Simpan barang | Login | ✓ | ✓ |
| GET | `/catalog/{catalog}/edit` | Form ubah barang | Login | ✓ | ✓ |
| PUT, PATCH | `/catalog/{catalog}` | Simpan ubahan | Login | ✓ | ✓ |
| DELETE | `/catalog/{catalog}` | Hapus barang dan fotonya | Login | ✓ | ✓ |
| GET | `/factory-visits` | Direktori Kunjungan Pabrik | Login | ✓ | ✓ |
| GET | `/factory-visits/create` | Form catat kunjungan | Login | ✓ | ✓ |
| POST | `/factory-visits` | Simpan kunjungan | Login | ✓ | ✓ |
| GET | `/factory-visits/{factory_visit}/edit` | Form ubah kunjungan | Login | ✓ | ✓ |
| PUT, PATCH | `/factory-visits/{factory_visit}` | Simpan ubahan | Login | ✓ | ✓ |
| DELETE | `/factory-visits/{factory_visit}` | Hapus kunjungan dan fotonya | Login | ✓ | ✓ |
| GET | `/export/pesanan` | Excel pesanan | Login | ✓ tanpa profit | ✓ |
| GET | `/export/pelanggan` | Excel pelanggan | Login | ✓ | ✓ |
| GET | `/export/kunjungan-pabrik` | Excel kunjungan pabrik | Login | ✓ | ✓ |
| GET | `/export/rekap-keuangan` | Excel rekap keuangan dan profit | Login | 403 | ✓ |
| POST | `/kurs` | Simpan kurs manual | Login | 403 | ✓ |
| GET | `/users` | Kelola Pengguna | Login | 403 | ✓ |
| GET | `/users/create` | Form tambah pengguna | Login | 403 | ✓ |
| POST | `/users` | Simpan pengguna baru | Login | 403 | ✓ |
| GET | `/users/{user}/edit` | Form ubah dan reset password | Login | 403 | ✓ |
| PUT, PATCH | `/users/{user}` | Simpan ubahan pengguna | Login | 403 | ✓ |
| GET | `/invoice/{token}` | Invoice pelanggan, token `[A-Za-z0-9]{40}` | Publik | ✓ | ✓ |
| GET | `/invoice/{id}?signature=` | Link lama, angka saja, alihkan ke link token | Publik | ✓ | ✓ |
| GET | `/verify-email` | Sisa Breeze (§ 0.1) | Login | ✓ | ✓ |
| GET | `/verify-email/{id}/{hash}` | Sisa Breeze, bertanda tangan, batas 6 per menit | Login | ✓ | ✓ |
| POST | `/email/verification-notification` | Sisa Breeze, batas 6 per menit | Login | ✓ | ✓ |
| GET, POST | `/confirm-password` | Sisa Breeze | Login | ✓ | ✓ |

URL yang sengaja **tidak ada** dan harus 404: `/register`, `/forgot-password`, `/reset-password`, `/reset-password/{token}`, dan `/users/{id}` (GET). Tidak ada DELETE untuk `/users/{id}`, `/profile`, `/orders/{id}`, atau `/customers/{id}`.

Parameter yang tidak ditemukan dijawab 404. Di Laravel foto disajikan publik di `/storage/{folder}/{nama-acak}` (§ 7.4). **Versi Next.js:** foto hanya bisa dibuka setelah login (§ 9.9).

### 1.2 Isi tiap halaman

Judul header dan judul tab mengikuti § 8.1.

**Kerangka semua halaman login**
- Sidebar (urutan grup): Operasional (Dashboard, Pesanan + badge jumlah berjalan, Pelanggan, Katalog Barang, Kunjungan Pabrik); Keuangan (Rekap Keuangan .xlsx, admin saja); Administrasi (Pengguna, admin saja); Akun (Profil, Keluar); kartu pengingat di bawah.
- Topbar: tombol menu (layar kecil), logo tulisan (layar kecil), cari pesanan, Buat Pesanan, lonceng DP, kurs, menu akun.
- Komponen global: modal Buat Pesanan, tab draf, toast, progress bar navigasi, tautan "Lewati ke konten".

**Dashboard (`/dashboard`)**
- Admin 5 kartu: Total Pendapatan, Total Profit Jastip, Perputaran Yuan, Pesanan Aktif, Total Pelanggan. Tim 4 kartu, tanpa Total Profit Jastip.
- Admin: grafik Omset vs Profit 6 bulan (2/3 lebar) + donut (1/3), lalu Pesanan Terbaru selebar penuh, dan tombol header Ekspor Rekap Keuangan.
- Tim: donut (1/3) + Pesanan Terbaru (2/3). Data grafik tidak dihitung sama sekali untuk tim.
- Legenda donut berupa tautan ke `/orders?status_bayar={status}` dan menampilkan jumlah serta persen.
- Pesanan Terbaru: 5 baris berdasarkan `id` terbaru, tombol WhatsApp dan Bayar.

**Tabel Pesanan (`/orders`)**
- Query: `q` (maks. 100), `status_bayar`, `status_kirim`. 15 baris per halaman, urut `tanggal` lalu `id` terbaru.
- Tab: Tabel Pesanan, Basis Data Pelanggan.
- 4 kartu: Pesanan bulan ini, Tagihan bulan ini, DP menunggu pelunasan, Belum lunas.
- Pil status bayar berisi jumlah, mengikuti `q` dan `status_kirim`, membawa filter lain.
- Dropdown status kirim mengirim form otomatis saat berubah. Tombol Cari dan Reset.
- Kolom: Kode pesanan, Tanggal, Pelanggan (nama, WA, barang), Yuan, Tagihan IDR (+ Sisa bila DP), Pembayaran (badge DP menampilkan nominal), Pengiriman (+ Resi), Aksi (WhatsApp, Bayar, menu lain berisi Status Kirim dan Lihat detail).
- Kolom digabung bertahap, tanpa scroll samping: ≥1440px semua terpisah; 1280 sampai 1439 tanggal di bawah kode dan Yuan di bawah tagihan; 768 sampai 1279 tagihan di bawah kode dan status jadi satu kolom; di bawah 768 semua di kolom pertama.
- Setelah pesanan baru dibuat di halaman ini, muncul pemberitahuan dengan tautan "Muat ulang tabel".

**Detail Pesanan (`/orders/{order}`)**
- Bar aksi: status bayar, status kirim, tanggal, tombol WhatsApp, Bayar, Status Kirim.
- Kartu invoice (sama dengan yang dilihat pelanggan), link invoice + tombol salin (centang 2 detik).
- Kartu Pengiriman, Pelanggan, Rincian Internal (tanggal, pembuat, kurs saat dipesan, total modal, tabel barang dengan Harga ¥ dan Fee).
- Kartu Rincian Profit hanya untuk admin. Untuk tim datanya tidak dihitung dan bloknya tidak dirender.
- Tombol header "Lihat sebagai Pelanggan" membuka invoice di tab baru.

**Basis Data Pelanggan (`/customers`)**
- Query `q` (maks. 100). 15 baris per halaman, urut nama.
- 3 kartu: Total pelanggan, Pelanggan baru bulan ini, Repeat order (≥ 2 pesanan).
- Kolom: Pelanggan, Alamat, Pesanan, Total Belanja, Pesanan Terakhir, Aksi (chat WhatsApp `https://wa.me/{nomor}` tanpa teks; bila nomor rusak tampil badge).

**Katalog Barang (`/catalog`)**
- Query `q` (judul, supplier, wechat) dan `kategori`. 12 kartu per halaman, terbaru dulu. Pil kategori berisi jumlah, urut nama.
- Kartu: foto (lebar 400, tinggi 300, lazy), kategori, judul, supplier, WeChat, Modal ¥, perkiraan Rp memakai kurs sekarang tanpa refresh, Rekomendasi jual, Hitung / Pesan, Tautan China (tab baru, `noopener noreferrer`), ubah, hapus (konfirmasi).
- Hitung / Pesan membuka modal dengan `nama_barang` dari judul dan `harga_yuan` dari harga modal.

**Direktori Kunjungan Pabrik (`/factory-visits`)**
- Query `q` (nama, wechat, kategori, alamat, catatan) dan `status_negosiasi`. 12 kartu per halaman, `tanggal_visit` lalu `id` terbaru. Pil status berisi jumlah, mengikuti `q`.
- Kartu: foto, status negosiasi, nama pabrik, kategori industri, WeChat, tanggal visit, PIC, alamat, MOQ, catatan survei (terpotong, tombol Selengkapnya/Sembunyikan), ubah, hapus (konfirmasi).
- Form baru otomatis terisi: tanggal hari ini, PIC pengguna yang login, status SURVEI.

**Kelola Pengguna (`/users`, admin)**
- Tanpa paginasi. Urut aktif dulu, lalu role, lalu nama. Kolom: Pengguna (+ "(Anda)"), Role, Status, Pesanan dibuat, Aksi (Reset password, Ubah akun).
- Form: Nama, Email, centang aktif (saat ubah), Role, Password + Ulangi password. Bila mengubah akun sendiri, centang aktif dan role terkunci.
- URL `#reset-password` memfokuskan kolom password baru.

**Profil (`/profile`)**
- Kartu Informasi Profil dan Ganti Password. Tidak ada hapus akun. Keterangan "Tersimpan." hilang setelah 2 detik.

**Login (`/login`)**
- Layout dua kolom. Form email, password, tombol mata, peringatan Caps Lock, Ingat saya. Setelah login: URL tujuan terakhir, atau `/dashboard` dengan splash.

**Invoice (`/invoice/{token}`)**
- Tanpa kerangka aplikasi. `noindex, nofollow`, `referrer: no-referrer`. Isi: kode, tanggal, nama dan alamat, status bayar, tabel barang (Harga satuan, Qty, Ongkir, Subtotal), total, dan bila DP: Sudah DP dan Sisa Pelunasan. Tidak memuat modal atau profit.

---

## 2. Aturan bisnis dan rumus

### 2.1 Harga pesanan

```
harga_satuan_idr = bulatkan_rupiah(harga_yuan × kurs × (1 + fee_persen / 100))
subtotal_idr     = harga_satuan_idr × qty + ongkir_idr
total_tagihan    = Σ subtotal_idr
total_modal_yuan = bulatkan_2_desimal(Σ (harga_yuan × qty))
total_ongkir     = Σ ongkir_idr
profit           = bulatkan_2_desimal(total_tagihan − (total_modal_yuan × kurs_snapshot) − total_ongkir)
```

- Urutan perkalian harus sama: `harga_yuan * kurs * (1 + fee / 100)`.
- Server selalu menghitung ulang. Angka total dari browser diabaikan.
- Contoh acuan: `Tas` ¥100 × 2, fee 10%, ongkir Rp 15.000, dan `Sepatu` ¥50,5 × 1, fee 0, kurs 2000. Hasil: harga satuan Tas Rp 220.000, subtotal Rp 455.000, subtotal Sepatu Rp 101.000, total tagihan Rp 556.000, total modal ¥ 250,50, total ongkir Rp 15.000, profit Rp 40.000.
- Contoh pembulatan: ¥12,34 × 3, fee 7,5%, kurs 2710,0271. Harga satuan Rp 35.950, total Rp 107.850.

**Pembulatan wajib meniru PHP 8.3.** `Math.round` biasa berbeda 1 rupiah pada 1 dari 300.000 kombinasi acak yang diuji (contoh ¥494.698,79, kurs 4648,2524, fee 52,37%: PHP 3.503.725.048, `Math.round` 3.503.725.047). Fungsi berikut dipakai sebagai gantinya:

```js
// nilai positif (harga satuan): cocok dengan PHP di 300.000 dari 300.000 kombinasi acak
const bulatkanRupiah = (v) => Math.round(Number(v.toPrecision(15)));

// nilai yang bisa negatif (profit): PHP membulatkan menjauhi nol
const bulatkan2 = (v) => Math.sign(v) * Math.round(Number((Math.abs(v) * 100).toPrecision(15))) / 100;
```

`bulatkan2` diuji pada 300.000 nilai acak dan berbeda Rp 0,01 pada 3 di antaranya, semuanya nilai negatif di atas Rp 1 miliar. Selisih itu tidak terlihat karena profit tampil tanpa desimal, tetapi nilai mentah di sel Excel bisa berbeda Rp 0,01.

`total_modal_yuan` memakai `Math.round(t * 100) / 100` seperti kode browser sekarang, cocok dengan PHP di 300.000 dari 300.000 kombinasi acak.

Pakai fungsi yang sama di browser dan server, dan jangan memakai tipe desimal berpresisi berbeda untuk perhitungan ini.

**Versi Next.js:** dihitung dengan Decimal di browser dan server (§ 9.13), menggantikan dua fungsi di atas.

### 2.2 Kurs snapshot

- Kurs yang dipakai disimpan di `orders.kurs_snapshot` (4 desimal) saat pesanan dibuat. Perubahan kurs tidak mengubah angka pesanan lama.
- Profit dan modal Rupiah selalu memakai `kurs_snapshot` milik pesanan itu.
- Pesanan ditolak bila kurs yang dikirim browser berbeda lebih dari 0,00005 dari kurs yang berlaku (§ 3.1).

### 2.3 Angka Dashboard dan rekap

Pesanan aktif = status bayar `BELUM_LUNAS`, `DP`, `LUNAS`. `DIBATALKAN` dan `REFUNDED` tidak dihitung.

| Angka | Definisi | Siapa |
|---|---|---|
| Total Pendapatan | Uang masuk. `LUNAS` = `total_tagihan` penuh, `DP` = `nominal_dp` saja, `BELUM_LUNAS` = 0, batal/refund tidak dihitung | Admin, Tim |
| Total Profit Jastip | Σ profit semua pesanan aktif, termasuk yang belum lunas, dibulatkan 2 desimal | Admin |
| Perputaran Yuan | Σ `total_modal_yuan` pesanan aktif, dibulatkan 2 desimal | Admin, Tim |
| Pesanan Aktif (kartu) | Jumlah `LUNAS` + `DP`, badge "{n} Lunas, {n} DP" | Admin, Tim |
| Total Pelanggan | Jumlah baris `customers` | Admin, Tim |
| Omset per bulan | Σ `total_tagihan` penuh pesanan aktif, per bulan `tanggal` pesanan | Admin |
| Profit per bulan | Σ profit pesanan aktif, per bulan `tanggal` pesanan | Admin |
| Donut | Jumlah semua pesanan per kelima status | Admin, Tim |

Perhitungan grafik dan kartu dilakukan di kode aplikasi, bukan fungsi tanggal SQL.

**Kartu Tabel Pesanan** (aman untuk tim)
- Pesanan bulan ini = jumlah pesanan aktif dengan `tanggal` di bulan ini.
- Tagihan bulan ini = Σ `total_tagihan` pesanan aktif bulan ini.
- Tren = `round((sekarang − lalu) / lalu × 100, 1)` terhadap bulan lalu. Bila bulan lalu 0, tren tidak ditampilkan dan diganti keterangan.
- Bulan lalu memakai pengurangan tanpa melimpah (31 Maret ke Februari).
- DP menunggu pelunasan = jumlah status `DP`, badge berisi Σ sisa tagihan.
- Belum lunas = jumlah status `BELUM_LUNAS`, badge berisi Σ `total_tagihan`.

**Kartu Pelanggan**: total, baru bulan ini berdasarkan `created_at` (tren sama seperti di atas), repeat = punya ≥ 2 pesanan apa pun statusnya.

**Sidebar**: badge Pesanan = pesanan aktif dengan status kirim bukan `SELESAI`. Jumlah DP = semua pesanan status `DP`, dipakai lonceng dan kartu pengingat.

**Kartu pengingat sidebar**, urutan prioritas: Mode Fallback, lalu ada DP, lalu semua DP lunas.

### 2.4 Sisa tagihan

| Status bayar | Sisa |
|---|---|
| `LUNAS`, `DIBATALKAN`, `REFUNDED` | 0 |
| `DP` | `max(0, total_tagihan − nominal_dp)` |
| `BELUM_LUNAS` | `total_tagihan` |

### 2.5 Format angka dan tanggal

| Jenis | Format | Contoh |
|---|---|---|
| Rupiah | `Rp ` + bulat, pemisah ribuan titik | `Rp 1.234.567` |
| Yuan | `¥ ` + 2 desimal, ribuan titik, desimal koma | `¥ 1.234,00` |
| Kurs | `Rp ` + 2 desimal | `Rp 2.250,00` |
| Kurs dengan label | `¥1 = ` + format kurs | `¥1 = Rp 2.250,00` |
| Bilangan bulat | ribuan titik | `1.234` |
| Tren | 1 desimal koma, panah | `↑ 8,1%`, `↓ 4,3%`, `0,0%` |
| Sumbu grafik | jt dan rb | `1,5 jt`, `25 rb` |
| Tanggal tabel | `dd/mm/yyyy` | `07/11/2026` |
| Tanggal pendek | tanggal + bulan singkat + tahun | `07 Nov 2026` |
| Tanggal panjang | tanggal + nama bulan + tahun | `07 November 2026` |
| Waktu kurs | `dd/mm HH:mm` | `07/11 14:00` |
| Excel tanggal | `yyyy-mm-dd` | `2026-11-07` |

Angka uang tidak boleh patah baris. Angka tabular aktif di seluruh halaman.

### 2.6 Kode pesanan

1. Simpan pesanan dengan kode sementara `TMP-` + 16 karakter acak.
2. Setelah `id` didapat, ubah menjadi `JST-CN-` + `id` yang diisi nol sampai 4 digit (`JST-CN-0001`). Di atas 9999 tetap memanjang (`JST-CN-12345`).
3. Semua dalam satu transaksi. Kode berasal dari `id`, jadi unik walau dua orang menyimpan bersamaan.

### 2.7 Status

Status bayar, disimpan sebagai kode:

| Kode | Label | Badge |
|---|---|---|
| `BELUM_LUNAS` | Belum Lunas | jasmine |
| `DP` | DP (badge menampilkan `DP Rp 100.000`) | caramel |
| `LUNAS` | Lunas | success |
| `DIBATALKAN` | Dibatalkan | neutral |
| `REFUNDED` | Refunded | dark |

Status kirim:

| Kode | Label | Badge |
|---|---|---|
| `PENDING_SOURCING` | Menunggu Pembelian | neutral |
| `BARANG_DIAMANKAN` | Barang Diamankan | berry |
| `MASUK_KOPER` | Masuk Koper | berry |
| `TIBA_DI_INDONESIA` | Tiba di Indonesia | berry |
| `KIRIM_KE_KURIR_LOKAL` | Kirim ke Kurir Lokal | berry |
| `SELESAI` | Selesai | success |

Status negosiasi: `SURVEI` Survei, `NEGOSIASI` Negosiasi, `DEAL` Deal, `TIDAK_LANJUT` Tidak Lanjut.

Pesanan baru selalu `BELUM_LUNAS` dan `PENDING_SOURCING`.

Aturan perpindahan:
- `KIRIM_KE_KURIR_LOKAL` dan `SELESAI` hanya boleh dipilih bila status bayar `LUNAS`. Status lain ditolak, pesanan tertahan.
- Bila status kirim sudah salah satu dari dua status itu, status bayar tidak boleh kembali ke `BELUM_LUNAS` atau `DP`.
- `nominal_dp` hanya tersimpan saat status `DP`. Status lain mengosongkannya menjadi NULL.

### 2.8 Pelanggan dan normalisasi WhatsApp

Aturan normalisasi harus sama di browser dan server:

1. Buang spasi, `-`, `.`, `(`, `)`.
2. Buang `+` di depan.
3. Awalan `0` diganti `62`. Awalan `8` diberi `62` di depan.
4. Hasil harus cocok `^628\d{8,11}$`. Kalau tidak, nomor salah.

| Input | Hasil |
|---|---|
| `081234567890` | `6281234567890` |
| `0812-3456 7890` | `6281234567890` |
| `+62 812 3456 7890` | `6281234567890` |
| `6281234567890` | `6281234567890` |
| `81234567890` | `6281234567890` |
| `0812345678` | `62812345678` |
| kosong, `08123abc890`, `0215551234`, `08123`, `08123456789012345`, `+6591234567` | ditolak |

- Pelanggan disimpan dengan nomor ternormalisasi dan unik.
- Mode CRM memakai `customer_id`. Bila `customer_id` terisi, nama dan nomor yang dikirim diabaikan.
- Mode manual mencari pelanggan dengan nomor sama. Kalau ada, dipakai apa adanya. Kalau belum, dibuat baru (nama di-trim, alamat ikut).

Pencarian pelanggan (`nama` dan `whatsapp`). Perbaiki di Next.js: semua kata kunci pencarian di-escape (§ 9.7):
- Teks selalu dicari di `nama`.
- Bila teks hanya berisi digit, spasi, `+`, `-`, `(`, `)`, `.`, maka digitnya diambil, awalan `62` atau `0` dibuang, dan bila sisa ≥ 3 digit dicari juga di `whatsapp`. Jadi `0812` menemukan `62812…`.
- Tabel Pesanan mencari di `kode`, data pelanggan, dan `nama_barang`.
- `/customers/search` mengembalikan maksimal 10 baris (`id`, `nama`, `whatsapp`, `alamat`) urut nama. Kata kunci kosong mengembalikan 10 pertama.

### 2.9 Pesan WhatsApp

URL: `https://wa.me/{nomor}?text={teks}`, teks memakai percent-encoding penuh seperti `rawurlencode`, baris dipisah `\n`. Bila nomor pelanggan tidak valid, tidak ada URL dan tombol nonaktif.

```
Halo {nama}, berikut tagihan pesanan BYROSECARRY:

Kode: {kode}
Barang:
1. {nama_barang} x{qty} = Rp {subtotal}
2. ...

Total tagihan: Rp {total}
[bila DP dan nominal terisi]
Sudah DP: Rp {nominal_dp}
Sisa pelunasan: Rp {sisa}
[bila LUNAS]
Status: LUNAS. Terima kasih!

Invoice: {link invoice}
```

### 2.10 Link invoice

- `orders.invoice_token`: 40 karakter acak, unik, dibuat saat pesanan dibuat. Pesanan lama tanpa token dibuatkan saat link pertama kali diminta.
- Token tidak boleh ikut di JSON atau objek yang dikirim ke klien kecuali sebagai URL invoice.
- URL invoice mengikuti alamat yang sedang dibuka (`.test`, atau alamat Tailscale), bukan alamat tetap. (Next.js setelah pindah: alamat tim tetap `http://jastip:8000` dari `jalankan.bat`, § 11.13.)
- Token salah, angka urut biasa, atau link lama yang tidak sah semuanya dijawab 404 yang sama, supaya tidak bisa dipakai menebak pesanan.
- Link lama `/invoice/{id}?signature=…` dialihkan 301 ke link token hanya bila tanda tangannya sah. Tanda tangan dicek lebih dulu, baru keberadaan pesanan.
- Tanda tangan lama adalah HMAC-SHA256 URL lengkap tanpa parameter `signature`, memakai `APP_KEY` Laravel. Nilai kunci harus dibawa lewat environment agar link WA lama tetap jalan. Jangan pernah menuliskannya di repo.
- Rute invoice dibatasi 60 permintaan per menit per IP.

---

## 3. Validasi dan kasus ekstrem

### 3.1 Buat Pesanan (`POST /orders`, JSON)

Urutan pemeriksaan server: validasi kolom (422), kurs belum ada (409), kurs berubah (409), hitung, batas Rupiah (422), simpan dalam transaksi. Bila ditolak, tidak ada pelanggan atau pesanan yang tersimpan.

| Kolom | Aturan |
|---|---|
| `kurs` | wajib, angka, > 0 |
| `tanggal` | wajib, tanggal |
| `catatan` | opsional, teks, maks. 2000 |
| `customer_id` | opsional, bilangan bulat, harus ada di `customers` |
| `nama` | wajib bila tanpa `customer_id`, teks, maks. 255 |
| `whatsapp` | wajib bila tanpa `customer_id`, teks, maks. 30, harus lolos normalisasi |
| `alamat` | opsional, teks, maks. 1000 |
| `items` | wajib, array, 1 sampai 50 |
| `items.*.nama_barang` | wajib, teks, maks. 255 |
| `items.*.harga_yuan` | wajib, angka, > 0, maks. 1.000.000. Perbaiki di Next.js: maks. 2 desimal (§ 9.5) |
| `items.*.qty` | wajib, bilangan bulat, 1 sampai 10.000 |
| `items.*.fee_persen` | wajib, angka, 0 sampai 100 |
| `items.*.ongkir_idr` | opsional (kosong = 0), angka, 0 sampai 100.000.000 |

Batas Rupiah = **9.999.999.999.999** (batas kolom `decimal(15,2)`):
- `harga_satuan_idr` atau `subtotal_idr` barang ke-N melebihi batas: 422, kunci `items.{i}.harga_yuan` dan `items`.
- `total_tagihan` melebihi batas: 422, kunci `items`. Tiap barang bisa masih aman tetapi jumlahnya melebihi, dan ini tetap ditolak.

Respons:
- 201: `{ message, kode, pelanggan, pelanggan_baru, total_tagihan, total_modal_yuan }`. Tidak ada `profit`.
- 409 kurs belum ada: `{ message }`.
- 409 kurs berubah: `{ message, kurs_terbaru }`. Browser mengganti kurs, menghitung ulang, dan pengguna harus menekan Simpan lagi.
- 422: `{ message, errors }` dengan kunci seperti `items.0.nama_barang`.

Teks Unicode dan emoji harus tersimpan utuh (`Siti 李明 😊`, kolom `utf8mb4`). `nama_barang` di-trim.

### 3.2 Pembacaan angka di modal

Harga Yuan dan Ongkir memakai input teks agar format Indonesia terbaca. Qty dan Fee memakai `type="number"`.

Bagian ini mencatat perilaku Laravel. **Perbaiki di Next.js:** pembacaan Harga Yuan diganti aturan § 9.3, dan pembacaan Ongkir diganti aturan § 9.4.

**Harga Yuan dan Fee: `parseDesimal`**
1. Buang spasi, `¥`, `%`, `R`, `p` (huruf besar atau kecil).
2. Kosong menjadi `NaN`.
3. Bila ada titik dan koma, pemisah yang terakhir adalah desimal, yang lain ribuan.
4. Bila hanya koma, koma pertama menjadi titik.
5. Harus cocok `^-?\d*\.?\d+$`, selain itu `NaN`.

| Input | Hasil | | Input | Hasil |
|---|---|---|---|---|
| `12,5` | 12,5 | | `1,234.50` | 1234,5 |
| `12.5` | 12,5 | | `1.234.567,50` | 1234567,5 |
| `1.234,50` | 1234,5 | | `1.234.567` | tidak valid |
| `¥ 12` | 12 | | `1.234` | 1,234 (§ 0.2) |
| `15%` | 15 | | `1,2,3` | tidak valid |

**Ongkir: `parseRupiah`**
1. Kosong menjadi 0.
2. Ada `-` menjadi `NaN`.
3. Buang pemisah + 1 sampai 2 digit di akhir (sen).
4. Ambil digit saja. Tidak ada digit menjadi `NaN`.

| Input | Hasil | | Input | Hasil |
|---|---|---|---|---|
| `25.000` | 25000 | | `25,5` | 25 |
| `Rp 25.000,00` | 25000 | | `1.50` | 1 |
| kosong | 0 | | `-1` | tidak valid |

**Qty**: hanya digit (`^\d+$`).

**Saringan saat mengetik atau menempel**
- Harga Yuan dan Ongkir: hanya angka, titik, koma. `Rp 25.000` yang ditempel menjadi `25.000`. Kursor tetap di posisi yang wajar.
- WhatsApp: hanya angka, `+`, `-`, spasi, kurung, titik.
- Qty dan Fee: tombol `e`, `E`, `+`, `-` ditolak.
- Bila ada karakter yang dibuang, keterangan muncul 2,5 detik di bawah kolom.
- Bacaan angka ("= ¥ 12,50", "= Rp 25.000") muncul bila input memakai pemisah.

Batas panjang input: nama pemesan dan nama barang 255, WhatsApp 30, alamat 1000, catatan 2000, Harga Yuan 15, Ongkir 20.

### 3.3 Validasi di browser dan kunci tombol Simpan

Tombol Simpan terkunci bila ada salah satu: kurs kosong, tanggal kosong, data pemesan salah, tidak ada barang, lebih dari 50 barang, ada barang tidak valid, total melebihi batas, atau sedang menyimpan. Pesan kolom baru tampil setelah `touched` (tombol "Lihat yang belum lengkap" atau mencoba menyimpan). Pengecualian: error WhatsApp tampil setelah 9 karakter diketik.

Mode CRM wajib memilih pelanggan dari daftar.

Isian yang berubah setelah server menolak menyembunyikan pesan server yang lama.

### 3.4 Perilaku modal Buat Pesanan

- Tutup lewat minimize, ✕, Esc, atau klik di luar **tidak menghapus isian**. Isian menjadi tab draf di kiri bawah. *(Perilaku Laravel. Di Next.js diubah setelah port: ✕ membuang isian dengan konfirmasi, tombol melayang di kanan bawah; lihat § 11.11.)*
- Draf disimpan di `localStorage`, kunci `jc-draf-pesanan:{id akun}`, format `{ v: 1, mode, customer, tanggal, catatan, items }`. Akun berbeda di browser yang sama tidak saling melihat draf.
- Draf tetap ada setelah pindah halaman, refresh, atau browser ditutup. Draf terhapus bila dibuang (dengan konfirmasi), bila semua isian kosong, atau pesanan berhasil.
- Saat dipulihkan, isi draf disaring lagi dengan aturan § 3.2 dan dipotong sesuai batas, jadi data rusak di `localStorage` tidak masuk.
- Bila `localStorage` diblokir, modal tetap berjalan tanpa error.
- Hitung / Pesan **menambahkan** barang ke draf: mengisi baris kosong bila ada, atau menambah baris baru bila masih di bawah 50. Perbaiki di Next.js: saat draf penuh, keterangannya mengikuti § 9.6.
- Tombol Tambah Item nonaktif di 50 barang. Barang terakhir tidak bisa dihapus.
- Saat modal terbuka, fokus ke kolom pertama dan latar belakang menjadi `inert`. Saat tertutup, fokus kembali ke tombol pembuka.
- Setelah berhasil: panel konfirmasi muncul di modal, fokus ke "Buat Pesanan Lain". Toast baru muncul saat modal ditutup. Isian dikosongkan setelah animasi tutup.
- Pencarian CRM: jeda 300 ms, batas waktu 10 detik, jawaban lama tidak boleh menimpa jawaban baru (nomor urut permintaan).

### 3.5 Jaringan dan batas waktu

| Keadaan | Perilaku |
|---|---|
| Simpan pesanan | Batas waktu 20 detik. Anti dobel lewat status `saving`. Isian tidak pernah hilang karena error. |
| Tidak ada jawaban 20 detik | Pesan timeout. Peringatkan pesanan mungkin sudah tersimpan. |
| Offline | Pesan tidak ada koneksi. |
| Server tidak terjangkau | Pesan "Tidak bisa menghubungi server". |
| 401 atau 419 | Pesan sesi berakhir. |
| 403 | Pesan tidak punya akses. |
| 422 | Tampil per kolom. Pesan umum = `errors.items[0]` atau jumlah isian yang ditolak. |
| 409 | Tampilkan pesan server. |
| 429 | Pesan terlalu banyak permintaan. |
| 5xx | Pesan berisi kode status. |
| Pesan error umum | `role="alert"` dan menerima fokus. |

Teks persisnya di § 8.5.

### 3.6 Form lain

**Popup Bayar (`PATCH /orders/{id}/payment`)**
- `status_bayar`: wajib, salah satu kode.
- `nominal_dp`: wajib bila DP, angka, > 0, < `total_tagihan`.
- Aturan perpindahan di § 2.7.
- Berhasil: kembali ke halaman asal dengan toast dan baris berkedip.

**Popup Status Kirim (`PATCH /orders/{id}/shipping`)**
- `status_kirim`: wajib, salah satu kode. `resi_lokal`: opsional, maks. 100. `catatan`: opsional, maks. 2000.

**Kurs manual (`POST /kurs`)**: `rate` wajib, angka, 500 sampai 10.000.

**Katalog**

| Kolom | Aturan |
|---|---|
| `foto` | opsional, gambar, jpg/jpeg/png/webp, maks. 2048 KB |
| `hapus_foto` | opsional, boolean |
| `kategori` | wajib, maks. 100 |
| `judul` | wajib, maks. 255 |
| `supplier` | opsional, maks. 255 |
| `wechat` | opsional, maks. 100 |
| `harga_modal_yuan` | wajib, angka, > 0, maks. 1.000.000 |
| `harga_jual_idr` | opsional, angka, 0 sampai 10.000.000.000 |
| `link_china` | opsional, URL http atau https, maks. 2000 |

**Kunjungan Pabrik**

| Kolom | Aturan |
|---|---|
| `foto`, `hapus_foto` | sama seperti Katalog |
| `kategori_industri` | wajib, maks. 100 |
| `status_negosiasi` | wajib, salah satu kode |
| `nama_pabrik` | wajib, maks. 255 |
| `wechat` | opsional, maks. 100 |
| `tanggal_visit` | wajib, tanggal, tidak boleh setelah hari ini |
| `pic_user_id` | opsional, harus ada di `users` |
| `alamat` | opsional, maks. 1000 |
| `moq` | opsional, teks, maks. 100 |
| `catatan` | opsional, maks. 5000 |

**Pengguna**
- Tambah: `name` wajib maks. 255; `email` wajib, huruf kecil, format email, maks. 255, unik; `role` admin atau tim; `password` wajib, minimal 8, cocok dengan konfirmasi. Akun langsung aktif dan terverifikasi.
- Ubah: sama, ditambah `is_active` wajib boolean, `email` unik selain dirinya, `password` opsional. Kosong berarti password tidak berubah.

**Profil**
- `name` wajib maks. 255; `email` wajib, huruf kecil, format email, maks. 255, unik selain dirinya. Mengganti email mengosongkan `email_verified_at`.
- Ganti password: password saat ini harus benar, password baru minimal 8 dan cocok dengan konfirmasi.

**Login**: `email` wajib format email; `password` wajib. Dibatasi 5 percobaan gagal per kombinasi email (huruf kecil) dan IP. Hitungan habis 60 detik sejak percobaan gagal pertama, dan dihapus setelah berhasil masuk.

**Filter halaman dan ekspor**: `q` maks. 100; status harus salah satu kode; `kategori` maks. 100.

---

## 4. Aturan keamanan

### 4.1 Profit tidak boleh bocor

Tim **tidak boleh menerima** profit, laba, atau rincian profit dalam bentuk apa pun.

- Hitung hanya bila pengguna admin. Untuk tim, nilainya tidak boleh dihitung lalu disembunyikan.
- Periksa di server, bukan lewat CSS atau kondisi di komponen klien.
- **Khusus Next.js:** props Client Component dan payload React Server Components terkirim ke browser. Jangan pernah melewatkan profit, atau objek pesanan utuh yang memuatnya, ke komponen milik tim. Bentuk data per peran di server.

Permukaan yang harus bersih untuk tim:

| Permukaan | Aturan |
|---|---|
| HTML dan payload semua halaman | Kata `profit` dan `laba` tidak boleh muncul sama sekali, termasuk di nama properti, tooltip, aria-label, dan tautan ke rekap keuangan. |
| `POST /orders` | Tidak ada field profit (berlaku untuk admin juga). |
| `/customers/search` | Hanya `id`, `nama`, `whatsapp`, `alamat`. |
| Data popup | Hanya `id`, `kode`, `pelanggan`, `total_tagihan`, `status_bayar`, `nominal_dp`, `status_kirim`, `resi_lokal`, `catatan`, dan dua URL aksi. |
| Dashboard | Field `profit` dan data grafik bulanan tidak ada. |
| Detail pesanan | Blok rincian profit tidak dikirim. |
| Excel | `/export/pesanan`, `/pelanggan`, `/kunjungan-pabrik` tanpa kolom profit. Rekap keuangan 403. |
| Invoice publik | Tanpa profit dan tanpa angka modal, untuk siapa pun. |

Angka modal (harga beli Yuan, total modal Yuan, kurs snapshot) dan ongkir **boleh** terlihat oleh tim atas keputusan pemilik (§ 0.1). Larangan di atas berlaku untuk angka profit dan rincian profit.

### 4.2 Hak akses

- URL admin (§ 1.1) dijawab 403 untuk tim, termasuk lewat URL langsung, request JSON, dan parameter tambahan seperti `?role=admin&admin=1`. Pesan: `Anda tidak memiliki akses ke halaman ini.`
- Semua URL selain yang publik wajib login. Daftar publik tetap: `/`, `/login` (GET, POST), `/invoice/{token}`, `/invoice/{id}`, `/up`, dan file foto. **Versi Next.js:** file foto tidak publik lagi (§ 9.9).
- Tambahkan penjaga otomatis seperti tes lama: route baru yang tidak terdaftar sebagai publik harus gagal bila tidak login.

### 4.3 Akun

- Pendaftaran publik mati. Akun dibuat admin saja.
- Lupa/reset password lewat email mati. Halaman login hanya memberi petunjuk menghubungi admin. Lihat § 0.1.
- `role` dan `is_active` tidak boleh bisa diisi lewat form profil atau mass assignment.
- Tidak ada hapus akun, baik oleh pengguna sendiri maupun admin. Akun hanya dinonaktifkan.
- Akun nonaktif tidak bisa login. Pemeriksaan dilakukan **setelah** password benar, jadi password salah pada akun nonaktif tetap mendapat pesan umum.
- Akun yang dinonaktifkan saat sedang login langsung keluar pada request berikutnya: sesi dihapus, alihkan ke `/login` dengan pesan, atau 403 untuk JSON.
- Admin tidak bisa menurunkan role atau menonaktifkan akunnya sendiri.
- Harus selalu ada minimal satu admin aktif. Perubahan yang menghilangkan admin aktif terakhir ditolak.

### 4.4 Lain-lain

- Teks pengguna selalu di-escape. Tidak boleh `dangerouslySetInnerHTML` untuk data pengguna.
- Tautan keluar (`wa.me`, Tautan China) membuka tab baru dengan `noopener`. Tautan China juga `noreferrer`.
- Invoice: token di URL tidak boleh bocor lewat Referer (`no-referrer`) dan tidak diindeks (`noindex, nofollow`).
- Upload hanya menerima gambar yang diperiksa isinya, bukan hanya ekstensi. Nama file disimpan acak.
- Server tim hanya mendengar di IP Tailscale. Port tertutup untuk Wi-Fi/LAN (§ 7.6).
- Jangan commit: `.env`, backup database, foto upload, `.playwright-mcp`, password asli, API key, data pelanggan asli, dan dokumen PRD asli.

---

## 5. Struktur database

MySQL, InnoDB, `utf8mb4_unicode_ci`. Tes lama memakai SQLite in-memory. `id` adalah `BIGINT UNSIGNED AUTO_INCREMENT`. `created_at` dan `updated_at` adalah `TIMESTAMP NULL`, kecuali disebut lain.

### 5.1 Tabel aplikasi

**`users`**

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigint unsigned | PK |
| `name` | varchar(255) | |
| `email` | varchar(255) | UNIQUE |
| `role` | enum(`admin`,`tim`) | default `tim` |
| `is_active` | boolean | default true |
| `email_verified_at` | timestamp null | |
| `password` | varchar(255) | bcrypt |
| `remember_token` | varchar(100) null | |
| `created_at`, `updated_at` | timestamp null | |

**`customers`**

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigint unsigned | PK |
| `nama` | varchar(255) | INDEX |
| `whatsapp` | varchar(20) | UNIQUE, format `628…` |
| `alamat` | text null | |
| `catatan` | text null | |
| `created_at`, `updated_at` | timestamp null | |

**`exchange_rates`** (baris dengan `fetched_at` terbaru, lalu `id` terbaru, adalah kurs berlaku)

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigint unsigned | PK |
| `rate` | decimal(12,4) | Rp per ¥1 |
| `source` | enum(`api`,`manual`) | |
| `provider` | varchar(255) null | nama API, NULL bila manual |
| `created_by` | bigint unsigned null | FK `users.id`, ON DELETE SET NULL |
| `fetched_at` | timestamp | INDEX |
| `created_at`, `updated_at` | timestamp null | |

**`orders`**

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigint unsigned | PK |
| `kode` | varchar(20) | UNIQUE |
| `invoice_token` | varchar(64) null | UNIQUE |
| `customer_id` | bigint unsigned | FK `customers.id`, ON DELETE RESTRICT |
| `tanggal` | date | INDEX |
| `kurs_snapshot` | decimal(12,4) | |
| `total_modal_yuan` | decimal(14,2) | default 0 |
| `total_tagihan` | decimal(15,2) | default 0 |
| `status_bayar` | enum(5 kode § 2.7) | default `BELUM_LUNAS`, INDEX |
| `nominal_dp` | decimal(15,2) null | |
| `status_kirim` | enum(6 kode § 2.7) | default `PENDING_SOURCING`, INDEX |
| `resi_lokal` | varchar(255) null | |
| `catatan` | text null | |
| `created_by` | bigint unsigned null | FK `users.id`, ON DELETE SET NULL |
| `created_at`, `updated_at` | timestamp null | |

**`order_items`**

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigint unsigned | PK |
| `order_id` | bigint unsigned | FK `orders.id`, ON DELETE CASCADE |
| `nama_barang` | varchar(255) | |
| `harga_yuan` | decimal(12,2) | |
| `qty` | int unsigned | |
| `fee_persen` | decimal(5,2) | |
| `ongkir_idr` | decimal(15,2) | default 0 |
| `harga_satuan_idr` | decimal(15,2) | |
| `subtotal_idr` | decimal(15,2) | |
| `created_at`, `updated_at` | timestamp null | |

**`catalog_items`**

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigint unsigned | PK |
| `foto` | varchar(255) null | path relatif |
| `kategori` | varchar(255) | INDEX |
| `judul` | varchar(255) | |
| `supplier` | varchar(255) null | |
| `wechat` | varchar(255) null | |
| `harga_modal_yuan` | decimal(12,2) | |
| `harga_jual_idr` | decimal(15,2) null | |
| `link_china` | text null | |
| `created_at`, `updated_at` | timestamp null | |

**`factory_visits`**

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | bigint unsigned | PK |
| `foto` | varchar(255) null | |
| `kategori_industri` | varchar(255) | |
| `status_negosiasi` | varchar(30) | sengaja bukan enum |
| `nama_pabrik` | varchar(255) | INDEX |
| `wechat` | varchar(255) null | |
| `tanggal_visit` | date | |
| `pic_user_id` | bigint unsigned null | FK `users.id`, ON DELETE SET NULL |
| `alamat` | text null | |
| `moq` | varchar(255) null | teks, mis. "500 pcs" |
| `catatan` | text null | |
| `created_at`, `updated_at` | timestamp null | |

Relasi:

```
customers 1 ── n orders 1 ── n order_items
users     1 ── n orders (created_by)
users     1 ── n factory_visits (pic_user_id)
users     1 ── n exchange_rates (created_by)
```

### 5.2 Tabel sistem Laravel

Tidak wajib dipertahankan bila Next.js memakai mekanisme lain, tetapi fungsinya harus ada: sesi tersimpan di server, dan status Mode Fallback serta jeda percobaan kurs tersimpan (§ 7.1).

| Tabel | Kolom |
|---|---|
| `password_reset_tokens` | `email` varchar PK, `token` varchar, `created_at` timestamp null. Tidak terpakai. |
| `sessions` | `id` varchar PK, `user_id` bigint null INDEX, `ip_address` varchar(45) null, `user_agent` text null, `payload` longtext, `last_activity` int INDEX |
| `cache` | `key` varchar PK, `value` mediumtext, `expiration` int |
| `cache_locks` | `key` varchar PK, `owner` varchar, `expiration` int |
| `jobs` | `id` PK, `queue` varchar INDEX, `payload` longtext, `attempts` tinyint unsigned, `reserved_at` int unsigned null, `available_at` int unsigned, `created_at` int unsigned. Tidak terpakai. |
| `job_batches` | `id` varchar PK, `name` varchar, `total_jobs` int, `pending_jobs` int, `failed_jobs` int, `failed_job_ids` longtext, `options` mediumtext null, `cancelled_at` int null, `created_at` int, `finished_at` int null. Tidak terpakai. |
| `failed_jobs` | `id` PK, `uuid` varchar UNIQUE, `connection` text, `queue` text, `payload` longtext, `exception` longtext, `failed_at` timestamp default sekarang. Tidak terpakai. |

Migrasi data: database MySQL yang ada bisa dipakai langsung. Kolom `id` dan `invoice_token` tidak boleh berubah, karena link WA yang sudah terkirim bergantung padanya.

---

## 6. Daftar tes per fitur

Semua tes Laravel ditulis ulang di aplikasi Next.js dengan makna yang sama. Tes yang menyebut nama kelas CSS atau atribut Alpine cukup ditiru maksud perilakunya.

### 6.1 Login, profil, password (23 tes)

1. Halaman login bisa dibuka.
2. Pengguna bisa masuk dengan email dan password yang benar.
3. Pengguna tidak bisa masuk dengan password salah.
4. Pengguna bisa keluar.
5. Halaman register tidak tersedia.
6. Mendaftar lewat POST tidak bisa.
7. URL lupa password dan reset password Breeze tidak ada.
8. Halaman login menampilkan petunjuk menghubungi admin, tanpa tautan lupa password.
9. Admin punya tombol reset password dan bisa mereset password akun tim.
10. Tim tidak bisa membuka menu Pengguna.
11. Password bisa diganti dari Profil.
12. Ganti password ditolak bila password saat ini salah.
13. Halaman konfirmasi password bisa dibuka.
14. Password yang benar lolos konfirmasi.
15. Password yang salah tidak lolos konfirmasi.
16. Halaman verifikasi email bisa dibuka.
17. Email bisa diverifikasi lewat link yang sah.
18. Email tidak terverifikasi bila hash salah.
19. Halaman Profil bisa dibuka.
20. Nama dan email bisa diperbarui dari Profil.
21. Status verifikasi tidak berubah bila email tidak diganti.
22. Pengguna tidak bisa menghapus akunnya sendiri.
23. Pengguna tidak bisa mengubah role sendiri lewat Profil.

### 6.2 Peran dan hak akses (14 tes)

1. Semua route non-publik wajib login.
2. Tamu dialihkan ke login di semua route non-publik.
3. Daftar route admin tidak boleh berubah diam-diam.
4. Tim ditolak 403 di semua route admin lewat URL langsung, JSON, dan parameter tambahan, dan datanya tidak berubah.
5. Admin bisa membuka semua route admin.
6. Kata profit dan laba tidak ada di semua halaman dan JSON milik tim.
7. Respons simpan pesanan tidak memuat profit.
8. Invoice pelanggan tidak memuat profit atau modal.
9. Excel milik tim tidak memuat kolom profit.
10. Dashboard tim tidak menghitung profit di server.
11. Admin tetap melihat profit.
12. Admin bisa membuka route khusus admin (uji middleware).
13. Tim ditolak dari route khusus admin (uji middleware).
14. Role tidak bisa diisi lewat mass assignment.

### 6.3 Kelola pengguna (14 tes)

1. Admin melihat daftar pengguna.
2. Menu Pengguna hanya tampil untuk admin.
3. Admin membuat akun tim baru dan akun itu bisa login.
4. Akun baru divalidasi.
5. Password akun baru minimal 8 karakter dan harus dikonfirmasi.
6. Tim tidak bisa membuat akun.
7. Role bisa diubah dan password bisa direset.
8. Password kosong saat mengubah akun tidak mengganti password.
9. Akun nonaktif tidak bisa login.
10. Password salah pada akun nonaktif tetap mendapat pesan umum.
11. Akun yang dinonaktifkan saat sedang login langsung keluar.
12. Admin tidak bisa menurunkan atau menonaktifkan dirinya sendiri.
13. Admin aktif terakhir tidak bisa dihilangkan.
14. Email tetap harus unik saat diubah.

### 6.4 Buat pesanan (12 tes)

1. Tim bisa membuat pesanan berisi banyak barang.
2. Kode pesanan berurutan.
3. Nomor WA yang sama tidak membuat pelanggan ganda.
4. Pelanggan bisa dipilih dari CRM.
5. Server menghitung ulang dan mengabaikan angka dari browser.
6. Format WA salah ditolak.
7. Barang tidak valid ditolak.
8. Pesanan tanpa barang ditolak.
9. Pesanan ditolak bila kurs berubah sejak modal dibuka.
10. Tamu tidak bisa membuat pesanan.
11. Pencarian pelanggan CRM berjalan.
12. Modal dan tombol Buat Pesanan ada di halaman.

### 6.5 Pengamanan modal pesanan (8 tes)

1. Total yang melebihi batas kolom ditolak 422, bukan 500, dan tidak ada data tersimpan.
2. Jumlah total dari banyak barang juga dijaga.
3. Maksimal 50 barang: 51 ditolak, 50 diterima.
4. Teks terlalu panjang ditolak dengan kunci kolom yang tepat.
5. Ongkir di atas Rp 100.000.000 ditolak.
6. Teks Unicode dan emoji tersimpan utuh.
7. Modal punya minimize dan tab draf per akun.
8. Batas di tampilan sama dengan server, kolom Yuan dan Ongkir berupa input teks, huruf ditolak saat diketik.

### 6.6 Rumus dan WhatsApp (4 metode, 14 kasus)

1. Rumus harga, total, modal, ongkir, dan profit sesuai contoh acuan § 2.1.
2. Harga satuan dibulatkan ke rupiah penuh.
3. Nomor valid dinormalisasi (6 kasus di § 2.8).
4. Nomor salah ditolak (6 kasus di § 2.8).

### 6.7 Tabel pesanan dan pelanggan (18 tes)

1. Tabel tampil dengan badge DP dan nominalnya.
2. Pencarian bekerja untuk kode, nama, nomor WA, dan barang.
3. Filter status bayar dan status kirim bekerja.
4. Tabel pesanan tidak menampilkan profit.
5. Status bayar bisa diubah ke DP dengan nominal.
6. DP wajib punya nominal dan harus kurang dari total.
7. Status Lunas menghapus nominal DP.
8. Status bayar tidak valid ditolak.
9. Status kirim, resi, dan catatan bisa diubah.
10. Pesanan belum lunas tidak boleh dikirim ke kurir lokal.
11. Pesanan lunas boleh dikirim dan setelah itu tidak bisa kembali ke DP.
12. Pesan WA berisi kode, nama, barang, total, dan invoice.
13. Nomor WA rusak tidak menghasilkan link.
14. Invoice bisa dibuka tanpa login dengan link token.
15. Invoice dengan nomor urut atau token salah ditolak.
16. Tab pelanggan menampilkan jumlah pesanan dan total belanja.
17. Pencarian di tab pelanggan bekerja.
18. Tamu tidak bisa melihat tabel.

### 6.8 Detail pesanan (7 tes)

1. Detail menampilkan invoice, status, pelanggan, dan rincian internal.
2. Link invoice di detail sama dengan yang ada di pesan WA.
3. Admin melihat rincian profit.
4. Tim tidak menerima profit sama sekali.
5. Kode di tabel dan Dashboard menuju detail.
6. Bayar dari detail kembali ke detail.
7. Pesanan tidak ada dijawab 404, dan tamu dialihkan ke login.

### 6.9 Link invoice (8 tes)

1. Setiap pesanan punya token acak unik dan link tanpa nomor urut.
2. Link token membuka invoice yang benar tanpa login.
3. Menebak nomor urut atau token selalu mendapat 404 yang sama.
4. Link lama bertanda tangan dialihkan ke link token.
5. Link lama tidak bisa dipakai menebak pesanan lain.
6. Token tidak ikut terserialisasi.
7. Pesanan lama tanpa token otomatis dibuatkan.
8. Pesan WA memakai link token.

### 6.10 Dashboard (13 tes)

1. Profit per pesanan sesuai rumus.
2. Ringkasan admin benar.
3. Ringkasan tim tidak menghitung profit.
4. Rekap bulanan benar.
5. Jumlah status bayar untuk donut benar.
6. Dashboard admin menampilkan profit, grafik, dan ekspor.
7. HTML Dashboard tim tidak memuat profit sama sekali.
8. Tabel terbaru maksimal 5 baris, dengan tombol WA dan Bayar.
9. Popup Bayar dari Dashboard kembali ke Dashboard.
10. Menu sidebar sesuai peran.
11. Badge pesanan berjalan dan pengingat DP tampil di sidebar: pesanan Selesai dan Dibatalkan tidak dihitung.
12. Dashboard hanya berisi modul 2, tanpa blok yang sudah dihapus.
13. Kartu sidebar mendahulukan peringatan kurs fallback.

### 6.11 Kurs (12 tes)

1. API utama berhasil dan kurs tersimpan.
2. API utama gagal, API cadangan dipakai.
3. Semua API gagal, kurs terakhir dipakai dan Mode Fallback aktif.
4. Data API yang tidak wajar ditolak.
5. Kurs yang masih segar tidak memanggil API.
6. Setelah gagal, tidak mencoba lagi sebelum jeda habis.
7. Berhasil setelah fallback menghapus badge.
8. Admin bisa input kurs manual.
9. Tim tidak bisa input kurs manual.
10. Kurs manual yang tidak wajar ditolak.
11. Widget kurs dan badge fallback tampil di header.
12. Admin melihat form kurs manual.

### 6.12 Ekspor Excel (8 tes)

1. Ekspor pesanan lengkap tanpa profit.
2. Ekspor pesanan mengikuti filter.
3. Nomor WA di ekspor pelanggan tetap berupa teks.
4. Ekspor kunjungan pabrik mengikuti pencarian.
5. Admin mengekspor rekap keuangan bulanan dan profit.
6. Tim tidak bisa mengekspor rekap keuangan.
7. Tamu tidak bisa mengekspor apa pun.
8. Tombol ekspor ada di halaman dan membawa filter.

### 6.13 Katalog (10 tes)

1. Tim bisa menambah barang dengan foto.
2. Halaman katalog menampilkan kartu lengkap.
3. Tombol Hitung / Pesan mengirim nama dan harga Yuan ke modal.
4. Pencarian dan filter kategori bekerja.
5. Kolom wajib divalidasi dan tautan harus http atau https.
6. File bukan gambar ditolak.
7. Mengubah barang dan mengganti foto menghapus foto lama.
8. Foto saja bisa dihapus.
9. Menghapus barang ikut menghapus fotonya.
10. Tamu tidak bisa akses.

### 6.14 Kunjungan pabrik (6 tes)

1. Tim bisa mencatat kunjungan dengan foto.
2. Daftar kunjungan menampilkan semua informasi.
3. Pencarian nama, WeChat, catatan, dan filter status bekerja.
4. Validasi berjalan.
5. Kunjungan bisa diubah dan dihapus.
6. Form baru otomatis terisi PIC dan tanggal hari ini.

### 6.15 Tampilan, filter, foto (12 tes)

1. Pil status bayar di Pesanan: jumlahnya mengikuti pencarian dan tautannya membawa kata kunci.
2. Pil yang aktif ditandai.
3. Pil kategori katalog berisi jumlah yang benar.
4. Pil status negosiasi berisi jumlah yang benar, termasuk status yang kosong.
5. Header hanya berisi judul dan role di bawahnya, tanpa sapaan atau subjudul.
6. Form berfoto memakai tombol hapus, bukan checkbox.
7. Foto kunjungan hilang dari database dan disk saat disimpan dengan hapus foto, dan tetap ada bila tidak dihapus.
8. Judul tab unik di setiap halaman.
9. Grafik dan donut punya status error dan tombol muat ulang.
10. Foto kartu katalog punya ukuran lebar dan tinggi.
11. Tautan kode pesanan memakai area sentuh yang luas.
12. Label tombol dan kolom berbahasa Indonesia.

### 6.16 Loading dan gerak (10 tes)

1. Progress bar ada di halaman login dan halaman aplikasi.
2. Splash hanya muncul setelah login, hanya di Dashboard, dan hanya sekali.
3. Splash tidak muncul di halaman lain walau ada tanda splash.
4. Skeleton tabel dan grafik disiapkan tanpa tampil secara bawaan.
5. Tombol simpan dan ekspor punya keadaan memuat.
6. Mengubah status bayar memunculkan toast dan baris berkedip.
7. Baris berkedip hanya sekali setelah redirect.
8. Kurs manual memberi pesan yang bisa dibaca.
9. Kode status Breeze tidak menjadi toast.
10. Dashboard menyiapkan count-up dan kemunculan bertahap: 8 blok, dan nilai akhir dari server tetap ada.

### 6.17 Data demo, Tailscale, dasar (7 metode, 9 kasus)

1. Seeder demo membuat 5 pelanggan dan 10 pesanan di 6 bulan terakhir, 1 sampai 3 barang per pesanan, status campuran, dengan rumus yang sama.
2. Seeder demo bisa dijalankan ulang tanpa duplikat.
3. `demo:clear` hanya menghapus pelanggan berawalan `Demo ` dan pesanannya, data asli termasuk nama seperti "Demonstran Bukan Demo" aman.
4. Login dan URL mengikuti alamat Tailscale (2 kasus: nama mesin dan IP).
5. Foto katalog memakai alamat yang sedang dibuka (2 kasus).
6. Cookie sesi tidak terikat domain dan berjalan di HTTP.
7. Halaman awal dialihkan ke Dashboard.

Daftar di atas memuat 186 metode. Metode ke-187 adalah tes contoh bawaan (`test_that_true_is_true`) yang tidak perlu ditiru.

---

## 7. Fitur pendukung

### 7.1 Kurs engine dan fallback

**Sumber**, dicoba berurutan, batas waktu 5 detik per API:

| Nama | URL | Ambil nilai |
|---|---|---|
| `open.er-api.com` | `https://open.er-api.com/v6/latest/CNY` | `rates.IDR`, hanya bila `result` = `success` |
| `currency-api` | `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/cny.json` | `cny.idr` |

**Ambil kurs**
1. Pasang kunci jeda percobaan selama 10 menit.
2. Coba tiap API. Nilai dibulatkan 4 desimal. Nilai harus 500 sampai 10.000. Nilai di luar itu dianggap rusak, lanjut ke API berikutnya.
3. Berhasil: hapus tanda fallback, simpan baris baru (`source = api`, `provider`, `fetched_at = sekarang`).
4. Semua gagal: pasang tanda fallback tanpa batas waktu, tidak ada baris baru.

**Kurs berlaku**
- Baris dengan `fetched_at` terbaru, lalu `id` terbaru.
- Dibaca setiap halaman login dimuat. Bila kurs lebih tua dari 60 menit atau belum ada, dan kunci jeda tidak aktif, coba ambil dari API.
- Karena itu kurs tetap diperbarui walau scheduler mati.
- Tanda fallback dan kunci jeda harus tersimpan di luar memori proses.

**Kurs manual**: khusus admin, simpan baris `source = manual`, `created_by`, hapus tanda fallback. Kurs otomatis akan menggantikannya pada pembaruan berikutnya.

**Tampilan**
- Layar ≥1280px: chip lengkap `¥1 = Rp …` + keterangan `Manual` atau `API` + waktu, atau badge fallback. Admin: tombol pensil membuka popover Kurs Manual.
- Layar lebih kecil: kapsul ringkas berisi angka, titik jasmine saat fallback. Detail dan ubah kurs manual ada di menu akun.
- Belum ada kurs sama sekali: tampil keterangan, pesanan tidak bisa dibuat.

Nilai bisa diatur lewat environment: `KURS_STALE_MINUTES` (60) dan `KURS_RETRY_MINUTES` (10).

### 7.2 Scheduler dan perintah

| Perintah Laravel | Fungsi | Yang dibutuhkan di Next.js |
|---|---|---|
| `kurs:fetch` | Ambil kurs. Keluar 0 bila berhasil, 1 bila semua API gagal | Skrip yang setara |
| Jadwal `hourly` lewat `schedule:work` | Menjalankan `kurs:fetch` setiap jam tepat | Pekerja berjadwal terpisah yang menyala bersama aplikasi |
| `demo:clear [--force]` | Hapus data demo, minta konfirmasi tanpa `--force` | Skrip yang setara |
| `db:seed` | 1 admin, 1 tim, password bawaan dari seeder | Skrip seed. Jangan tulis password asli |
| `db:seed --class=DemoDataSeeder` | Data demo, tidak ikut seed utama | Skrip terpisah |

### 7.3 Ekspor Excel

Semua berformat `.xlsx`, baris judul tebal, lebar kolom otomatis, nama file `{nama}_YYYY-MM-DD_HHmmss.xlsx`. Filter halaman yang aktif ikut terbawa.

| File | Akses | Sheet | Urutan | Kolom |
|---|---|---|---|---|
| `pesanan` | Tim, Admin | `Pesanan` | `tanggal`, `id` naik | Kode, Tanggal, Pelanggan, WhatsApp, Barang (`nama x2; nama x1`), Jumlah Item (Σ qty), Kurs (Rp/¥), Total Modal (¥), Total Tagihan (Rp), Status Bayar, Nominal DP (Rp), Sisa Tagihan (Rp), Status Kirim, Resi Lokal, Catatan |
| `pelanggan` | Tim, Admin | `Pelanggan` | `nama` | Nama, WhatsApp (format teks), Alamat, Catatan, Jumlah Pesanan, Total Belanja (Rp), Pesanan Terakhir |
| `kunjungan-pabrik` | Tim, Admin | `Kunjungan Pabrik` | `tanggal_visit`, `id` turun | Tanggal Visit, Nama Pabrik, Kategori Industri, Status Negosiasi, WeChat, PIC, MOQ, Alamat, Catatan Survei |
| `rekap-keuangan` | Admin | `Rekap Bulanan` | bulan naik | Bulan, Jumlah Pesanan, Omset - nilai pesanan (Rp), Modal (¥), Modal (Rp), Ongkir (Rp), Profit - estimasi (Rp), baris TOTAL tebal, baris kosong, baris Keterangan |
| | | `Profit per Pesanan` | `tanggal`, `id` naik | Kode, Tanggal, Pelanggan, Status Bayar, Kurs (Rp/¥), Modal (¥), Modal (Rp), Ongkir (Rp), Total Tagihan (Rp), Profit - estimasi (Rp), baris kosong, baris Keterangan |

Format angka: Rupiah `#,##0`; Yuan dan kurs `#,##0.00`. Baris Keterangan digabung selebar tabel, wrap, miring, tinggi 48.

Di halaman, tombol ekspor mengunduh lewat `fetch` agar tahu kapan selesai ("Menyiapkan file…"). Bila gagal, jatuh ke unduhan biasa.

### 7.4 Upload dan hapus foto

- Dipakai di Katalog (folder `katalog`) dan Kunjungan Pabrik (folder `pabrik`). Disimpan dengan nama acak, path relatif di kolom `foto`.
- URL foto mengikuti alamat yang sedang dibuka, bukan `APP_URL`, agar tetap tampil lewat Tailscale.
- Komponen: pratinjau, tombol Pilih Foto atau Ganti Foto, dan saat ada foto tombol ikon tempat sampah.
- Klik tempat sampah: pratinjau langsung menjadi placeholder dan file baru yang belum disimpan ikut batal. Bila yang dihapus foto tersimpan, muncul **Urungkan** dan `hapus_foto = 1`.
- Urungkan mengembalikan foto lama dan menaruh fokus lagi di tombol hapus.
- Foto tersimpan baru benar-benar dihapus saat form disimpan.
- Di server: bila `hapus_foto` benar dan tidak ada file baru, foto dihapus dan kolom menjadi NULL. Bila ada file baru, simpan baru dan hapus yang lama. Menghapus baris ikut menghapus fotonya.
- Foto dapat dibuka siapa pun yang tahu URL-nya, tanpa login. **Versi Next.js berbeda:** lihat § 9.9.

### 7.5 Data demo

5 pelanggan berawalan `Demo `, 10 pesanan tersebar di 6 bulan terakhir, 1 sampai 3 barang per pesanan, status campuran, dan tepat 1 pesanan Dibatalkan. Kurs memakai kurs terakhir, atau 2250 bila belum ada. Data demo lama dihapus lebih dulu setiap kali seeder dijalankan.

### 7.6 Akses tim lewat Tailscale

| Bagian | Perilaku |
|---|---|
| Alamat lokal | `http://jastip-china.test`. `APP_URL` tidak boleh diubah. |
| Alamat tim | `http://{nama-mesin-tailscale}:8000` atau `http://100.x.y.z:8000` |
| Bind server tim | Hanya IP Tailscale, tidak `0.0.0.0` |
| IP Tailscale | Diambil otomatis saat dijalankan (`tailscale ip -4`, harus diawali `100.`), jangan ditulis tetap |
| `jalankan.bat` | Satu klik: cek web, cek database, hapus `public/hot`, cek hasil build, deteksi Tailscale, ambil kurs, nyalakan server tim di jendela terpisah, buka browser, jalankan scheduler. `jalankan.bat cek` hanya memeriksa. |
| Bila Tailscale mati | Aplikasi tetap jalan lokal, ada pesan info |
| `firewall-tailscale.ps1` | Dijalankan sebagai Administrator. Izinkan TCP 8000 dari `100.64.0.0/10`, blokir IPv4 lain. Opsi `-Hapus` dan `-Port`. Aman dijalankan berulang. |
| Aset | Selalu hasil build, karena dev server tidak bisa dibuka tim |
| URL | Form, redirect, invoice, dan foto mengikuti host yang dibuka |
| Sesi | Cookie tanpa domain, tidak `secure`, `SameSite=Lax` |

Untuk porting, buat padanan `jalankan.bat` yang menyalakan aplikasi Next.js hasil build dan pekerja scheduler.

### 7.7 Backup (manual, bukan fitur aplikasi)

Yang dilakukan selama ini: dump database MySQL disimpan di luar folder proyek sebelum operasi yang menghapus data, dan riwayat repo pernah dicadangkan dengan `git bundle`. Hasil backup tidak boleh masuk git.

Sebelum memindahkan data ke aplikasi baru, cadangkan database dan folder foto `storage/app/public`. Foto tidak ada di git dan belum punya prosedur backup tersendiri. Fitur backup versi Next.js ada di § 9.2.

### 7.8 Loading dan animasi

| Elemen | Perilaku |
|---|---|
| Progress bar | Garis 3px di atas. Muncul hanya bila navigasi atau submit lebih dari 150 ms. Lari ke 80%, selesai di halaman berikut ke 100% lalu pudar. Tidak untuk tab baru, unduhan, atau anchor. Pakai `transform`. |
| Tombol memuat | Spinner + teks, nonaktif (anti dobel). Kembali normal saat tombol Back browser. |
| Skeleton tabel | Saat filter, cari, tab, atau pindah halaman lebih dari 150 ms. Kepala tabel tetap. |
| Skeleton grafik | Sampai grafik siap, ukuran sama. Gagal memuat: pesan + Muat ulang. |
| Skeleton kurs | Angka kurs selama Simpan Kurs diproses. |
| Splash | Hanya di Dashboard setelah login, sekali per sesi browser (`sessionStorage` `jc-splash`), ±600 ms. |
| Muncul bertahap | Kartu Dashboard naik 6px + fade, jeda 40 ms per kartu, hanya kunjungan pertama per sesi (`jc-dasbor-reveal`). |
| Count-up | Angka kartu Dashboard naik dari 0 selama 600 ms **setiap halaman dimuat**, teks akhir sama dengan server, angka 0 tidak dianimasikan. Menunggu splash bila ada. |
| Total di modal | Mengejar nilai baru dalam 200 ms. |
| Toast | Kanan bawah, hilang 3 detik, berhenti saat disorot atau difokus, ada tombol tutup. Kode status Breeze tidak menjadi toast. |
| Kedip baris | Baris yang baru diubah berlatar blush sekali, ±1,1 detik. |
| Item baru di modal | Turun 6px + fade 200 ms. |
| Modal | Latar fade 200 ms, panel scale 0,97 ke 1. Tutup 150 ms. |
| Sukses simpan | Lingkaran 200 ms, cincin sekali 450 ms, centang tergambar 250 ms, isi naik bertahap. |
| Grafik | Animasi masuk 600 ms `easeOutCubic`. |
| Tekan tombol | Skala 0,98 selama 150 ms. |
| Kartu katalog dan pabrik | Naik 2px saat hover atau fokus. |

Token: `--dur-micro` 150ms, `--dur-short` 200ms, `--dur-long` 250ms, `--ease-out` `cubic-bezier(0.22, 1, 0.36, 1)`, `--ease-in` `cubic-bezier(0.4, 0, 1, 1)`.

`prefers-reduced-motion: reduce` mematikan semua gerak: nilai akhir langsung tampil. Toast tetap muncul. Progress bar diam di 80%. Hanya `transform`, `opacity`, dan warna yang dianimasikan. Tanpa JavaScript angka dari server tetap benar. Tidak ada preloader layar penuh di halaman biasa.

### 7.9 Gaya v2

Satu gaya untuk semua halaman. Jika bagian lama `docs/desain/STYLE.md` bertentangan dengan § "Gaya v2" di file itu, § Gaya v2 yang berlaku. Berkas `docs/desain/referensi-warna-v2.png` di git berukuran 0 byte, jadi acuan visualnya adalah aplikasi yang berjalan.

**Token warna**

| Token | Hex | Pemakaian |
|---|---|---|
| `berry` | #D5306D | Aksi utama, menu aktif |
| `berry-700` | #AA2657 | Teks berry di atas blush, akhir gradasi tombol |
| `pinkmist` | #FF92C1 | Hover, garis kartu |
| `blush` | #FBE0E0 | Latar, kotak ikon, kepala tabel |
| `canvas` | #FFF7FA | Warna dasar body |
| `caramel` | #EEB17D | Latar badge DP, batang Omset |
| `jasmine` | #EFD47A | Latar badge Belum Lunas dan Mode Fallback |
| `success` | #2E9E6B | Latar badge Lunas dan Selesai |
| `success-700` | #227650 | Teks hijau, tombol WhatsApp |
| `ink` | #4A1530 | Judul dan angka besar |
| `ink-muted` | #7A5A68 | Teks role di bawah judul |

Caramel dan jasmine hanya sebagai latar dengan teks gelap. Gray dan red mengikuti `:root` di `resources/css/app.css`.

**Font**: Instrument Sans Variable, di-host sendiri (jalan offline), `tabular-nums` di seluruh halaman.

**Permukaan**
- Latar halaman: gradasi blush ke putih, 170 derajat, `fixed`.
- Kartu: putih solid, garis `pinkmist/25`, radius 24px (kartu dalam 20px), tanpa bayangan, jarak 20px.
- Kaca (`backdrop-filter`) hanya di kapsul topbar dan modal. Overlay modal `ink/40` + blur 2px.
- Bayangan hanya untuk elemen yang melayang: kapsul topbar, modal, menu, tab draf, menu sidebar aktif.

**Topbar melayang**
- Tidak ada bar dan tidak ada garis pemisah. Isinya kapsul kaca di atas latar.
- Kiri (`md` ke atas): kotak cari ke `/orders?q=`. Kanan: Buat Pesanan, lonceng, kurs, menu akun.
- Di bawah `xl`: kurs berupa kapsul ringkas. HP: tombol ☰ + logo tulisan.

**Sidebar**
- Panel putih `rounded-3xl`, lebar 256px, melayang 16px dari tepi, `sticky top-4`, tinggi layar dikurangi 32px. Di bawah 1024px menjadi laci.
- **Menu aktif berry penuh**: latar berry, teks dan ikon putih, semibold, `shadow-lg shadow-berry/30`, badge putih dengan teks berry-700.
- Logo hanya tulisan "BYROSECARRY".

**Header halaman**
- Tautan kembali (opsional) di atas judul.
- Judul `h1` warna ink, 32px, 44px mulai `sm`, tebal.
- **Tepat di bawah judul**: teks "Admin" atau "Tim", `15px`, medium, `ink-muted`, tanpa latar atau pil, ditambah teks pembaca layar "Masuk sebagai ".
- Tanpa sapaan dan subjudul. Aksi halaman berupa pill di kanan.

**Kartu statistik**: langsung di atas latar, kotak ikon pastel per kartu. Layar ≥640px ikon di kiri; HP bertumpuk 2 kolom. Grid Dashboard admin `lg:grid-cols-6 2xl:grid-cols-5`, tim `lg:grid-cols-4`.

**Tombol**: tombol utama, pil aktif, dan tab aktif bergradasi berry ke berry-700 dengan kilau tipis di tepi atas. Semua tombol Ekspor memakai gaya utama.

**Grafik Omset vs Profit**: satu sumbu Rupiah; garis Omset berry dengan area bergradasi dan garis Profit berry-700 putus-putus, pita "Bulan ini" (sejak § 11.14). Label bulan tegak. Tooltip berupa kartu kecil. Canvas memakai `aria-label` berisi datanya.

**Donut**: `cutout` 70%, legenda di kanan, warna sama dengan badge status (Dibatalkan gray-300, Refunded gray-700), ukuran 128px di HP dan 160px di desktop.

**Login**: split, panel identitas 45% dengan gradasi berry-700 ke berry dan pinkmist di ujung, bentuk blur di sudut jauh dari teks. HP: header 160px. Teks putih harus tetap ≥ 4,5:1. Form `max-w-sm` tanpa kartu, sedikit di atas pusat. Ikon reveal bawaan Edge disembunyikan di form ini agar tidak ada dua ikon mata.

**Tabel**: lebar tetap, kepala berupa pita blush membulat. Sel kosong ditulis "Belum diisi". Tidak boleh ada scroll samping di lebar berapa pun.

**Aksesibilitas**
- Judul tab unik: `{judul}, BYROSECARRY`.
- `lang="id"`, satu `h1`, tautan lewati ke konten.
- Di bawah 640px setiap kontrol minimal 44×44 px. Tautan teks kecil memakai perluasan area sentuh tanpa menggeser layout.
- Kursor pointer untuk semua kontrol aktif, `not-allowed` untuk yang nonaktif.
- Escape menutup modal, popup, menu, laci. Fokus kembali ke pemicu.
- Fokus keyboard memakai `:focus-visible` garis 2px berry-700.
- Kontras teks minimal 4,5:1.
- Ikon: Heroicons outline garis 1,5px, plus logo WhatsApp.

---

## 8. Teks UI penting

Salin persis, termasuk tanda baca. `{x}` adalah nilai yang diisi. Bahasa UI Indonesia. Status "Refunded" dan "Deal" sengaja tetap bahasa Inggris atas keputusan pemilik.

### 8.1 Judul halaman

| Halaman | Judul |
|---|---|
| Dashboard | `Dashboard` |
| Pesanan, Pelanggan | `Pesanan & Pelanggan` |
| Detail | `Pesanan {kode}` |
| Katalog | `Katalog Barang`, `Tambah Barang Katalog`, `Ubah Barang Katalog` |
| Pabrik | `Direktori Kunjungan Pabrik`, `Catat Kunjungan Baru`, `Ubah Catatan Kunjungan` |
| Pengguna | `Kelola Pengguna`, `Tambah Pengguna`, `Ubah Pengguna` |
| Profil | `Profil` |
| Login (judul tab) | `Masuk, BYROSECARRY` |
| Invoice (judul tab) | `Invoice {kode}, BYROSECARRY` |

### 8.2 Kerangka dan navigasi

- Sidebar: `Operasional`, `Dashboard`, `Pesanan`, `Pelanggan`, `Katalog Barang`, `Kunjungan Pabrik`, `Keuangan`, `Rekap Keuangan (.xlsx)`, `Administrasi`, `Pengguna`, `Akun`, `Profil`, `Keluar`
- Topbar: `Cari pesanan…`, `Buat Pesanan`, `Pengingat pelunasan DP`, `Pelunasan DP tertunda: {n}`, `Buka menu`, `Tutup menu`, `Menu akun`, `Lewati ke konten`
- Kurs: `Kurs saat ini`, `Kurs belum ada`, `Kurs belum tersedia`, `Belum tersedia`, `Mode Fallback: Kurs Terakhir`, `Ubah kurs manual`, `Kurs Manual`, `Khusus admin`, `Rp per ¥1`, `Simpan Kurs`, `Ubah`, `API kurs gagal diakses. Sistem memakai kurs terakhir yang tersimpan ({asal}).`, `API kurs gagal diakses dan belum ada kurs tersimpan.`, `Kurs otomatis dari API akan menggantikan kurs manual pada pembaruan berikutnya (tiap 1 jam).`
- Kartu pengingat: `API kurs sedang gagal. Pesanan baru memakai kurs terakhir yang tersimpan.`, `{n} pesanan DP menunggu pelunasan`, `Tagih sisa pembayaran sebelum barang dikirim.`, `Lihat pesanan`, `Semua DP sudah lunas`, `Tidak ada pesanan yang menunggu pelunasan.`
- Tombol: `Cari`, `Reset`, `Simpan`, `Batal`, `Bayar`, `Status Kirim`, `Lihat detail`, `Lihat semua`, `Ekspor Excel`, `Ekspor Rekap Keuangan`, `Muat ulang`, `Menyimpan…`, `Menyiapkan file…`, `Tutup pemberitahuan`
- Sel kosong: `Belum diisi`

### 8.3 Dashboard

- Kartu: `Total Pendapatan`, `Uang masuk (Lunas + DP)`, `Total Profit Jastip`, `Dari semua pesanan aktif, termasuk yang belum lunas`, `Perputaran Yuan`, `Total modal di China`, `Pesanan Aktif`, `{n} Lunas, {n} DP`, `Total Pelanggan`, `Buka basis data`
- Grafik: `Omset vs Profit per Bulan`, `6 bulan terakhir, dari semua pesanan aktif (Belum Lunas, DP, Lunas) termasuk yang belum lunas`, `Omset (nilai pesanan)`, `Profit (estimasi)`, `Grafik gagal dimuat. Periksa koneksi, lalu muat ulang halaman.`
- Donut: `Status Pembayaran`, `Semua pesanan`, `pesanan`, `Donut gagal dimuat.`
- Tabel: `Pesanan Terbaru`, `5 pesanan terakhir`, `Pesanan`, `Pelanggan`, `Total Tagihan`, `Status Bayar`, `Aksi`
- WhatsApp: `Kirim tagihan {kode} via WhatsApp`, `Kirim tagihan via WhatsApp`, `Format nomor WhatsApp pelanggan salah`
- Keterangan ekspor: `Omset (nilai pesanan) & Profit (estimasi) dihitung dari semua pesanan aktif (Belum Lunas, DP, Lunas), termasuk yang belum lunas. Dibatalkan & Refunded tidak dihitung. Ini berbeda dengan Total Pendapatan di dashboard (uang masuk: Lunas penuh + nominal DP).`

### 8.4 Modal Buat Pesanan

- Kepala: `Buat Pesanan`, `Isi data pemesan dan barang. Total dihitung otomatis.`, `Kurs dipakai: ¥1 = {kurs}`, `Kurs belum tersedia`, `Minimize, isian tetap tersimpan`, `Tutup, isian tetap tersimpan sebagai draf` *(teks Laravel; Next.js setelah port: § 11.11)*
- Kurs kosong: `Kurs belum tersedia, jadi pesanan belum bisa dihitung. Minta admin mengisi kurs manual di header.`
- Pemesan: `Data Pemesan`, `Isi Manual`, `Pilih dari CRM`, `Nama pemesan`, `No. WhatsApp`, `081234567890`, `Pelanggan baru otomatis masuk CRM. Jika nomor WA sudah terdaftar, pesanan masuk ke pelanggan tersebut.` *(teks Laravel; istilah Next.js setelah port: § 11.12)*
- CRM: `Cari nama atau nomor WA…`, `Ganti`, `Mencari pelanggan…`, `Gagal memuat daftar pelanggan. Periksa koneksi.`, `Coba lagi`, `Tidak ada pelanggan. Gunakan “Isi Manual” untuk pelanggan baru.` *(teks Laravel; istilah Next.js setelah port: § 11.12)*
- Barang: `Tanggal pesanan`, `Tanggal wajib diisi`, `Rincian Barang`, `Nama barang`, `Harga beli (¥)`, `Qty`, `Fee %`, `Ongkir (Rp)`, `Harga satuan / Subtotal`, `/pcs`, `Hapus barang {n}`, `Tambah Item`, `Maksimal 50 barang per pesanan. Buat pesanan baru untuk barang berikutnya.`
- Saringan: `Hanya angka, +, -, spasi, dan kurung.`, `Hanya angka, titik, dan koma.`
- Total: `Catatan`, `(opsional)`, `Total modal Yuan`, `Total tagihan`, `Simpan Pesanan`, `Lengkapi data dengan benar untuk menyimpan.`, `Lihat yang belum lengkap`
- Kolom: `Wajib diisi`, `Maks. 255 karakter`, `Angka saja, mis. 12,5`, `Harus lebih dari 0`, `Maks. ¥ 1.000.000`, `Min. 1, bulat`, `Maks. 10.000`, `Wajib (0 bila tanpa fee)`, `0–100`, `Angka saja, mis. 25.000`, `Maks. Rp 100.000.000`, `Subtotal terlalu besar`, `Pilih pelanggan dari daftar`, `Nama pemesan wajib diisi`, `Nomor WhatsApp wajib diisi`, `Format nomor WhatsApp salah. Contoh: 081234567890`
- Sukses: `Pesanan {kode} tersimpan.`, `Pelanggan baru masuk CRM`, `Buat Pesanan Lain`, `Tutup`, `Total tagihan` *(teks Laravel; istilah Next.js setelah port: § 11.12)*
- Draf: `Draf pesanan`, `Draf pesanan yang belum disimpan`, `Pemesan belum diisi`, `{nama}, {n} barang`, `Lanjutkan`, `Buang draf`, `Buang draf pesanan ini? Isian yang belum disimpan akan hilang.`, `Draf pesanan dibuang.` *(teks Laravel; Next.js setelah port: § 11.11)*, `“{nama}” ditambahkan ke draf yang sedang dibuat.`

### 8.5 Pesan error server dan jaringan

Modal pesanan:

- `Kurs belum tersedia. Minta admin mengisi kurs manual.`
- `Kurs baru saja diperbarui. Periksa ulang total, lalu simpan lagi.`
- `Subtotal barang ini terlalu besar.`
- `Subtotal barang ke-{n} melebihi batas Rp 9.999.999.999.999.`
- `Total melebihi batas Rp 9.999.999.999.999. Pecah menjadi beberapa pesanan.`
- `Format nomor WhatsApp salah. Contoh: 081234567890.`
- `Nama pemesan wajib diisi.`, `Nomor WhatsApp wajib diisi.`, `Minimal 1 barang.`, `Nama barang wajib diisi.`, `Harga Yuan wajib diisi.`, `Harga Yuan harus lebih dari 0.`, `Qty minimal 1.`, `Qty harus bilangan bulat.`, `Fee maksimal 100%.`, `Fee tidak boleh negatif.`, `Ongkir tidak boleh negatif.`
- `Server menolak {n} isian. Periksa kolom bertanda merah.`
- `Server tidak menjawab dalam 20 detik. Pesanan mungkin sudah atau belum tersimpan: cek tabel Pesanan dulu sebelum menyimpan ulang agar tidak dobel.`
- `Tidak ada koneksi. Isian tetap di sini; sambungkan internet lalu tekan Simpan lagi.`
- `Tidak bisa menghubungi server. Pastikan Laragon (Apache & MySQL) menyala, lalu tekan Simpan lagi.`
- `Sesi login berakhir. Buka tab baru, login lagi, lalu kembali ke sini dan tekan Simpan (isian tidak hilang).`
- `Akun ini tidak punya akses untuk menyimpan pesanan (mungkin dinonaktifkan admin).`
- `Terlalu banyak permintaan dalam waktu singkat. Tunggu sebentar lalu tekan Simpan lagi.`
- `Server gagal menyimpan (kode {n}). Pesanan belum tersimpan; coba lagi atau hubungi admin.`
- `Gagal menyimpan pesanan (kode {n}). Coba lagi.`

Kalimat "Pastikan Laragon (Apache & MySQL) menyala" menyebut server saat ini. Sesuaikan bila aplikasi baru tidak lagi berjalan di Laragon.

Popup dan kurs:

- `Nominal DP wajib diisi.`, `Nominal DP harus lebih dari 0.`, `Nominal DP harus lebih kecil dari total tagihan. Jika sudah dibayar penuh, pilih Lunas.`
- `Pesanan sudah dikirim ke kurir lokal/selesai, status bayar tidak bisa dikembalikan ke Belum Lunas atau DP.`
- `Pesanan belum lunas. Tahan pengiriman dan kirim tagihan pelunasan via WhatsApp dulu.`
- `Pesanan ini belum lunas. Kirim ke kurir lokal hanya bisa setelah lunas.`
- `Kurs wajib diisi.`, `Kurs harus berupa angka.`, `Kurs terlalu kecil (minimal Rp {min}).`, `Kurs terlalu besar (maksimal Rp {max}).`

Katalog dan pabrik:

- `Kategori wajib diisi.`, `Judul barang wajib diisi.`, `Harga modal Yuan wajib diisi.`, `Harga modal Yuan harus lebih dari 0.`, `Tautan China harus berupa alamat web lengkap (diawali http:// atau https://).`
- `Kategori industri wajib diisi.`, `Nama pabrik wajib diisi.`, `Tanggal visit wajib diisi.`, `Tanggal visit tidak boleh di masa depan.`
- `File harus berupa gambar.`, `Foto harus berformat JPG, PNG, atau WEBP.`, `Ukuran foto maksimal 2 MB.`

Akun dan login:

- `Email atau password salah.`
- `Terlalu banyak percobaan masuk. Coba lagi dalam {n} detik.`
- `Akun Anda dinonaktifkan. Hubungi admin.`
- `Password yang Anda masukkan salah.`
- `Anda tidak bisa menurunkan role atau menonaktifkan akun Anda sendiri.`
- `Harus ada minimal 1 admin aktif.`
- `Anda tidak memiliki akses ke halaman ini.`

Pola validasi umum, dengan nama kolom dari daftar `attributes` di `lang/id/validation.php`: `:Attribute wajib diisi.`, `:Attribute harus berupa angka.`, `:Attribute tidak boleh lebih dari :max karakter.`, `:Attribute tidak boleh lebih dari :max.`, `:Attribute minimal :min karakter.`, `:Attribute sudah dipakai.`, `Konfirmasi :attribute tidak cocok.`, `:Attribute harus berupa alamat email yang valid.`, `:Attribute yang dipilih tidak valid.`, `:Attribute bukan tanggal yang valid.`, `Password salah.`

Halaman error: `Akses Ditolak` (403), `Halaman Tidak Ditemukan` (404), `Sesi Berakhir` (419), `Terlalu Banyak Percobaan` (429), `Terjadi Kesalahan Server` (500), `Layanan Tidak Tersedia` (503), `Belum Login` (401).

### 8.6 Toast (pesan berhasil)

- `Status bayar {kode} diperbarui.`
- `Status kirim {kode} diperbarui.`
- `Kurs manual disimpan: ¥1 = {kurs}.`
- `Barang "{judul}" ditambahkan ke katalog.`, `Barang "{judul}" diperbarui.`, `Barang "{judul}" dihapus dari katalog.`
- `Kunjungan ke "{nama}" dicatat.`, `Kunjungan "{nama}" diperbarui.`, `Kunjungan "{nama}" dihapus.`
- `Akun {nama} dibuat.`, `Akun {nama} diperbarui`, ` dan password direset`

### 8.7 Pesan kosong

| Tempat | Judul | Isi |
|---|---|---|
| Pesanan, belum ada | `Belum ada pesanan` | Klik **Buat Pesanan** `di bagian atas untuk mulai.` |
| Pesanan, filter | `Tidak ada pesanan yang cocok` | `Coba kata kunci lain atau` **reset filter**. |
| Pelanggan, belum ada | `Belum ada pelanggan` | `Pelanggan otomatis masuk saat pesanan dibuat.` |
| Pelanggan, filter | `Tidak ada pelanggan yang cocok` | |
| Katalog, belum ada | `Katalog masih kosong` | Tombol `Tambah Barang` |
| Katalog, filter | `Tidak ada barang yang cocok` | `Coba kata kunci lain atau` **reset filter**. |
| Pabrik, belum ada | `Belum ada catatan kunjungan` | Tombol `Catat Kunjungan Baru` |
| Pabrik, filter | `Tidak ada kunjungan yang cocok` | `Coba kata kunci lain atau` **reset filter**. |

### 8.8 Halaman modul

**Pesanan dan pelanggan**
- `Tabel Pesanan`, `Basis Data Pelanggan`, `Kode, nama, nomor WA, barang`, `Semua status kirim`, `Semua`, `Pesanan baru tersimpan.`, `Muat ulang tabel` *(teks Laravel; istilah Next.js setelah port: § 11.12)*
- Kartu: `Pesanan bulan ini`, `Tagihan bulan ini`, `vs bulan lalu` *(Next.js gaya glass: `naik {x}% dari bulan lalu` / `turun {x}% dari bulan lalu` / `Sama dengan bulan lalu`)*, `Belum Lunas, DP & Lunas`, `DP menunggu pelunasan`, `Sisa {x}`, `Belum lunas`
- Kolom: `Kode pesanan`, `Tanggal`, `Yuan`, `Tagihan IDR`, `Pembayaran`, `Pengiriman`, `Status`, `Resi {x}`, `Aksi lain untuk {kode}`
- Pelanggan: `Total pelanggan`, `Otomatis masuk dari pesanan`, `Pelanggan baru bulan ini`, `Repeat order`, `≥ 2 pesanan`, `Nama atau nomor WA`, `Alamat`, `Total Belanja`, `Pesanan Terakhir`, `{n} pesanan, {x}`, `Belum ada pesanan`, `Chat WhatsApp dengan {nama}`, `Format WA salah`, `Total belanja hanya menghitung pesanan Belum Lunas, DP, dan Lunas (tidak termasuk Dibatalkan/Refunded).`

**Popup Bayar dan Status Kirim**
- `Update Pembayaran`, `{kode} untuk {nama}`, `Status bayar`, `Nominal DP (Rp)`, `Sisa pelunasan:`
- `Update Pengiriman`, `Status kirim`, `Resi lokal`, `(mis. kendala bagasi)`

**Detail pesanan dan invoice**
- `Tabel Pesanan` (tautan kembali), `Lihat sebagai Pelanggan`, `Dipesan`, `Link invoice untuk pelanggan`, `Ikut terkirim di pesan WA. Hanya bisa dibuka dari perangkat yang bisa mengakses web ini.`, `Salin link invoice`, `Link invoice tersalin`, `Tersalin`
- `Pengiriman`, `Pelanggan`, `Rincian Internal`, `Dibuat oleh`, `Kurs saat dipesan`, `Total modal`, `Barang`, `Harga ¥`, `Fee`
- `Rincian Profit`, `Total tagihan`, `− Ongkir`, `Profit`
- Invoice: `Invoice`, `Kepada`, `Status`, `Harga`, `Ongkir`, `Subtotal`, `Total Tagihan`, `Sudah DP`, `Sisa Pelunasan`, `Terima kasih sudah memakai jasa titip kami.`

**Katalog**
- `Tambah Barang`, `Barang Jual Jastip`, `Hitung / Pesan`, `untuk langsung membuat pesanan dari barang ini.`, `Judul, supplier, atau WeChat`, `WeChat: {x}`, `Modal`, `Rekomendasi jual`, `Tautan China`, `Ubah {judul}`, `Hapus {judul}`, `Hapus {judul} dari katalog?`
- Form: `Info Barang`, `Yang tampil di kartu katalog.`, `Foto barang`, `Judul barang`, `Kategori`, `mis. Tas, Sepatu, Elektronik`, `Supplier di China`, `Supplier / toko`, `Kontak WeChat`, `Tautan China (Taobao, 1688, dll.)`, `https://...`, `Harga`, `Harga modal (¥)`, `Rekomendasi harga jual (Rp)`, `Simpan Perubahan`, `Tambah ke Katalog`, `Batal`

**Kunjungan pabrik**
- `Catat Kunjungan Baru`, `Pabrik & Supplier Rekanan`, `Hasil survei, kontak WeChat, dan batas minimum pemesanan (MOQ).`, `Cari pabrik, WeChat, catatan…`, `Catatan survei`, `Selengkapnya`, `Sembunyikan`, `Ubah kunjungan {nama}`, `Hapus kunjungan {nama}`, `Hapus catatan kunjungan {nama}?`, `Dokumentasi {nama}`
- Form: `Pabrik / Supplier`, `Foto dokumentasi`, `Nama perusahaan / pabrik`, `Kategori industri`, `mis. Tekstil, Kosmetik`, `Kontak WeChat direct`, `Alamat lengkap di China`, `Hasil Kunjungan`, `Tanggal visit`, `Tim penanggung jawab (PIC)`, `Belum dipilih`, `Status negosiasi`, `mis. 500 pcs`, `Catatan hasil survei`, `Simpan Kunjungan`

**Foto**
- `(opsional, maks. 2 MB)`, `Pilih Foto`, `Ganti Foto`, `Hapus foto`, `Urungkan`, `Foto akan dihapus saat disimpan.`, `JPG, PNG, atau WEBP.`, `Pratinjau foto`

**Pengguna**
- `Tambah Pengguna`, `Akun Admin & Tim`, `Akun tidak dihapus, hanya dinonaktifkan, agar riwayat pesanan & kunjungan pabrik tetap tercatat. Akun nonaktif tidak bisa login dan langsung keluar jika sedang login.`, `Pengguna`, `Role`, `Status`, `Pesanan dibuat`, `(Anda)`, `Aktif`, `Nonaktif`, `Admin`, `Tim`, `Reset password {nama}`, `Ubah akun {nama}`
- Form: `Akun`, `Nama`, `Email (untuk login)`, `Akun aktif (bisa login)`, `Anda tidak bisa menonaktifkan akun Anda sendiri.`, `Menentukan halaman dan angka apa saja yang bisa dilihat.`, `Input & update pesanan, katalog, pabrik. Tidak bisa melihat profit.`, `Akses penuh: profit, ubah kurs, rekap keuangan, kelola pengguna.`, `Anda tidak bisa menurunkan role akun Anda sendiri.`, `Reset Password`, `Password`, `Kosongkan jika tidak ingin mengganti password.`, `Ulangi password`, `Buat Akun`

**Profil**
- `Informasi Profil`, `Ubah nama dan alamat email akun Anda.`, `Ganti Password`, `Gunakan password yang panjang dan acak agar akun tetap aman.`, `Password Saat Ini`, `Password Baru`, `Ulangi Password`, `Tersimpan.`

**Login**
- `BYROSECARRY`, `Tracking & operasional jastip China → Indonesia`, `Masuk`, `Masuk ke dashboard BYROSECARRY`, `Email`, `Password`, `Tampilkan password`, `Sembunyikan password`, `Caps Lock aktif`, `Ingat saya`, `Masuk…`, `Lupa password? Hubungi admin untuk reset.`

---

## 9. Fitur baru dan perubahan di versi Next.js

Bagian ini **bukan perilaku Laravel**. Semuanya sudah diputuskan pemilik dan hanya berlaku di aplikasi baru. Aplikasi Laravel tidak diubah.

| Bagian | Jenis |
|---|---|
| § 9.1 Perintah reset password | Fitur baru |
| § 9.2 Backup | Fitur baru |
| § 9.3 Format Harga Yuan (§ 0.2 no. 1) | Perbaiki di Next.js |
| § 9.4 Format Ongkir (§ 0.2 no. 2) | Perbaiki di Next.js |
| § 9.5 Harga Yuan maksimal 2 desimal (§ 0.2 no. 3) | Perbaiki di Next.js |
| § 9.6 Keterangan draf penuh (§ 0.2 no. 4) | Perbaiki di Next.js |
| § 9.7 Escape kata kunci pencarian (§ 0.2 no. 5) | Perbaiki di Next.js |
| § 9.9 Foto hanya setelah login | Perbedaan yang disengaja |
| § 9.10 Akun dan sesi di Better Auth | Perbedaan teknis, termasuk "Ingat saya" |
| § 9.11 Halaman konfirmasi password dan verifikasi email | Tidak di-port |
| § 9.12 Kurs manual sampai 4 desimal | Perbaiki di Next.js |
| § 9.13 Rumus pesanan dihitung dengan Decimal | Perbedaan teknis |
| § 9.14 Buat Pesanan lewat server action | Perbedaan teknis |
| § 9.15 Tabel Pesanan, popup Bayar/Kirim, invoice, dan ekspor | Perbedaan teknis |
| § 9.16 Katalog, Kunjungan Pabrik, dan foto (termasuk EXIF dibuang) | Perbedaan teknis + fitur baru |
| § 9.17 Tabel invoice di HP dan nama pelanggan panjang | Perbaiki di Next.js |
| § 9.18 Dashboard, grafik, dan ekspor (termasuk perlindungan Excel injection) | Perbedaan teknis + fitur baru |
| § 9.19 Loading, gerak, dan kesetaraan tampilan dengan Laravel | Perbedaan teknis |
| § 9.20 Pengamanan khusus Next.js (langkah 8) | Perbedaan teknis |
| § 9.21 jalankan.bat, Tailscale, dan migrasi data dari Laravel (langkah 9) | Perbedaan teknis + fitur baru |

Perilaku janggal § 0.2 no. 6 sampai 13 **ditiru** dan tidak punya bagian di sini.

### 9.1 Fitur baru: perintah reset password

Dikerjakan pada langkah 1 urutan pengerjaan versi Next.js. Nama perintah mengikuti aturan proyek versi Next.js.

Kebutuhan minimum:
- Dijalankan dari terminal di mesin server, menerima email akun.
- Password baru diminta lewat input tersembunyi dan diulang sekali, bukan lewat argumen, supaya tidak tersimpan di riwayat terminal.
- Mengikuti aturan yang sama dengan menu Pengguna: minimal 8 karakter dan harus cocok dengan konfirmasi. Disimpan sebagai hash bcrypt.
- Tidak mengubah `role` dan `is_active`.
- Email tidak ditemukan: keluar dengan pesan yang jelas dan kode gagal, tanpa mengubah apa pun.
- Password tidak pernah ditampilkan atau dicatat di log.
- Reset lewat menu Pengguna tetap ada (§ 0.1). Route lupa/reset password lewat email tetap tidak ada (§ 1.1).

### 9.2 Fitur baru: backup

Dikerjakan pada langkah 9 urutan pengerjaan versi Next.js. Nama perintah mengikuti aturan proyek versi Next.js.

Kebutuhan minimum:
- Mencadangkan database MySQL dan folder foto upload.
- Hasilnya masuk folder `backup/`, dengan nama yang memuat tanggal dan jam, jadi backup lama tidak tertimpa.
- `backup/` sudah ada di `.gitignore` dan tidak boleh masuk git, karena berisi data pelanggan asli.
- Password database diambil dari environment dan tidak ditampilkan di layar atau log.
- Bila dump gagal, perintah keluar dengan kode gagal dan tidak melaporkan berhasil.

Yang dibuat (langkah 9):
- `backup.bat` (atau `npm run backup`) membuat `backup\<database>_<YYYY-MM-DD>_<HH-MM-SS>\` berisi `database.sql` (mysqldump `--single-transaction`, tanpa `CREATE DATABASE`/`USE`, jadi bisa direstore ke database bernama apa pun) dan `uploads\` (salinan folder foto). `backup.bat diam` tanpa jeda di akhir, untuk Task Scheduler.
- Ditulis ke folder `.sementara` dulu dan baru diberi nama akhir bila dump dan salinan foto berhasil. Hasil mysqldump yang tidak diakhiri `-- Dump completed` dianggap gagal.
- Disimpan 30 backup terbaru; yang lebih lama dihapus. Hanya folder berpola nama backup yang dihitung dan dihapus.
- Password dikirim ke mysqldump/mysql lewat file opsi sementara (`--defaults-extra-file`), bukan argumen, lalu file itu dihapus. Pesan error mysqldump disensor bila memuat password.
- Restore: `npm run backup:restore -- backup\<nama> [--database=nama] [--foto=folder] [--timpa]`. Tanpa `--timpa`, database berisi tabel atau folder foto berisi file tidak disentuh. Dengan `--timpa`, isi lama dibackup otomatis dulu dan folder foto lama diganti nama `<folder>.sebelum-restore-<tanggal>`.

Tes: `tests/server/backup.test.ts` (nama bertanggal, simpan 30, dump + foto, dump gagal tanpa folder setengah jadi, password tidak lewat argumen, restore ke database baru, menolak tanpa `--timpa`, backup otomatis sebelum menimpa).

### 9.3 Perbaiki di Next.js: format kolom Harga Yuan

Menggantikan `parseDesimal` untuk kolom Harga Yuan di modal Buat Pesanan. Harga yang ditempel dari Taobao harus diterima:

- **Titik + 3 angka = ribuan** (`1.234` = 1234).
- **Titik + 1 atau 2 angka = desimal** (`12.5`, `12.50` = 12,5).
- **Koma = desimal** (`12,5` = 12,5).

```js
export const parseYuan = (raw) => {
  const s = String(raw ?? '').replace(/[\s¥]/g, '');
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d{1,2})?$/.test(s)) {
    return Number(s.replace(/\./g, '').replace(',', '.'));
  }
  if (/^\d+([.,]\d{1,2})?$/.test(s)) return Number(s.replace(',', '.'));
  return NaN;
};
```

| Input | Hasil | | Input | Hasil |
|---|---|---|---|---|
| `1.234` | 1234 | | `1.234,50` | 1234,5 |
| `12.5` | 12,5 | | `1.234.567` | 1234567 |
| `12.50` | 12,5 | | `1.234.567,50` | 1234567,5 |
| `12,5` | 12,5 | | `¥ 12` | 12 |
| `12,50` | 12,5 | | `¥12.50` | 12,5 |
| `1234` | 1234 | | `1234.567` | tidak valid |
| `1234,5` | 1234,5 | | `0.500` | tidak valid |
| `1234.5` | 1234,5 | | `1.2345` | tidak valid |
| `0,5` | 0,5 | | `1.234.50` | tidak valid |
| `0.5` | 0,5 | | `1,234.50` | tidak valid |
| kosong | tidak valid | | `1,2,3` | tidak valid |
| | | | `12,345` | tidak valid (§ 9.5) |

Bentuk yang tidak termasuk aturan di atas ditolak dengan pesan, tidak ditebak. Pesan: `Format harga salah, mis. 1.234 atau 12,5`.

Hal yang ikut berubah atau harus dijaga:
- **Fee % tetap `type="number"` dan dibaca dengan `Number()`, jangan memakai `parseYuan`.** Browser selalu memberi nilai kolom number dengan titik, jadi `12.125` akan terbaca 12125 oleh `parseYuan`.
- **Hitung / Pesan** tetap mengisi kolom dari angka katalog. Bentuk seperti `12.5` terbaca benar.
- **Draf** memakai `v: 2`. Draf `v: 1` tidak dipulihkan, karena isi `1.234` di draf lama artinya berbeda.
- **Bacaan di bawah kolom** tetap tampil saat input memakai pemisah (`= ¥ 1.234,00`), supaya pengguna bisa melihat cara angkanya terbaca.
- Form Katalog `harga_modal_yuan` tetap `type="number"` seperti sekarang.
- Server tetap menerima `harga_yuan` sebagai angka JSON. Rumus § 2.1 tidak berubah.

### 9.4 Perbaiki di Next.js: format kolom Ongkir

Menggantikan `parseRupiah`. Rupiah selalu bulat: titik hanya ribuan, koma hanya boleh sebagai akhiran `,0` atau `,00`.

```js
export const parseOngkir = (raw) => {
  const s = String(raw ?? '').replace(/\s|rp/gi, '');
  if (s === '') return 0;
  if (!/^(\d+|[1-9]\d{0,2}(\.\d{3})+)(,0{1,2})?$/.test(s)) return NaN;
  return Number(s.replace(/,0{1,2}$/, '').replace(/\./g, ''));
};
```

| Input | Hasil | | Input | Hasil |
|---|---|---|---|---|
| kosong | 0 | | `1.000.000` | 1000000 |
| `25000` | 25000 | | `25,5` | tidak valid |
| `25.000` | 25000 | | `1.50` | tidak valid |
| `Rp 25.000` | 25000 | | `25000.00` | tidak valid |
| `Rp 25.000,00` | 25000 | | `1,234` | tidak valid |
| `25000,00` | 25000 | | `-1` | tidak valid |

Bentuk yang tidak valid ditolak dengan pesan yang sudah ada: `Angka saja, mis. 25.000`.

### 9.5 Perbaiki di Next.js: Harga Yuan maksimal 2 desimal

- Browser: `parseYuan` sudah menolak lebih dari 2 desimal.
- Server: tolak `harga_yuan` dengan lebih dari 2 desimal, dengan pemeriksaan `Number(v.toFixed(2)) === v`. Jawaban 422 dengan kunci `items.{i}.harga_yuan`.
- Pesan server: `Harga Yuan maksimal 2 angka di belakang koma.`
- Tagihan dan nilai tersimpan selalu memakai angka yang sama.
- Fee % tidak termasuk keputusan ini dan tetap seperti Laravel.

### 9.6 Perbaiki di Next.js: keterangan draf penuh

Saat "Hitung / Pesan" dipakai pada draf berisi 50 barang tanpa baris kosong, barang tidak ditambahkan dan keterangannya: `Draf sudah berisi 50 barang. “{nama}” tidak ditambahkan.`

Keterangan `“{nama}” ditambahkan ke draf yang sedang dibuat.` hanya tampil bila barang benar-benar masuk.

### 9.7 Perbaiki di Next.js: escape kata kunci pencarian

`%`, `_`, dan garis miring terbalik pada kata kunci dicari sebagai karakter biasa. Query MySQL memakai `LIKE ? ESCAPE '\\'` dengan parameter hasil fungsi ini:

```js
export const escapeLike = (s) => s.replace(/[\\%_]/g, '\\$&');
```

Berlaku di semua pencarian dengan `q`: Tabel Pesanan (`kode`, data pelanggan, `nama_barang`), Pelanggan, `/customers/search`, Katalog, Kunjungan Pabrik, dan ekspor yang memakai filter sama. Pencarian biasa tidak berubah hasilnya.

### 9.8 Tes tambahan di versi Next.js

1. `parseYuan` memberi hasil sesuai seluruh tabel § 9.3.
2. Hitung / Pesan dengan harga berdesimal terbaca benar dan lolos validasi.
3. Fee `12.125` dari kolom number tetap terbaca 12,125.
4. Draf `v: 1` di `localStorage` tidak dipulihkan.
5. `parseOngkir` memberi hasil sesuai seluruh tabel § 9.4.
6. Server menolak `harga_yuan` 12,345 dengan 422 dan menerima 12,34.
7. Draf penuh menampilkan keterangan § 9.6 dan jumlah barang tetap 50.
8. Mencari `_` dan `%` hanya menemukan data yang benar-benar memuat karakter itu, di tiap halaman § 9.7.

### 9.9 Perbedaan yang disengaja: foto hanya setelah login

Diputuskan pemilik pada 11 November 2026. Di Laravel, foto katalog dan kunjungan pabrik bisa dibuka siapa pun yang tahu URL-nya (§ 7.4). Di versi Next.js:

- Foto katalog dan kunjungan pabrik disimpan di luar folder `public` dan hanya disajikan lewat route yang memeriksa sesi login. Tamu mendapat respons yang sama dengan halaman login lain (dialihkan ke `/login`).
- Admin dan tim sama-sama boleh membuka foto, sesuai hak akses halaman Katalog dan Kunjungan Pabrik.
- Invoice publik (`/invoice/{token}`) tetap bisa dibuka tanpa login. Bila suatu saat invoice menampilkan foto, hanya foto milik pesanan itu yang boleh disajikan, lewat URL yang terikat ke token invoice, bukan route foto umum. Saat ini invoice tidak menampilkan foto.

### 9.10 Perbedaan teknis: akun dan sesi di Better Auth

Perilaku untuk pengguna tetap sama. Yang berbeda hanya penyimpanannya:

| Bagian | Laravel | Next.js |
|---|---|---|
| `users.id` | BIGINT UNSIGNED | INT UNSIGNED (nilai id lama tetap sama saat migrasi data) |
| Hash password | `users.password` | `accounts.password` (baris `provider_id = credential`), tetap bcrypt dan menerima `$2y$` dari Laravel |
| Verifikasi email | `users.email_verified_at` | `users.email_verified` (boolean) |
| Sesi | Tabel `sessions` Laravel + `remember_token` | Tabel `sessions` Better Auth, ditambah kolom `remember_me` |
| "Ingat saya" | Tetap login lewat cookie `remember` walau sesi habis | Diputuskan pemilik 11 November 2026. **Dicentang:** login bertahan 30 hari dan diperpanjang selama dipakai (tetap login walau browser ditutup). **Tidak dicentang:** cookie sesi browser, jadi login berakhir saat browser ditutup, atau setelah 120 menit tanpa membuka halaman atau menyimpan apa pun. Tes: `tests/server/remember-me.test.ts` dan `tests/e2e/auth.spec.ts` |
| URL form | `POST /login`, `PATCH /profile`, `PUT /password`, `POST /users`, `PUT /users/{id}` | Server action di halaman yang sama (`/login`, `/profile`, `/users/create`, `/users/{id}/edit`). Pemeriksaan login dan role ada di dalam setiap action |
| Akun dinonaktifkan | Middleware mengeluarkan pada request berikutnya | Sama: `requireUser()` menghapus sesinya pada request berikutnya dan mengalihkan ke `/login?status=nonaktif` |

### 9.11 Tidak di-port: halaman konfirmasi password dan verifikasi email

Diputuskan pemilik pada 11 November 2026. Halaman bawaan Breeze ini tidak dipakai alur mana pun di aplikasi Laravel, jadi tidak dibuat di versi Next.js:

- Konfirmasi password: `GET` dan `POST /confirm-password`.
- Verifikasi email: `/verify-email`, `/verify-email/{id}/{hash}`, `POST /email/verification-notification`.

URL itu dijawab 404. Tes § 6.1 nomor 13 sampai 18 (halaman dan alur kedua fitur itu) tidak di-port. Tes nomor 21 tetap ada dalam bentuk lain: mengganti email di Profil menandai email belum terverifikasi, dan menyimpan tanpa mengganti email tidak mengubah statusnya.

### 9.12 Perbaiki di Next.js: kurs manual sampai 4 desimal

Diputuskan pemilik pada 11 November 2026. Di Laravel kolom kurs manual memakai `step="0.01"`, padahal isi awalnya kurs berlaku dari API yang 4 desimal (mis. `2710.0271`). Admin yang menekan Simpan tanpa mengubah angka ditolak browser.

- Kolom kurs manual (popover dan menu akun) memakai `step="0.0001"`. Kurs berlaku langsung bisa disimpan apa adanya.
- Server menerima sampai 4 desimal, sama dengan kolom `exchange_rates.rate` `decimal(12,4)`. Lebih dari 4 desimal ditolak dengan pesan `Kurs maksimal 4 angka di belakang koma.`
- Tampilan tetap 2 desimal (`¥1 = Rp 2.710,03`), termasuk toast `Kurs manual disimpan: ¥1 = Rp 2.710,03.`
- Batas Rp 500 sampai Rp 10.000 dan pesan lain tidak berubah.
- Tes: `tests/server/kurs.test.ts` (§ 9.12) dan `tests/e2e/kurs.spec.ts` (simpan tanpa diubah lewat popover dan menu HP).

### 9.13 Perbedaan teknis: rumus pesanan dihitung dengan Decimal

Diputuskan pemilik pada 11 November 2026 (aturan proyek: semua uang dihitung tanpa error pembulatan float). Rumus § 2.1 tidak berubah, tetapi dihitung dengan `decimal.js` yang tepat, di browser dan di server dengan fungsi yang sama (`src/lib/order/calc.ts`). Pembulatan setengah menjauhi nol seperti `round()` PHP. Ini menggantikan fungsi `bulatkanRupiah` dan `bulatkan2` di § 2.1.

- Pada 300.000 kombinasi acak (harga sampai ¥1.000.000, kurs 500 sampai 10.000, fee 0 sampai 100%), hasilnya sama dengan PHP di semua kombinasi.
- Contoh di § 2.1 (¥494.698,79, kurs 4648,2524, fee 52,37%) berbeda: nilai tepatnya Rp 3.503.725.047,4999959…, jadi Decimal memberi **Rp 3.503.725.047**. PHP memberi 048 karena membulatkan hasil float ke 15 digit lebih dulu. Hasil Decimal yang benar secara hitungan.
- Pesanan lama dari Laravel tidak dihitung ulang. Angka tersimpan dipakai apa adanya.
- Rumus profit ada di modul khusus server (`src/lib/order/profit.ts`), jadi tidak ikut terkirim ke browser.
- Tes: `tests/unit/order.test.ts`.

### 9.14 Perbedaan teknis: Buat Pesanan lewat server action

Perilaku untuk pengguna sama. Yang berbeda hanya jalurnya:

| Bagian | Laravel | Next.js |
|---|---|---|
| Simpan pesanan | `POST /orders` JSON | Server action `createOrder` di `src/app/(app)/orders/actions.ts`. Hasilnya membawa `status` 201, 401, 403, 409, 422, atau 500 dengan isi yang sama dengan § 3.1. Login diperiksa di dalam action. |
| Pencarian CRM | `GET /customers/search` | Sama (route handler), tamu 401 |
| Batas waktu 20 detik | axios `timeout` | Browser berhenti menunggu setelah 20 detik dan menampilkan pesan timeout. Jawaban yang datang sesudahnya diabaikan. |
| Pesan server tidak terjangkau | `… Pastikan Laragon (Apache & MySQL) menyala …` | `Tidak bisa menghubungi server. Pastikan server aplikasi dan MySQL (Laragon) menyala, lalu tekan Simpan lagi.` (disesuaikan, § 8.5) |
| Fokus di modal | Latar `inert` | Latar `inert`, dan Tab dari kontrol terakhir kembali ke kontrol pertama (Shift+Tab sebaliknya), jadi fokus tidak keluar ke bilah browser |
| Nomor WA baru yang sama disimpan dua orang bersamaan | Pesanan kedua gagal 500 | Keduanya tersimpan dan masuk ke satu pelanggan |
| Tanggal pesanan di server | Aturan `date` Laravel | Hanya `YYYY-MM-DD` yang sah, sesuai isian modal (§ 0.3) |
| Membuka modal dari halaman lain | `$dispatch('open-order-modal', {…})` | `openOrderModal({ nama_barang, harga_yuan })` dari `src/components/orders/open-order-modal.ts` (event `open-order-modal` yang sama) |

Tes tambahan di versi Next.js untuk modal: kode tetap berurutan saat 5 pesanan disimpan bersamaan, timeout 20 detik, offline, klik ganda hanya menyimpan 1 pesanan, jawaban CRM lama tidak menimpa yang baru, dan kurs berubah lalu simpan ulang berhasil (`tests/server/orders.test.ts`, `tests/e2e/order-modal.spec.ts`).

### 9.15 Perbedaan teknis: Tabel Pesanan, popup Bayar/Kirim, invoice, dan ekspor

Perilaku untuk pengguna sama dengan Laravel. Yang berbeda hanya jalurnya:

| Bagian | Laravel | Next.js |
|---|---|---|
| Popup Bayar dan Status Kirim | `PATCH /orders/{id}/payment` dan `/shipping`, lalu `back()` dengan flash `status` dan `highlight` | Server action `updatePayment` dan `updateShipping` di `src/app/(app)/orders/actions.ts`. Hasilnya membawa `status` 200, 401, 403, 404, 422, atau 500. Berhasil: popup tertutup, toast tampil, data halaman dimuat ulang di tempat (tetap di Dashboard, Tabel Pesanan, atau Detail), dan baris yang diubah berkedip sekali. Gagal validasi: popup tetap terbuka dengan isian terakhir dan pesan per kolom. Login diperiksa di dalam action |
| Data popup (§ 4.1) | Sembilan kolom + `payment_url` dan `shipping_url` | Sembilan kolom yang sama, tanpa dua URL (tidak diperlukan server action). Uang dikirim sebagai teks |
| Nominal DP desimal | Dibulatkan MySQL ke 2 desimal | Dibulatkan ke 2 desimal di server sebelum disimpan (hasil sama) |
| Filter tidak sah (`status_bayar=GRATIS`, `q` > 100 karakter) | `validate()` kembali ke halaman sebelumnya | Dialihkan ke `/orders` atau `/customers` tanpa filter. Ekspor sama |
| Link invoice lama `/invoice/{id}?signature=` | Middleware `signed` dengan `APP_KEY` | Diperiksa di `src/proxy.ts`: HMAC-SHA256 URL lengkap dengan kunci teks dari env `LARAVEL_APP_KEY` (isi persis `APP_KEY` Laravel, termasuk awalan `base64:`), termasuk `expires`. Tanpa env itu semua link lama 404. Header `Location` pengalihan 301 ditulis relatif (`/invoice/{token}`) oleh Next.js; browser membukanya ke alamat yang sama. **Diputuskan pemilik 11 November 2026: `LARAVEL_APP_KEY` dibiarkan kosong**, karena link lama memakai alamat `jastip-china.test` yang memang tidak bisa dibuka pelanggan. Kodenya tetap ada bila suatu saat dibutuhkan |
| Link invoice bertoken dari Laravel | `/invoice/{token}` | Tetap jalan setelah migrasi data (langkah 9): skrip migrasi wajib menyalin `orders.invoice_token` apa adanya (§ 5.2). Token lama tidak dibuat ulang, jadi link WA baru sama dengan yang sudah terkirim. Tes: `tests/server/order-detail-invoice.test.ts` (token buatan Laravel, tanpa `LARAVEL_APP_KEY`) |
| Batas 60 permintaan per menit per IP | Middleware `throttle:60,1` | Di `src/proxy.ts`, hitungan di tabel `cache`. Lewat batas dijawab 429 "Terlalu Banyak Percobaan" |
| Tombol Ekspor Excel | Maatwebsite Excel | ExcelJS di route handler `/export/pesanan` dan `/export/pelanggan`. Kolom, urutan, format angka, dan nama file sama. Rekap keuangan dibuat di langkah 6 |
| Fokus popup | Latar diblok overlay | Latar `inert`, Tab berputar di dalam popup, Escape menutup, fokus kembali ke tombol pemicu |

Tes: `tests/server/order-table.test.ts`, `tests/server/order-detail-invoice.test.ts`, `tests/unit/order-view.test.ts`, `tests/e2e/orders.spec.ts`. Tanda tangan link lama diuji dengan URL yang dibuat oleh aplikasi Laravel sendiri (`URL::signedRoute` dan `temporarySignedRoute`) memakai kunci uji palsu. Keamanan khusus Next.js (§ 4.1) diuji dengan akun tim: HTML berisi payload RSC awal, payload RSC saat berpindah halaman, respons server action, `/customers/search`, dan file ekspor tidak memuat kata profit atau laba maupun angka profitnya.

### 9.16 Perbedaan teknis dan fitur baru: Katalog, Kunjungan Pabrik, dan foto

Perilaku untuk pengguna sama dengan Laravel (§ 1.2, § 3.6, § 7.4), kecuali dua hal yang ditandai **fitur baru**.

| Bagian | Laravel | Next.js |
|---|---|---|
| Simpan, ubah, hapus | Form `POST`/`PUT`/`DELETE` ke `/catalog` dan `/factory-visits`, lalu redirect dengan flash | Server action di `src/app/(app)/catalog/actions.ts` dan `src/app/(app)/factory-visits/actions.ts`, dipanggil dengan `FormData` (isian + foto + `hapus_foto`). Baris pertama setiap action `await requireUser()`. Berhasil: redirect ke daftar dengan toast § 8.6. Gagal validasi: form tetap dengan isian terakhir dan pesan per kolom |
| Validasi | `CatalogItemRequest`, `FactoryVisitRequest` | `src/lib/validation/catalog.ts`, aturan dan pesan sama, dipakai di form (React Hook Form + Zod) dan di server. `exists:users,id` untuk PIC diperiksa di server |
| Tanggal visit | Aturan `date` + `before_or_equal:today` | Hanya `YYYY-MM-DD` (isian `type="date"`), "hari ini" menurut Asia/Jakarta |
| Penyimpanan foto | Disk `public` (`storage/app/public/{katalog,pabrik}`), URL `/storage/...` publik | Folder `UPLOAD_DIR` (bawaan `storage/uploads`, di luar `public`, tidak masuk git), path relatif tetap `katalog/{nama}` dan `pabrik/{nama}`. Disajikan oleh route `/storage/{folder}/{file}` yang memanggil `requireUser()` (§ 9.9): tamu dialihkan ke `/login`, path tidak sah atau file tidak ada 404, `X-Content-Type-Options: nosniff`, `Cache-Control: private` |
| Pemeriksaan file | Aturan `image`, `mimes`, `max:2048` (berdasarkan isi file) | Jenis file dibaca dari tanda tangan byte di awal file, bukan nama atau tipe kiriman browser. Pesan dan urutannya sama: bukan gambar → `File harus berupa gambar.`, gambar selain JPG/PNG/WEBP → `Foto harus berformat JPG, PNG, atau WEBP.`, lebih dari 2 MB → `Ukuran foto maksimal 2 MB.` File yang tanda tangannya cocok tetapi isinya rusak juga ditolak sebagai bukan gambar. Input file yang tidak dipilih (0 byte) dianggap tidak ada foto |
| **Fitur baru: metadata foto dibuang** | Foto disimpan apa adanya, termasuk EXIF (lokasi GPS, merek kamera) | Diputuskan pemilik 11 November 2026. Setiap foto upload disimpan ulang lewat `sharp`, jadi EXIF (termasuk GPS), XMP, IPTC, dan komentar terbuang. Arah foto dari EXIF diterapkan lebih dulu supaya foto HP tidak terbalik. Format tetap (JPG tetap JPG kualitas 90, PNG tetap PNG, WEBP tetap WEBP kualitas 90). `sharp` menjadi dependency langsung (sebelumnya sudah ikut terpasang lewat Next.js) |
| **Fitur baru: foto lama saat migrasi data** | Foto di `storage/app/public/{katalog,pabrik}` masih membawa EXIF | Diputuskan pemilik 12 November 2026. Skrip migrasi data (langkah 9) menyalin foto lama ke `UPLOAD_DIR` lalu membersihkan **salinannya** dengan cara yang sama (EXIF termasuk GPS dibuang, arah foto diterapkan, format tetap). Foto asli di folder Laravel **tidak boleh diubah, dipindah, atau dihapus**: skrip hanya membacanya. Path relatif di kolom `foto` tetap sama, jadi baris katalog dan kunjungan tidak perlu diubah. Foto yang gagal dibaca dilaporkan, tidak disalin mentah |
| Ukuran kiriman | `upload_max_filesize` PHP | `experimental.serverActions.bodySizeLimit` 10 MB di `next.config.ts`, supaya foto 2 sampai 10 MB tetap sampai ke server dan mendapat pesan ukuran yang sama. Di atas itu, kiriman ditolak sebelum sampai ke action dan browser menampilkan pesan yang sama |
| Nama file | `store()`: 40 karakter acak + ekstensi dari isi | Sama: 40 karakter acak (`Str::random` setara) + `jpg`, `png`, atau `webp` dari isi file |
| Ganti dan hapus foto | Simpan baru, hapus lama, lalu ubah baris | Simpan baru, ubah baris, lalu hapus lama. Bila menyimpan baris gagal, foto baru ikut dibuang dan foto lama tetap |
| Filter tidak sah | `validate()` kembali ke halaman sebelumnya | Dialihkan ke `/catalog` atau `/factory-visits` tanpa filter. Ekspor kunjungan sama |
| Ekspor kunjungan | Maatwebsite Excel | ExcelJS di route handler `/export/kunjungan-pabrik`, kolom dan urutan sama dengan § 7.3 |

Tes: `tests/server/catalog-factory.test.ts` (§ 6.13, § 6.14, § 6.15 no. 3, 4, 7, § 6.12 no. 4 dan 7, EXIF/GPS terbuang, arah foto, foto tanpa login, path tidak sah) dan `tests/e2e/catalog-factory.spec.ts` (kartu lengkap, Hitung / Pesan, tombol hapus foto + Urungkan, ganti foto, validasi, pil, ekspor membawa filter, konfirmasi hapus, tampilan HP, foto tanpa login dialihkan ke `/login`).

### 9.17 Perbaiki di Next.js: tabel invoice di HP dan nama pelanggan panjang

Diputuskan pemilik pada 11 November 2026.

- **Invoice publik di HP (< 640px):** tabel barang tidak boleh terpotong atau digeser di dalam kartu. Kolom Harga, Qty, dan Ongkir pindah ke baris kecil di bawah nama barang (`Rp 220.000 × 2, Ongkir Rp 15.000`), jadi tabel tinggal dua kolom (Barang, Subtotal) dan Subtotal selalu terlihat. Nama barang panjang patah baris. Mulai 640px tetap lima kolom seperti Laravel. Berlaku juga untuk kartu invoice di Detail Pesanan.
- **Nama pelanggan di Tabel Pesanan:** boleh turun paling banyak 2 baris (sebelumnya terpotong 1 baris). Bila masih terpotong, nama lengkap tampil sebagai tooltip saat disorot atau difokus. Nama yang terpotong bisa difokus dengan Tab, Escape menyembunyikan tooltip, dan pembaca layar selalu membaca nama lengkap. Nama yang tidak terpotong tidak mendapat tooltip dan tidak masuk urutan Tab.
- Tes: `tests/e2e/catalog-factory.spec.ts` ("Perbaikan langkah 4").

### 9.18 Perbedaan teknis dan fitur baru: Dashboard, grafik, dan ekspor

Angka, teks, warna, dan tata letak sama dengan Laravel (§ 1.2, § 2.3, § 7.3, § 7.9, § 8.3), kecuali yang ditandai **fitur baru** atau **perbaiki**. Diputuskan pemilik 12 November 2026.

| Bagian | Laravel | Next.js |
|---|---|---|
| Angka Dashboard dan rekap | `DashboardStats` (float PHP) | `src/lib/dashboard.ts` dengan Decimal, pembulatan sama (§ 9.13). Profit dan data grafik bulanan hanya dihitung bila pengguna admin. Untuk tim, ongkir dan kurs pesanan bahkan tidak dibaca, dan kunci `profit` tidak ada di data halaman maupun payload RSC |
| Grafik dan donut | Alpine `chart('combo')` dengan Chart.js | Chart.js lewat react-chartjs-2. Kode grafik dimuat terpisah setelah halaman tampil (skeleton seukuran grafik selama dimuat), jadi kode grafik Omset vs Profit hanya diunduh browser admin. Gagal diunduh: pesan § 8.3 dan tombol Muat ulang yang mencoba lagi tanpa memuat ulang halaman |
| **Perbaiki:** label bulan grafik di HP | Label `Nov 2026` dilewati otomatis bila tidak muat (di HP hanya 2 dari 6 bulan terlihat) | Bila lebar grafik di bawah 560px, sumbu memakai nama bulan saja (`Nov`), jadi keenam bulan terlihat. Tahun tetap ada di tooltip dan `aria-label` |
| **Perbaiki:** legenda donut di 1024–1535px | Donut 160px di kolom 1/3, nama status terpotong (`Bel…`, `Dib…`) | Pada lebar itu donut 128px dan jarak legenda dirapatkan, jadi nama status utuh. HP tetap 128px, mulai 1536px tetap 160px |
| Tim membuka `/export/rekap-keuangan` | Halaman 403 Laravel | Route handler memeriksa login lalu role sebelum membaca data apa pun, dan menjawab 403 dengan halaman berisi `Anda tidak memiliki akses ke halaman ini.` (`src/lib/forbidden-response.ts`). Tamu dialihkan ke `/login` |
| Rekap Keuangan | Maatwebsite Excel, dua sheet | ExcelJS di `src/lib/rekap-keuangan.ts`. Sheet, kolom, urutan, baris TOTAL tebal, baris kosong, dan baris Keterangan (digabung, wrap, miring, tinggi 48) sama dengan § 7.3. Uang ditulis sebagai sel angka berformat `#,##0` (Rupiah) dan `#,##0.00` (Yuan, kurs), tanggal sebagai teks `yyyy-mm-dd`, label bulan `Nov 2026` |
| **Fitur baru: perlindungan Excel injection** | Tidak dijamin | Diputuskan pemilik 12 November 2026. Di semua file ekspor (pesanan, pelanggan, kunjungan pabrik, rekap keuangan) isian pengguna selalu ditulis sebagai sel bertipe **teks** apa adanya, tanpa awalan tambahan. Hanya angka yang menjadi sel angka, dan tidak ada nilai yang ditulis sebagai rumus, jadi teks yang diawali `=`, `+`, `-`, `@`, tab, atau CR (mis. `=1+1`, `- warna merah`) tampil persis dan tidak pernah dijalankan saat file `.xlsx` dibuka. Format sel uang tetap `#,##0` / `#,##0.00` dengan mata uang di judul kolom (keputusan pemilik). Tes memeriksa isi XML setiap sheet: tidak ada satu pun elemen rumus |

Count-up angka kartu, kemunculan bertahap, dan splash (§ 7.8, § 6.16 no. 2, 3, 10) dikerjakan pada langkah 7 urutan pengerjaan.

Tes: `tests/server/dashboard-export.test.ts` (§ 6.10 no. 1–9, § 6.12 no. 5–7, § 0.2 no. 10, Excel injection, tim tanpa profit), `tests/server/route-guard.test.ts`, dan `tests/e2e/dashboard.spec.ts` (angka kartu data contoh, tata letak admin dan tim, kartu sebaris sama tinggi, legenda donut, Pesanan Terbaru + Bayar tetap di Dashboard, HTML dan payload RSC tim bersih dari profit, 403 rekap untuk tim, unduhan rekap, HP, grafik gagal + Muat ulang).

---

### 9.19 Perbedaan teknis: loading, gerak, dan kesetaraan tampilan dengan Laravel

Perilaku untuk pengguna sama dengan § 7.8. Yang berbeda hanya jalurnya, ditambah catatan perbandingan tampilan berdampingan dengan aplikasi Laravel (12 November 2026, 1440px dan 390px).

| Bagian | Laravel | Next.js |
|---|---|---|
| Progress bar | `loading.js` mendengar klik dan submit | `src/components/layout/nav-progress.tsx` di layout root (login dan aplikasi). Klik didengar di fase capture karena `Link` Next.js selalu memanggil `preventDefault()`. Selesai saat URL berubah. Untuk form server action, selesai saat tombol simpannya berhenti memuat. Lebih dari 10 detik tanpa hasil: berhenti sendiri |
| Skeleton tabel | `[data-muat-tabel]` + `aria-busy` | Sama (`TableSkeleton`), di Tabel Pesanan dan Basis Data Pelanggan |
| Splash | Flash `splash` dari login + skrip di layout | Login yang menuju Dashboard memasang cookie sekali pakai `jc-splash` (60 detik). Dashboard merender splash hanya bila cookie ada, lalu browser menghapusnya. Sekali per sesi browser lewat `sessionStorage` `jc-splash`. Dijalankan skrip sebaris (muat penuh) dan `useLayoutEffect` (navigasi dari login), keputusannya sama |
| Count-up | Alpine `x-countup`, `aria-label` sementara | `src/components/ui/count-up.tsx`: nilai akhir server selalu ada di teks `sr-only`, yang bergerak hanya salinan `aria-hidden` |
| Kemunculan bertahap | Skrip di Dashboard + `data-reveal` | `RevealOnce` (skrip sebaris + `useLayoutEffect`), 8 blok admin, 6 blok tim |
| Kurangi gerak | CSS global + cek di JavaScript | Sama. Count-up dan animasi grafik dicek di JavaScript, sisanya dimatikan CSS global; toast tetap muncul |

Perbedaan tampilan yang ditemukan saat perbandingan dan sudah disamakan dengan Laravel:
- **Kartu statistik ≥ 640px:** ikon di kiri label/angka (§ 7.9). Aturannya sekarang di luar `@layer` CSS, seperti `.gaya-v2` Laravel, supaya tidak kalah oleh kelas utilitas.
- **Tinggi baris teks:** di Tailwind v3 `sm:text-4xl` ikut mengubah line-height, di v4 tidak. Judul login dan label kartu statistik disamakan secara eksplisit.
- **Dropdown, checkbox, radio:** Laravel memakai plugin `@tailwindcss/forms` (panah chevron, kotak 16px, terpilih berry). Gayanya ditiru di `globals.css`.
- **Tabel:** kepala kolom tebal (bawaan browser di Laravel), kolom pertama dan terakhir menjorok 20px mulai 640px, tabel mini Rincian Internal berpita blush, kolom link invoice berlatar putih.
- **Jarak:** form Tambah/Ubah (Katalog, Kunjungan Pabrik, Pengguna) 16px lebih turun dan kartu Tabel Pesanan 20px lebih turun, sama dengan Laravel (berasal dari elemen tersembunyi yang dihitung `space-y`).
- Tautan "Buka basis data" berwarna berry seperti Laravel (kontras 4,6:1).

Yang sengaja tetap berbeda: label bulan Agustus `Agu` (§ 0.3) walau Laravel menampilkan `Agt` dari locale Carbon; legenda donut 1024–1535px (§ 9.18); invoice HP dan nama pelanggan 2 baris (§ 9.17).

Perbaikan aksesibilitas dari audit: tombol Salin link invoice 44×44px di HP; kolom Email dan Password login ditandai `required` seperti Laravel.

Tes: `tests/server/loading-motion.test.ts` (§ 6.16 no. 2, 3, 10) dan `tests/e2e/motion.spec.ts` (§ 6.16 no. 1–5 dan 10, progress bar dan skeleton tabel saat navigasi lambat, navigasi cepat tanpa bar, splash sekali per sesi, token gerak, tekan tombol, dan seluruh perilaku kurangi gerak). § 6.16 no. 6–9 sudah diuji di `tests/e2e/orders.spec.ts`, `tests/e2e/kurs.spec.ts`, dan tes profil.

### 9.20 Perbedaan teknis: pengamanan khusus Next.js (langkah 8)

Hasil uji keamanan langkah 8 (12 November 2026) sebagai tamu, tim, dan admin. Perilaku untuk pengguna sama dengan Laravel; yang berubah hanya cara mencapainya di Next.js.

| Bagian | Laravel | Next.js |
|---|---|---|
| IP klien (batas login 5×/menit, invoice 60×/menit) | `REMOTE_ADDR`, tanpa TrustProxies | `next start` mempercayai `X-Forwarded-For` kiriman klien, jadi batas bisa dilewati. Server produksi sekarang `server.mjs` (`npm start`): semua header penerusan kiriman klien (`X-Forwarded-*`, `X-Real-IP`, `Forwarded`) dibuang dan `X-Forwarded-For` diisi alamat soket. `jalankan.bat` (langkah 9) wajib memakai `node server.mjs`, bukan `next start` |
| Header keamanan | Tidak ada | Semua respons: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`, `Referrer-Policy: strict-origin-when-cross-origin` (`no-referrer` untuk `/invoice/*`), `Permissions-Policy`, tanpa `X-Powered-By` |
| Tujuan setelah login (`next`) | `intended()` | Diurai dengan parser URL seperti browser; `//`, `/\`, karakter kontrol (tab, baris baru), dan skema lain kembali ke `/dashboard` |
| Pengalihan Keluar dan `/login` saat sudah masuk | Mengikuti host yang dibuka | `request.url` Next.js memakai nama host server, jadi Keluar memakai `Location: /` relatif dan proxy memakai host dari permintaan (§ 7.6) |
| Validasi argumen server action | Form Request | Semua input lewat skema Zod di server, termasuk popup Bayar/Kirim (`paymentSchema`, `shippingSchema`: kolom lain dibuang) dan form Katalog/Kunjungan (skema yang sama dengan form browser). Id berbentuk aneh (objek, `"1 OR 1=1"`, NaN) dijawab 404, bukan 500 |
| Daftar server action | Route | 15 action; setiap action selain `login` memeriksa login (dan role untuk kurs manual dan kelola pengguna) di baris pertama. Tes gagal bila ada action baru yang belum ditinjau |
| Error server | Halaman 500 | Respons hanya berisi kode `digest`; pesan dan stack hanya di log server |
| Dependensi | — | `npm audit --omit=dev`: 0 kerentanan (override `uuid@11.1.1` untuk `exceljs`). Sisa 7 temuan moderate hanya di alat dev (ESLint), tidak ikut ke server |

Tes: `tests/server/security.test.ts` dan `tests/e2e/security.spec.ts` (server action dipanggil langsung dengan id dari build, URL langsung dan parameter palsu, `x-middleware-subrequest`, Better Auth API tertutup, open redirect, `X-Forwarded-For` palsu untuk login dan invoice, path traversal foto, file proyek, invoice 404 seragam, header keamanan, cookie sesi `HttpOnly` + `SameSite=Lax`, error tanpa stack).

### 9.21 Perbedaan teknis dan fitur baru: jalankan.bat, Tailscale, dan migrasi data (langkah 9)

| Bagian | Laravel | Next.js |
|---|---|---|
| Server | Apache Laragon (`jastip-china.test`) + `php artisan serve --host=<IP Tailscale> --port=8000` untuk tim | Satu server `node server.mjs` yang mendengarkan di `127.0.0.1`, `::1`, dan IP Tailscale sekaligus (tidak pernah `0.0.0.0`). Port **8000** sejak pindah 12 November 2026 (selama uji coba berdampingan 8001; docs/PERPINDAHAN.md). `jalankan.bat` Laravel tidak lagi menyalakan server tim |
| `jalankan.bat` | Cek web, cek database, hapus `public/hot`, cek build, Tailscale, ambil kurs, server tim di jendela terpisah, buka browser, scheduler di jendela utama | Cek Node, dependency, `.env`, database (`prisma migrate status`, pesan Prisma ditampilkan bila gagal), build otomatis bila `.next/BUILD_ID` belum ada atau kode lebih baru (`scripts/perlu-build.mjs`), Tailscale (`tailscale ip -4`, harus diawali `100.`), ambil kurs, scheduler di jendela terpisah (tidak dinyalakan dua kali), buka browser setelah server siap, server di jendela utama. Bila server sudah berjalan, hanya membuka browser. `jalankan.bat cek` hanya memeriksa |
| Firewall | `firewall-tailscale.ps1` port 8000 | Skrip yang sama, bawaan port 8000. Nama aturan sama dengan Laravel, jadi menjalankannya mengganti aturan port 8000 lama. Aturan port 8001 sisa uji coba dihapus dengan `-Port 8001 -Hapus` |
| Bila Tailscale mati | Jalan lokal + pesan | Sama |

**Migrasi data** (`npm run migrasi:laravel`, `scripts/migrasi/laravel.ts`):
- Database Laravel dibuka dengan koneksi `READ ONLY` (MySQL menolak semua tulisan) dalam satu snapshot; `CHECKSUM TABLE` sumber dibandingkan sebelum dan sesudah. Folder foto Laravel hanya dibaca.
- `--dry-run`: hanya laporan. Migrasi sungguhan wajib menyebut `--tujuan=<database>`.
- Disalin apa adanya: semua id, `kode`, `invoice_token`, `kurs_snapshot`, total (tidak dihitung ulang), tanggal dan waktu (dibaca sebagai teks dalam UTC), status, riwayat kurs, pengguna, PIC kunjungan. Hash password `$2y$` disalin ke `accounts` (`provider_id = credential`), jadi password lama tetap bisa dipakai. `email_verified_at` menjadi `email_verified`. `created_at`/`updated_at` pengguna yang kosong diisi dari kolom lain atau waktu migrasi pertama.
- Data demo tidak dipindahkan, dengan aturan yang sama dengan `demo:clear` (`nama LIKE 'Demo %'`, beserta pesanan dan barangnya). Jumlahnya tampil di laporan.
- Tidak dipindahkan: `sessions` (semua login ulang), `cache`, antrian Laravel, `password_reset_tokens`, `migrations`.
- Aman dijalankan ulang: dicocokkan per id; baris sama dilewati, yang berubah diperbarui, semua dalam satu transaksi. Database tujuan yang belum pernah dimigrasi harus kosong; baris yang bukan dari Laravel (mis. akun seeder) membuat migrasi ditolak tanpa menulis apa pun. Penandanya baris `migrasi-laravel` di tabel `cache`.
- `AUTO_INCREMENT` tujuan disamakan dengan Laravel, jadi pesanan baru melanjutkan nomor Laravel dan kode JST-CN pesanan demo tidak dipakai ulang.
- Foto disalin dengan nama yang sama lalu disimpan ulang tanpa EXIF/GPS/XMP (pembersih yang sama dengan upload, `src/lib/photo-clean.ts`). File tujuan yang sudah ada tidak ditimpa.
- Laporan verifikasi membandingkan Laravel di luar demo dengan Next.js: jumlah baris per tabel, checksum isi tiap tabel, Σ total_tagihan, Σ total_modal_yuan, Σ profit (dihitung MySQL dengan desimal), Σ nominal DP, dan jumlah per status bayar dan status kirim.

Tes: `tests/server/migrasi-laravel.test.ts` (sumber tiruan berstruktur Laravel: dry-run tidak menulis, nilai disalin persis, demo tidak ikut, login dengan password lama, akun nonaktif tetap ditolak, dijalankan ulang tidak dobel, verifikasi sama, sumber tidak berubah dan koneksi menolak tulisan, foto tanpa EXIF, menolak tujuan berisi data lain, nomor pesanan melanjutkan Laravel).

---

## 10. Kandidat fitur setelah port

**Jangan dikerjakan saat porting.** Daftar ini hanya catatan untuk dipertimbangkan setelah versi Next.js selesai.

| Kandidat | Asal | Masalah yang diselesaikan |
|---|---|---|
| Ubah dan hapus pesanan | § 0.2 no. 13 | Salah input saat ini harus dibatalkan lalu dibuat ulang. **Sudah dikerjakan: § 11.2, § 11.3.** |
| Ubah dan hapus pelanggan | § 0.2 no. 13 | Nama atau nomor WA pelanggan yang tersimpan salah tidak bisa dibetulkan dari aplikasi. **Sudah dikerjakan: § 11.1, § 11.5.** |

---

## 11. Fitur baru setelah port

Dikerjakan 12 November 2026 atas permintaan pemilik, dari kandidat § 10 (asal § 0.2 no. 13). **Bukan perilaku Laravel.** Aplikasi Laravel tidak diubah dan tidak punya fitur ini, jadi data yang dipindahkan dari Laravel (langkah 9) mulai dengan semua pesanan tidak terhapus, semua pelanggan aktif, dan versi 0.

Struktur baru (migrasi `20261112092117_pesanan_edit_hapus_arsip_pelanggan`):

| Tabel | Kolom | Kegunaan |
|---|---|---|
| `orders` | `updated_by` | Pengguna yang terakhir mengubah (edit, Bayar, Status Kirim, pulihkan) |
| `orders` | `deleted_at`, `deleted_by` | Soft delete (§ 11.3) |
| `orders` | `version` | Naik setiap kali pesanan diubah; mencegah tabrakan edit (§ 11.2) |
| `customers` | `archived_at` | Pelanggan diarsipkan (§ 11.5) |

Index baru: `orders(deleted_at, tanggal, id)`, `orders(deleted_at, status_bayar, status_kirim)`, `orders(customer_id, deleted_at)`, `orders(updated_by)`, `orders(deleted_by)`, `customers(archived_at, nama)`. Index lama tetap: status bayar, status kirim, tanggal, customer, `customers.whatsapp` (unik), `orders.kode` (unik).

### 11.1 Edit pelanggan

- Dari Daftar Pelanggan (ikon pensil di baris) dan dari kartu Pelanggan di Detail Pesanan (tombol "Edit pelanggan"). Admin dan tim.
- Kolom: nama (wajib, maks. 255), nomor WA (wajib, dinormalisasi ke 628…, aturan sama dengan Buat Pesanan), alamat (maks. 1000), catatan (maks. 2000). Kolom lain yang dikirim dibuang.
- Nomor WA tetap unik: nomor milik pelanggan lain ditolak dengan pesan "Nomor WhatsApp ini sudah dipakai pelanggan lain: {nama}." Nomornya sendiri dalam format lain boleh.
- Berlaku untuk semua pesanan pelanggan itu, karena pesanan menunjuk pelanggan dan tidak menyalin datanya.

### 11.2 Edit pesanan

- Tombol "Edit" di menu ⋯ Tabel Pesanan dan di Detail Pesanan. Admin dan tim.
- Memakai modal Buat Pesanan yang sama (instance kedua, `mode="edit"`), jadi semua validasi, saringan ketikan, batas, dan pesan galat sama. Draf Buat Pesanan di localStorage tidak pernah tertimpa; menutup modal edit membuang perubahan yang belum disimpan.
- Bisa mengganti pelanggan (Pelanggan Lama atau Pelanggan Baru; nomor WA yang sudah terdaftar memakai pelanggan itu), tanggal, catatan, dan barang.
- Barang dan harga hanya boleh diubah selama status bayar **Belum Lunas** atau **DP**. Lunas, Dibatalkan, Refunded: kolom barang hanya-baca, tombol Tambah Barang dan hapus barang hilang, dengan keterangan "Barang dan harga terkunci karena status bayar {status}. Pelanggan, tanggal, dan catatan tetap bisa diubah." Server menolak (422) barang yang berbeda dari yang tersimpan.
- **DP:** total baru harus lebih besar dari nominal DP. Di modal tombol Simpan terkunci dengan pesan; server menolak 422.
- `kurs_snapshot` tidak berubah. Total dan harga per barang dihitung ulang di server dengan kurs pesanan, bukan kurs header; kurs yang dikirim browser diabaikan. Kode pesanan dan `invoice_token` tidak berubah.
- `updated_by` dan `updated_at` disimpan. Detail Pesanan menampilkan "Terakhir diubah: oleh {nama}, {tanggal jam} WIB" bila pernah diubah.
- **Tabrakan:** modal membawa nomor versi saat dibuka. Bila pesanan sudah diubah sejak itu (edit, Bayar, Status Kirim, hapus, pulihkan oleh siapa pun), simpan ditolak 409 "Pesanan ini baru saja diubah, muat ulang dulu." Pemeriksaan versi ada di dalam UPDATE (`WHERE version = …`), jadi dua simpan bersamaan tidak bisa sama-sama lolos.
- Data modal edit dan jawaban simpan tidak memuat profit, modal Rupiah, atau token, untuk admin juga (§ 4.1).

### 11.3 Hapus pesanan (khusus admin)

- Tombol "Hapus" di menu ⋯ (dipisah garis, merah) dan di Detail Pesanan, hanya dirender untuk admin. Server action memeriksa role sendiri (`adminGuard()`): tim dijawab 403 dan data tidak berubah.
- Dialog meminta mengetik kode pesanan; tombol "Hapus Pesanan" terkunci sampai cocok, dan server memeriksa ulang. Untuk pesanan yang belum Dibatalkan/Refunded, dialog menyarankan status **Dibatalkan** lewat tombol Bayar, karena hapus hanya untuk salah input atau dobel.
- **Soft delete:** pesanan hilang dari Tabel Pesanan (semua tab), pencarian, Dashboard (kartu, grafik, donut, 5 terbaru), badge sidebar dan lonceng, kartu ringkasan Pesanan dan Pelanggan, ekspor pesanan, Rekap Keuangan, serta jumlah pesanan dan total belanja pelanggan. Link invoice (bertoken dan link lama bertanda tangan) dan Detail Pesanan menjawab 404; popup Bayar/Kirim menjawab 404.
- Halaman **Terhapus** (`/orders/terhapus`, tautan "Terhapus" di Tabel Pesanan, khusus admin; tim 403): kode, pelanggan, tagihan, status, waktu dan siapa yang menghapus, tombol **Pulihkan**. Pesanan yang dipulihkan kembali seperti semula dengan kode dan link invoice yang sama.
- Kode pesanan tidak pernah dipakai ulang: baris pesanan tetap ada, dan kode berasal dari id auto increment.
- Pelanggan yang punya pesanan terhapus tetap dianggap punya riwayat (tidak bisa dihapus permanen, § 11.5).

### 11.4 Pesanan selesai

Diubah 12 November 2026 atas permintaan pemilik: tab Berjalan/Selesai/Semua diganti pilihan di dropdown status kirim.

- Pesanan selesai = status bayar **Lunas** dan status kirim **Selesai**.
- Dropdown status kirim Tabel Pesanan (parameter `status_kirim`):

| Pilihan | Nilai URL | Isi tabel |
|---|---|---|
| **Belum selesai ({n})** (bawaan) | kosong | Semua pesanan kecuali Lunas + Selesai |
| **Semua ({n})** | `semua` | Semua pesanan |
| **Selesai ({n})** | `selesai` | Hanya Lunas + Selesai |
| *kelompok "Status kirim":* Menunggu Pembelian … Selesai | kode status | Semua pesanan dengan status kirim itu, termasuk yang sudah selesai |

- Jumlah di tiga pilihan teratas mengikuti kata kunci dan status bayar, bukan status kirim yang sedang dipilih. Pil status bayar, total baris, dan pagination mengikuti pilihan dropdown.
- Bawaan Belum selesai: bila ada pesanan selesai yang cocok tetapi disembunyikan, di bawah tabel tampil teks kecil **"{n} pesanan selesai disembunyikan · Tampilkan"**; Tampilkan pindah ke **Semua** dengan kata kunci dan status bayar yang sama. Saat mencari, di atas tabel juga tampil "{n} pesanan selesai juga cocok. Tampilkan". Bila semua pesanan sudah selesai: "Tidak ada pesanan yang belum selesai · Semua pesanan sudah selesai. Tampilkan semua."
- Pesanan selesai tetap bisa dicari, dibuka, dan diekspor (ekspor mengikuti dropdown).
- Link lama dengan tab tetap berfungsi: `?tampil=selesai` → `?status_kirim=selesai`, `?tampil=semua` → `?status_kirim=semua` (atau kode status bila dipilih), `?tampil=berjalan` → tanpa parameter; kata kunci, status bayar, dan halaman ikut dibawa. Ekspor juga menerima parameter lama.
- Pesanan selesai **tetap dihitung** di Dashboard, grafik, kartu ringkasan, dan Rekap Keuangan (tidak ada yang berubah di sana).

### 11.5 Arsip pelanggan

- Ikon arsip di baris Daftar Pelanggan (admin dan tim). Pelanggan diarsipkan tidak tampil di daftar bawaan dan pencarian Pelanggan Lama di modal Buat Pesanan. Riwayat pesanan, Dashboard, ekspor pesanan, dan Rekap Keuangan tidak berubah; kartu "Total pelanggan" tetap menghitung semua pelanggan.
- Pil **Aktif** / **Diarsipkan** dengan jumlahnya; `?status=arsip`. Ekspor pelanggan mengikuti pil. Di filter Diarsipkan ada tombol **Aktifkan lagi**.
- Nomor WA pelanggan arsip yang dipakai untuk pesanan baru (atau edit pesanan): pelanggan itu otomatis aktif lagi, tidak dibuat dobel.
- Hapus permanen (ikon tempat sampah) hanya tampil, dan hanya diizinkan server, bila pelanggan tidak punya pesanan sama sekali, termasuk pesanan terhapus. Selain itu server menolak dengan saran mengarsipkan.

### 11.6 Performa

Semua tabel memakai pagination di server (15 baris). Uji di database sementara `jastip_china_next_perf` berisi 50.000 pesanan (100.762 barang, 250 terhapus) dan 5.000 pelanggan (500 diarsipkan), build produksi, laptop server. Median 3 kali, dari permintaan dikirim sampai seluruh jawaban diterima. Database sementara dihapus setelah diuji. Alat ukur: `tests/perf/seed-perf.ts` dan `playwright.perf.config.ts`.

| Halaman / aksi | Sebelum | Sesudah |
|---|---|---|
| Dashboard (admin) | 2.346 ms | 841 ms |
| Tabel Pesanan (Berjalan) | 276 ms | 316 ms |
| Tabel Pesanan, Semua, halaman 2.000 | 278 ms | 285 ms |
| Cari pesanan: nama | 1.245 ms | 458 ms |
| Cari pesanan: kode | 2.082 ms | 451 ms |
| Cari pesanan: nomor WA | 1.355 ms | 440 ms |
| Cari pesanan: nama barang | 1.309 ms | 510 ms |
| Tab Selesai | 260 ms | 283 ms |
| Daftar Pelanggan / cari | 224 / 223 ms | 254 / 231 ms |
| Pencarian Pelanggan Lama (modal) | 31 ms | 24 ms |
| Detail pesanan | 187 ms | 216 ms |
| Ekspor pesanan, 50.000 baris | 7.473 ms | 6.263 ms |
| Ekspor pelanggan | 692 ms | 847 ms |
| Ekspor Rekap Keuangan | 5.077 ms | 3.513 ms |

Perbaikan:
- Pencarian pesanan: `o.customer_id IN (subquery)` dan `o.id IN (subquery)` menggantikan `EXISTS` per baris (hasil sama). Total, jumlah pil, dan jumlah tab dihitung dari satu query `GROUP BY` (`orderCounts`), bukan tiga.
- Dashboard dan grafik: dijumlah MySQL per tanggal dan status bayar (`ROUND(…, 2)` per pesanan sama dengan pembulatan profit § 9.13), bukan memuat setiap pesanan. Hasilnya dipakai bersama oleh kartu dan grafik dalam satu permintaan (`cache`).
- Ekspor pesanan dan sheet Profit per Pesanan: dua query SQL langsung, bukan objek Prisma per pesanan. Excel: format angka dan lebar kolom dihitung sekali saat baris ditulis (hasil sama).
- Sisa waktu ekspor 50.000 baris (±4,5 detik) adalah pembuatan XML oleh ExcelJS. Dinilai cukup untuk unduhan sesekali; kompresi lebih ringan hanya menghemat ±0,5 detik dengan file 33% lebih besar, jadi tidak dipakai.
- Selisih kecil pada halaman yang sudah cepat (±30 ms) masih dalam variasi pengukuran.

### 11.7 Keamanan

- Server action baru masuk daftar yang ditinjau di `tests/server/security.test.ts`: `getOrderForEdit`, `updateOrder`, `deleteOrder`, `restoreOrder` (pesanan), `updateCustomer`, `archiveCustomer`, `unarchiveCustomer`, `deleteCustomer` (pelanggan). Route handler baru `GET /catalog/search` (§ 11.8) masuk daftar di `tests/server/route-guard.test.ts`. Semua memeriksa login di baris pertama dan memvalidasi argumen dengan Zod.
- `deleteOrder` dan `restoreOrder` khusus admin lewat `adminGuard()`: tim mendapat 403 walau mengirim kode konfirmasi yang benar atau parameter role palsu; tamu dan akun nonaktif ditolak; data tidak berubah.
- Profit tetap tidak ada di modal edit dan jawaban action (§ 11.2).

Tes: `tests/server/order-manage.test.ts` (29 kasus: edit dengan kurs pesanan, kode/token tetap, barang terkunci per status, DP vs total baru, tabrakan versi, pelanggan baru/lama saat edit, validasi, "Terakhir diubah", dashboard/grafik/ekspor berubah setelah edit, konfirmasi kode, tim 403, pesanan terhapus hilang dari semua angka dan ekspor, invoice/detail/Bayar/Kirim 404, pulihkan, kode tidak dipakai ulang, tab Selesai dan jumlahnya, edit pelanggan dan WA unik, arsip/aktifkan, pelanggan arsip aktif lagi lewat pesanan baru, hapus permanen hanya tanpa pesanan), `tests/server/security.test.ts` dan `tests/server/route-guard.test.ts` (action baru), `tests/e2e/order-manage.spec.ts` (9 kasus di browser).

### 11.8 Pilih barang dari Katalog di modal Buat/Edit Pesanan

Ditambahkan 12 November 2026 atas permintaan pemilik.

- Di bawah kolom nama setiap baris barang ada tombol kecil **Katalog** (ikon buku + teks, nama aksesibel "Katalog untuk barang {n}"). Tidak tampil bila barang terkunci (§ 11.2). Admin dan tim.
- Panel terbuka di bawah baris itu: kotak cari (judul, kategori, atau supplier; Enter tidak mengirim formulir), daftar maks. 20 barang terbaru dengan foto kecil, judul, kategori · supplier, harga modal ¥, dan "Jual Rp …" (rekomendasi harga jual) bila diisi. Tidak ada data profit, WeChat, atau tautan supplier. Data dari `GET /catalog/search?q=` (login wajib; tamu 401, akun nonaktif 403), harga dikirim sebagai teks.
- Memilih barang mengisi **nama barang** dan **harga Yuan** baris itu (format Indonesia, mis. `125,5`); qty, fee, dan ongkir yang sudah diisi tetap. Bila barang itu sudah diisi, muncul konfirmasi dengan teks § 11.11. Tombol **+** di setiap barang katalog langsung menambahkannya sebagai barang baru.
- Nilai **disalin** ke isian pesanan, bukan relasi: mengubah atau menghapus barang katalog nanti tidak mengubah pesanan lama. Tidak ada kolom baru di tabel pesanan.
- Batas 50 barang tetap: tombol tambahkan sebagai barang baru terkunci di 50 barang. Semua validasi dan hitungan sama dengan isian manual; di modal Edit, kurs pesanan yang dipakai.
- Escape menutup panel lebih dulu (fokus kembali ke tombol Katalog), bukan modalnya. Setelah memilih, fokus pindah ke qty baris itu.
- Tombol **Hitung / Pesan** di halaman Katalog tetap seperti sebelumnya.

### 11.9 Tombol Muat ulang

Ditambahkan 12 November 2026 atas permintaan pemilik.

- Tombol ↻ ("Muat ulang data") di samping kolom pencarian Tabel Pesanan dan Daftar Pelanggan. Memuat ulang data server tanpa reload halaman penuh (`router.refresh()`): URL, filter (termasuk pilihan Belum selesai/Semua/Selesai di dropdown status kirim), pencarian, dan halaman tetap; kartu ringkasan dan angka di pil ikut diperbarui.
- Selama memuat ikon berputar, tombol nonaktif, dan tabel menampilkan skeleton yang sama dengan navigasi filter. Setelahnya keterangan kecil "Diperbarui HH.MM" (WIB, waktu server membuat data).
- Otomatis memuat ulang saat tab browser aktif kembali, hanya bila data terakhir diterima lebih dari 30 detik lalu (diukur dengan jam browser). Tidak ada refresh berkala.

Tes: `tests/unit/catalog-pick.test.ts` (isi baris kosong, timpa tanpa mengubah qty/fee/ongkir, tambah baris baru, batas 50, nilai tersalin, judul dipotong, hitungan dan validasi sama), `tests/server/catalog-search.test.ts` (login, kolom yang dikirim, cari judul/kategori/supplier, `%` sebagai teks, maks. 20, katalog diubah setelah pesanan disimpan tidak mengubah pesanan), `tests/e2e/catalog-refresh.spec.ts` (alur di modal Buat dan Edit, konfirmasi timpa, baris baru, Escape, batas 50, muat ulang mempertahankan filter dan menampilkan pesanan baru dari user lain tanpa reload penuh, tab aktif kembali, Basis Data Pelanggan).

### 11.10 berhenti.bat

Pasangan `jalankan.bat`: menghentikan proses node milik aplikasi ini saja (`server.mjs` dan scheduler kurs) lalu menutup jendelanya. Dipakai untuk mematikan aplikasi, restore backup, atau pindah port. `berhenti.bat diam` tanpa jeda di akhir.

`jalankan.bat` memakainya sendiri saat update: bila server di port aplikasi sedang jalan tetapi kode lebih baru dari `.next/BUILD_ID` (`scripts/perlu-build.mjs`), atau proses server dinyalakan sebelum build terakhir, server dan scheduler lama dihentikan lebih dulu, lalu `npm run build`, lalu keduanya dinyalakan lagi. Build tidak pernah ditulis di atas `.next` yang sedang dipakai server. Server dengan build terbaru dibiarkan (hanya membuka browser). Jendela `jalankan.bat` mengganti judulnya sementara supaya tidak ikut ditutup. `jalankan.bat cek` hanya memberi peringatan.

### 11.11 Tombol modal Buat/Edit Pesanan dan teks sehari-hari

Diubah 12 November 2026 atas permintaan pemilik. Menggantikan perilaku Laravel § 3.4 (semua cara menutup menyimpan draf, tab draf di kiri bawah dengan tombol Buang draf).

| Aksi | Buat Pesanan | Edit Pesanan |
|---|---|---|
| Tombol **–** "Minimalkan (draf disimpan)" | Modal disembunyikan, draf tetap tersimpan per akun di localStorage (bertahan setelah refresh). Muncul tombol melayang **"Lanjutkan draf pesanan"** di pojok kanan bawah (dengan ringkasan nama, jumlah barang, total). | Perubahan disimpan sementara di halaman itu (tidak di localStorage). Muncul tombol melayang **"Lanjutkan edit {kode}"**. Menekan Edit lagi untuk pesanan yang sama juga melanjutkan, tidak memuat ulang. |
| Klik di luar modal, **Esc** | Sama dengan minimalkan (sering tidak sengaja). Esc saat panel Katalog terbuka menutup panel dulu; Esc atau klik di luar saat konfirmasi buang terbuka = Batal. | Sama. |
| Tombol **✕** "Tutup dan buang" | Modal kosong: langsung tutup. Sudah ada isian: konfirmasi **"Buang pesanan ini?"** / "Data yang sudah diisi akan hilang." dengan **[Batal] [Buang]**. Buang menghapus draf, termasuk yang tersimpan per akun, lalu toast "Pesanan dibuang." | Tidak ada yang diubah: langsung tutup. Ada perubahan: konfirmasi **"Batalkan perubahan?"** / "Perubahan yang belum disimpan akan hilang." dengan **[Batal] [Buang perubahan]**, lalu toast "Perubahan dibatalkan." |
| Simpan berhasil | Draf dibersihkan (seperti sebelumnya). Setelah panel sukses, ✕ bernama "Tutup". | Perubahan sementara dibersihkan, tombol melayang hilang. |

Konfirmasi tampil di dalam modal sebagai `alertdialog`: fokus awal di **Batal** (pilihan aman), fokus terkunci di kotak konfirmasi, isi modal di belakangnya `inert`; Batal mengembalikan fokus ke tombol ✕.

**Teks konfirmasi Katalog** (memilih barang katalog untuk barang yang sudah diisi, § 11.8):
- Barang {n} sudah diisi “{nama lama}”.
- Tombol utama: **Ganti dengan “{nama baru}”** (fokus awal)
- Tombol kedua: **+ Tambahkan sebagai barang baru** (terkunci di 50 barang: "Sudah 50 barang, tidak bisa menambah barang lagi.")
- Tombol ketiga: **Batal**

Nama yang terlalu panjang dipotong "…" lewat CSS (`text-overflow: ellipsis`); teks lengkapnya tetap ada di halaman, jadi dibacakan utuh oleh pembaca layar dan tampil sebagai tooltip.

**Bahasa sehari-hari:** teks yang dilihat pengguna di modal Buat/Edit Pesanan dan panel Katalog tidak memakai "baris", "timpa", atau "item". "Tambah Item" menjadi **Tambah Barang**; tombol + katalog bernama "Tambahkan {judul} sebagai barang baru". Pesan validasi server tetap sama dengan Laravel (§ 3.1).

Tes: `tests/e2e/order-modal.spec.ts` (minimalkan dan tombol melayang di kanan bawah, ✕ pada modal kosong tanpa konfirmasi, konfirmasi ✕ dengan Batal/Esc/klik di luar/Buang, draf tersimpan ikut terhapus setelah refresh, fokus terkunci di konfirmasi, tidak ada kata "baris"/"timpa"/"item" di modal), `tests/e2e/order-manage.spec.ts` (Edit diminimalkan dan dilanjutkan, Edit lagi untuk pesanan yang sama melanjutkan, konfirmasi "Batalkan perubahan?", ✕ tanpa perubahan, simpan setelah dilanjutkan), `tests/e2e/catalog-refresh.spec.ts` (teks konfirmasi Katalog, nama panjang dipotong "…" tetapi lengkap, batas 50).

### 11.12 Istilah sehari-hari menggantikan "CRM"

Diubah 12 November 2026 atas permintaan pemilik. Tidak ada kata "CRM" di teks yang dilihat pengguna (teks, toast, pesan, label aksesibel). Nama di kode (mis. `mode: "crm"`, `/customers/search`) tidak berubah.

| Laravel / sebelumnya | Next.js |
|---|---|
| Isi Manual | **Pelanggan Baru** |
| Pilih dari CRM | **Pelanggan Lama** |
| Basis Data Pelanggan (tab, judul) | **Daftar Pelanggan** |
| Pelanggan baru otomatis masuk CRM. Jika nomor WA sudah terdaftar, pesanan masuk ke pelanggan tersebut. | Pelanggan baru otomatis tersimpan di Daftar Pelanggan. Jika nomor WA sudah terdaftar, pesanan masuk ke pelanggan tersebut. |
| Pelanggan baru masuk CRM (badge setelah simpan) | Pelanggan baru tersimpan di Daftar Pelanggan |
| Cari pelanggan di CRM (label pembaca layar) | Cari pelanggan lama |
| Tidak ada pelanggan. Gunakan “Isi Manual” untuk pelanggan baru. | Tidak ada pelanggan yang cocok. Pilih “Pelanggan Baru” untuk mengisi data pelanggan baru. |
| Semua status kirim (dropdown) | Belum selesai / Semua / Selesai, lalu status kirim (§ 11.4) |
| Buka basis data (kartu Total Pelanggan di Dashboard) | Buka Daftar Pelanggan |

Menu sidebar tetap "Pelanggan"; nama file ekspor tetap `pelanggan_….xlsx` dengan sheet "Pelanggan".

Tes: `tests/e2e/order-modal.spec.ts` (Pelanggan Baru/Pelanggan Lama, teks simpan di Daftar Pelanggan, tidak ada "CRM" di modal), `tests/e2e/orders.spec.ts` (tab Daftar Pelanggan), `tests/e2e/order-manage.spec.ts` (dropdown: urutan dan jumlah pilihan, Belum selesai bawaan, "disembunyikan · Tampilkan", Semua/Selesai/satu status, pencarian memberi tahu, link lama dialihkan), `tests/server/order-table.test.ts` (parameter dropdown, URL kanonik, pengalihan `?tampil=`).

### 11.13 Pindah ke port 8000 dan alamat tetap link invoice

Dikerjakan 12 November 2026 (docs/PERPINDAHAN.md, pilihan mulai bersih: pesanan Laravel tidak dipindahkan, karena isinya hanya data demo dan satu pesanan uji).

| Bagian | Perilaku |
|---|---|
| Port | `jalankan.bat` memakai port 8000; link tim `http://jastip:8000`. `BETTER_AUTH_URL` di `.env` = `http://localhost:8000` |
| Laravel | Folder dan database `jastip_china` tetap ada sebagai cadangan. `jalankan.bat` Laravel tidak lagi menjalankan `php artisan serve` di IP Tailscale port 8000 |
| Link invoice | Bila Tailscale terhubung, `jalankan.bat` mengisi env `INVOICE_BASE_URL=http://<nama mesin Tailscale>:<port>` (= `http://jastip:8000`). Link invoice di Detail Pesanan, pesan WA (Tabel Pesanan, Dashboard, Detail), dan pengalihan link lama bertanda tangan memakai alamat itu, walau aplikasi dibuka dari `localhost`. Tanpa env itu, atau bila isinya bukan URL `http`/`https`, kembali ke perilaku § 2.10 (alamat yang sedang dibuka). Path dan query di env diabaikan, hanya origin yang dipakai |
| Halaman lain | Form, redirect login, foto, dan ekspor tetap mengikuti alamat yang sedang dibuka (§ 7.6) |

Tes: `tests/server/order-detail-invoice.test.ts` (`INVOICE_BASE_URL`: link invoice dan WA memakai alamat tim walau dibuka dari localhost; env kosong, bukan URL, atau `javascript:` diabaikan).

### 11.14 Gaya glass (branch gaya-glass)

Permintaan pemilik 13 November 2026: tampilan glassmorphism dengan palette yang sama; logika dan data tidak berubah. Tahap 1 hanya Dashboard (penanda `#gaya-glass` di halaman, aturan CSS dibungkus `:root:has(#gaya-glass)`), halaman lain menunggu konfirmasi. Token `glass` / `glass-strong` / `glass-tepi`, latar gumpalan warna, fallback solid (`@supports`, `prefers-reduced-transparency`), dan aturan kontras: docs/desain/STYLE.md § Gaya glass.

Revisi 1 (13 November 2026):

| Bagian | Perilaku |
|---|---|
| Panel ringkasan | Menggantikan 5 kartu statistik Dashboard. Admin: Uang masuk, Profit, Modal di China, Pesanan aktif, Pelanggan. Tim: tanpa Profit (data profit tidak dikirim). Angka utama sama dengan kartu lama (§ 2.3) |
| Angka pendukung (baru) | Uang masuk bulan berjalan WIB (`monthlyPendapatan`, per bulan tanggal pesanan: Lunas penuh + nominal DP); Profit bulan berjalan (dari `monthlyRecap`, admin); Modal di China × kurs saat ini (dibulatkan ke rupiah); "{lunas} lunas · {dp} DP"; pelanggan dibuat pada bulan berjalan WIB (`pelangganBaruBulanIni`) |
| Sparkline | 6 bulan terakhir (sama dengan grafik): uang masuk (admin & tim), profit (admin) |
| Definisi | Keterangan Uang masuk & Profit pindah ke tooltip ⓘ (hover, fokus keyboard, ketuk; Esc menutup) |
| Grafik | Profit monotone; sumbu kiri & kanan berlangkah sama sehingga 0 sejajar, negatif hanya bila ada nilai negatif; label format Indonesia; 6 bulan tanpa data → keadaan kosong "Belum ada data pesanan" |

Tes: `tests/unit/chart-axes.test.ts` (langkah, 0 sejajar, negatif, kosong, label), `tests/server/dashboard-export.test.ts` (uang masuk per bulan, pelanggan baru per bulan WIB, payload admin/tim), `tests/server/loading-motion.test.ts`, `tests/e2e/dashboard.spec.ts` (panel, angka pendukung, ⓘ, kolom Pelanggan, HP 2 kolom, glass), `tests/e2e/motion.spec.ts`.

Revisi 2 (14 November 2026): gaya glass diterapkan ke **semua halaman** (penanda `#gaya-glass` dan pembungkus `:root:has()` dihapus; latar `.latar-glass` dipasang di layout akar). Logika dan data tidak berubah kecuali angka pendukung Status Pembayaran. Rincian tampilan: STYLE.md § Gaya glass.

| No | Bagian | Perilaku |
|---|---|---|
| 1 | Judul bagian | Kotak ikon dekoratif di judul kartu, form, popup, modal, dan kartu pengingat sidebar dihapus; judul cukup teks. Ikon berfungsi tetap (menu sidebar, dalam tombol, ⓘ, keadaan kosong) |
| 2 | Status Pembayaran | Donut diganti satu bar bertumpuk horizontal + daftar: titik warna, nama, jumlah, persen, **total tagihan per status** (`statusBayarRingkasan`, data baru; bukan profit, tampil juga untuk tim). Tiap baris ke `/orders?status_bayar=…`. Total pesanan di kanan judul. Tanpa Chart.js |
| 3 | Grafik | Garis Profit monotone (dataset dan `elements.line`), kisi lebih samar, ujung batang membulat, 0 kiri-kanan sejajar, keadaan kosong tetap |
| 4 | Tabel | Status bayar/kirim = titik warna + teks (DP dengan nominal); baris lebih lega; sorotan halus; kepala tanpa latar. Berlaku di Pesanan Terbaru, Tabel Pesanan, Daftar Pelanggan, Pengguna, Terhapus |
| 5 | Ringkasan halaman lain | Kartu statistik Tabel Pesanan dan Daftar Pelanggan memakai panel ringkasan yang sama (`RingkasanPanel`); angkanya sama dengan kartu lama (§ 2.3), tren tanpa pil |
| 6 | Kaca | Sidebar, topbar, panel, tabel, form, modal, popup, menu, toast, kartu Katalog & Kunjungan Pabrik, detail pesanan, invoice publik, Pengguna, Profil, Terhapus, login |
| 7 | Animasi grafik | Sekali saat halaman dibuka (±600–900 ms): sparkline tergambar, batang tumbuh berurutan, garis Profit tergambar, segmen bar memanjang. Data berubah = transisi dari nilai lama. Tidak diulang saat hover/resize; mati di `prefers-reduced-motion` |
| 8 | Label | Tanpa judul sumbu; angka sumbu kiri `caramel-700` (token baru #855016), kanan `berry-700`; label ujung seri "Omset · Rp 2,8 jt" / "Profit · Rp 610 rb" (≥ 560px), legenda untuk pembaca layar dan HP; 3–4 angka sumbu bulat; garis bantu + tooltip kartu; navigasi keyboard |
| 9 | Tata letak | `PageBody`: jarak antar panel 16/24px, padding panel 16/24px, tepi sejajar judul halaman, kepala halaman rata tengah vertikal; diuji di 1440, 1280, 1024, 768, 390px |
| 10 | Aturan | Kontras ≥ 4,5:1 diukur per halaman (desktop & HP); maks. 1 lapis blur; kartu HP tanpa blur; fallback solid; profit tidak bocor ke tim |

Lanjutan 14 November 2026: atas permintaan pemilik, kartu berisi tabel dan form juga bening (sebelumnya 84 %), jadi semua bagian halaman sewarna; lalu kaca semua kartu diubah dari 50 % ke 70 % (lebih putih; HP 72 % tanpa blur). Menu, popup, modal, dan toast tetap pekat.

Status Pembayaran kembali berupa diagram lingkaran atas permintaan pemilik (14 November 2026): donut SVG dari server (tanpa Chart.js) dengan busur berujung bulat, total di tengah, busur tergambar berurutan, dan daftar yang sama (jumlah, persen, total tagihan). Semua kartu juga naik 2px saat disorot.

Perbaikan yang ikut: blur overlay modal sebelumnya tidak mengenai halaman karena wadah modal beranimasi opacity; kini yang beranimasi overlay dan panelnya.

Grafik minimalis (14 November 2026, permintaan pemilik): dua sumbu berbeda skala diganti **satu sumbu Rupiah**. Tiap bulan satu batang Omset (caramel) dengan batang Profit (berry, rugi berry-700 di bawah 0) di dalamnya dari garis 0, karena profit adalah bagian dari omset. Garis Profit, label ujung seri, warna angka sumbu, dan token `caramel-700` dihapus; legenda kecil selalu tampil; sorotan berupa pita lembut di belakang kolom + tooltip kartu. Profit negatif: sumbu turun secukupnya tanpa angka di batas bawah. Animasi: batang tumbuh berurutan sekali (Profit 140 ms setelah Omset), wadah diberi `data-siap`. Baris 3, 7, dan 8 tabel di atas yang menyebut garis Profit, sumbu kanan, dan label ujung digantikan oleh aturan ini. Tes: `tests/unit/chart-axes.test.ts` (`sumbuRupiah`, `angkaSumbu`), `tests/e2e/dashboard.spec.ts`, `glass.spec.ts`, `motion.spec.ts`.

Grafik garis + area (15 November 2026, permintaan pemilik, mengikuti contoh gambar): batang diganti dua garis monotone pada satu sumbu Rupiah. Omset garis berry utuh dengan area bergradasi; Profit garis berry-700 putus-putus dengan area samar; pita "Bulan ini" di kolom bulan berjalan (angkanya belum final). Sorotan: garis bantu putus-putus, titik di kedua garis, tooltip kartu. Animasi: kedua garis tergambar kiri → kanan sekali (±900 ms). Menggantikan batang di dalam batang (14 November 2026).

Donut Status Pembayaran mengikuti contoh pemilik (15 November 2026): cincin tebal bersegmen dengan sudut sedikit membulat dan celah, persen Lunas di tengah ("lunas dari n pesanan"), tengah berganti ke status yang disorot, penanda kotak di daftar. Tetap SVG dari server tanpa library baru (contoh memakai recharts/shadcn; stack grafik tidak diganti). Animasi: cincin tersapu searah jarum jam sekali; data berubah = bentuk segmen bergeser halus (CSS `d`).

Tes revisi 2: `tests/unit/chart-axes.test.ts` (3–4 angka, label ringkas, pita label, monotone 200 dataset), `tests/server/dashboard-export.test.ts` (total tagihan per status, payload tim), `tests/server/loading-motion.test.ts`, `tests/e2e/glass.spec.ts` (kaca semua halaman, tanpa kotak ikon, token, overlay modal, tabel & status, panel ringkasan, tata letak 5 lebar, animasi), `tests/e2e/dashboard.spec.ts` (bar bertumpuk, label ujung, tooltip, keyboard), `tests/e2e/motion.spec.ts`.
