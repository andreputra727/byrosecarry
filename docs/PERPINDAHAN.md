# Perpindahan: Laravel → Next.js

**Status: SELESAI, 12 November 2026, dengan pilihan MULAI BERSIH.** Sejak tanggal itu aplikasi tim adalah versi Next.js
(`C:\laragon\www\jastip-china-next`) di **`http://jastip:8000`**. Versi Laravel (`C:\laragon\www\jastip-china`) hanya
cadangan.

Prinsip yang tetap berlaku:
- **Hanya satu aplikasi yang dipakai untuk input pada satu waktu.** Tidak ada sinkronisasi dua arah.
- **Folder dan database Laravel (`jastip_china`) tidak dihapus** dan tidak diubah isinya. Biarkan minimal sebulan.
- Link tim tetap **`http://jastip:8000`** (sama dengan link Laravel dulu), jadi tim tidak perlu link baru.

## Yang dikerjakan pada hari pindah (12 November 2026)

Pilihan **mulai bersih**: pesanan Laravel **tidak** dimigrasi, karena isi Laravel hanya data demo dan satu pesanan uji
("org1"). Next.js mulai dari kosong.

| # | Langkah | Hasil |
|---|---|---|
| 1 | Server Next.js dihentikan (`berhenti.bat`), semua tes dijalankan | Vitest 464/464, Playwright 132/132 (1 worker). Setelah perubahan link invoice (langkah 4): Vitest 465/465, Playwright `orders` + `security` 35/35 |
| 2 | Backup kedua database + foto | `backup\jastip_china_2026-11-12_23-03-32\` (Laravel, 2 foto) dan `backup\jastip_china_next_2026-11-12_23-03-34\` (isi uji coba Next.js, 1 foto) |
| 3 | Data uji coba Next.js dikosongkan | Pesanan, barang pesanan, pelanggan (termasuk pesanan terhapus), katalog, kunjungan pabrik, foto upload, sesi login, dan batas percobaan invoice dikosongkan dengan `TRUNCATE`, jadi pesanan pertama mendapat kode **JST-CN-0001**. Riwayat kurs tetap. Akun **admin@jastip.test** (admin) dan **tim@jastip.test** (tim) dipertahankan dengan password yang sama. Draf pesanan tersimpan di browser per alamat, jadi draf uji coba di `:8001` tidak muncul di `:8000` |
| 4 | Next.js pindah ke port 8000 | `jalankan.bat` (`PORT=8000`), `.env` (`BETTER_AUTH_URL="http://localhost:8000"`), `.env.example`, `firewall-tailscale.ps1` (bawaan port 8000), README, SPEC § 9.21 dan § 11.13. Link invoice selalu `http://jastip:8000/invoice/…` walau dibuka dari localhost (`INVOICE_BASE_URL` diisi `jalankan.bat`) |
| 5 | Server tim Laravel dimatikan | Tidak ada proses di port 8000 dan tidak ada `artisan serve`. `jalankan.bat` Laravel diubah: tidak lagi menyalakan `php artisan serve` di IP Tailscale port 8000 (perubahan belum di-commit di repo Laravel, versi lama tetap ada di git-nya). Laravel tetap bisa dibuka lokal di `http://jastip-china.test` |
| 6 | Sisa uji migrasi dihapus | Database `jastip_china_next_uji` dan folder `storage\uji-uploads` |
| 7 | Server dinyalakan (`jalankan.bat`) dan diperiksa | `http://localhost:8000` dan `http://jastip:8000` → 200, port 8001 tidak lagi dipakai; login admin berhasil di kedua alamat; dashboard semua Rp 0 / 0 pesanan; kurs tampil (¥1 = Rp 2.702,70, API); scheduler kurs jalan |

### Yang masih perlu dikerjakan pemilik (sekali, sebagai Administrator)

Aturan firewall port 8000 sudah ada sejak versi Laravel (namanya sama, isinya sama: hanya Tailscale). Jalankan skrip
Next.js sekali supaya aturannya diperbarui, dan hapus aturan port 8001 sisa uji coba:

1. Klik **Start**, ketik **PowerShell**, klik kanan → **Run as administrator**.
2. Ketik:
   ```powershell
   cd C:\laragon\www\jastip-china-next
   powershell -ExecutionPolicy Bypass -File .\firewall-tailscale.ps1
   powershell -ExecutionPolicy Bypass -File .\firewall-tailscale.ps1 -Port 8001 -Hapus
   ```
3. Di akhir tampil tabel aturan "Jastip China": harus tinggal dua baris, keduanya port **8000** (satu Allow dari
   `100.64.0.0/10`, satu Block).

Lalu:
- Hapus shortcut `jalankan.bat` **Laravel** dari desktop/taskbar bila ada (file di folder Laravel biarkan). Pakai
  `jalankan.bat` di folder `jastip-china-next`.
- Umumkan ke tim: aplikasi baru di link yang sama, `http://jastip:8000`. Semua orang login ulang sekali.
- Jalankan `backup.bat` setelah hari pertama dipakai, lalu rutin (atau Task Scheduler harian, lihat README).

## Kembali ke Laravel bila ada masalah

Database dan foto Laravel tidak diubah, jadi Laravel bisa dinyalakan lagi kapan saja.

1. Hentikan Next.js: klik dua kali **`berhenti.bat`** di `C:\laragon\www\jastip-china-next` (port 8000 harus bebas).
2. Jalankan **`backup.bat`** Next.js supaya input yang sudah masuk tidak hilang.
3. Kembalikan `jalankan.bat` Laravel ke versi yang menyalakan server tim Tailscale. Di Command Prompt:
   ```
   cd C:\laragon\www\jastip-china
   git checkout -- jalankan.bat
   ```
4. Buka Laragon (Start All), lalu klik dua kali `jalankan.bat` **Laravel**. Tim memakai link yang sama,
   `http://jastip:8000` (aturan firewall port 8000 berlaku untuk kedua versi).
5. **Input yang sudah dibuat di Next.js tidak otomatis pindah ke Laravel.** Karena Next.js dimulai dari kosong, semua
   pesanan di Next.js adalah input baru: ketik ulang di Laravel. Daftarnya bisa dilihat di HeidiSQL Laragon, database
   `jastip_china_next`:
   ```sql
   SELECT o.kode, c.nama, c.whatsapp, o.tanggal, o.total_tagihan, o.status_bayar, o.nominal_dp, o.status_kirim, o.resi_lokal
   FROM orders o JOIN customers c ON c.id = o.customer_id
   WHERE o.deleted_at IS NULL ORDER BY o.id;
   ```
   Barangnya ada di tabel `order_items`; lakukan hal yang sama untuk `customers`, `catalog_items`, dan
   `factory_visits` bila perlu. Kode pesanan Laravel akan berbeda (melanjutkan nomor Laravel), jadi link invoice yang
   sudah dikirim dari Next.js tidak berlaku di Laravel: kirim ulang link dari Laravel ke pelanggan.
6. Pesanan Laravel berisi data demo dan pesanan uji "org1": hapus atau abaikan.

**Pindah lagi ke Next.js** setelah masalah diperbaiki:
1. Tutup jendela `jalankan.bat` Laravel dan jendela "server tim Tailscale".
2. Ulangi perubahan `jalankan.bat` Laravel (server tim tidak dinyalakan). Cara termudah: ubah baris
   `start "Jastip China - server tim Tailscale ..." ... artisan serve ...` menjadi komentar (`REM` di depannya).
3. Klik dua kali `jalankan.bat` Next.js.
4. Input yang dibuat di Laravel selama itu diketik ulang di Next.js, atau pindahkan dengan skrip migrasi (lihat di bawah).

## Lampiran: memindahkan data Laravel dengan skrip (tidak dipakai saat pindah)

Bila suatu saat data Laravel perlu dipindahkan, skripnya tetap ada. Skrip ini **mengosongkan database Next.js lebih
dulu**, jadi backup dulu.

```
berhenti.bat
backup.bat
npx prisma migrate reset --force
npm run migrasi:laravel -- --dry-run
npm run migrasi:laravel -- --tujuan=jastip_china_next
```

- `--dry-run` hanya laporan. Pastikan kolom **Tujuan** semuanya 0, tidak ada **PERHATIAN** atau **MIGRASI DITOLAK**.
- Migrasi sungguhan wajib menampilkan **`HASIL VERIFIKASI: SEMUA SAMA`** dan **`Database Laravel tidak berubah ... YA`**.
- Database `jastip_china` dan folder Laravel hanya dibaca. Data demo (pelanggan berawalan "Demo ") tidak ikut. Id, kode
  JST-CN, token invoice, akun dan password lama disalin apa adanya.
- Link invoice lama bentuk `/invoice/{id}?signature=...` hanya berlaku bila `LARAVEL_APP_KEY` di `.env` Next.js diisi
  `APP_KEY` Laravel (diputuskan dibiarkan kosong, SPEC § 9.15).
