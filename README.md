# Jastip China: Tracking & Operasional (versi Next.js)

Web app internal jasa titip China → Indonesia: pesanan multi-item, kurs Yuan → Rupiah otomatis, tagihan WhatsApp,
pelacakan status, katalog, kunjungan pabrik, dan ringkasan keuangan khusus owner. Port dari versi Laravel
(`C:\laragon\www\jastip-china`) dengan fitur dan tampilan yang sama. Berjalan **lokal** di laptop ini; tim membuka
lewat **Tailscale** di **`http://jastip:8000`**. Sejak 12 November 2026 versi ini yang dipakai sehari-hari; versi
Laravel hanya cadangan (cara kembali: [docs/PERPINDAHAN.md](docs/PERPINDAHAN.md)).

Dokumen lain: perilaku lengkap di [docs/SPEC-PORTING.md](docs/SPEC-PORTING.md) · catatan pindah dari Laravel di
[docs/PERPINDAHAN.md](docs/PERPINDAHAN.md) · tampilan di
[docs/desain/STYLE.md](docs/desain/STYLE.md).

## Menjalankan sehari-hari

1. Buka **Laragon** → klik **Start All** (yang dibutuhkan hanya MySQL).
2. Klik dua kali **`jalankan.bat`**. File ini:
   - mengecek Node.js, dependency, `.env`, dan database (berhenti dengan pesan jelas bila MySQL mati atau ada migrasi
     yang belum diterapkan);
   - menjalankan `npm run build` otomatis bila belum ada hasil build atau kode lebih baru;
   - mengecek **Tailscale**; bila terhubung, server ikut mendengarkan di IP Tailscale untuk tim;
   - mengambil kurs CNY → IDR sekali;
   - membuka jendela **"Jastip China - scheduler kurs"** yang mengambil kurs **otomatis tiap jam tepat** (menit 0);
   - menyalakan server lalu membuka `http://localhost:8000/dashboard` di browser.
3. **Biarkan kedua jendela hitam terbuka** selama aplikasi dipakai. Selesai bekerja: tutup keduanya (atau Ctrl+C).

Bila `jalankan.bat` diklik lagi saat server sudah jalan:
- **Build masih terbaru:** ia hanya membuka browser (scheduler dan server tidak dobel).
- **Ada kode baru** (mis. setelah `git pull`: file sumber lebih baru dari hasil build `.next`), atau server dinyalakan
  sebelum build terakhir: ia otomatis menghentikan server dan scheduler lama (sama dengan `berhenti.bat`), menjalankan
  `npm run build`, lalu menyalakan keduanya lagi. Jadi setelah update cukup klik `jalankan.bat`. Tim yang sedang membuka
  aplikasi hanya perlu memuat ulang halaman setelah server menyala lagi (±30 detik).

**Mematikan:** klik dua kali **`berhenti.bat`** (menghentikan server dan scheduler kurs milik aplikasi ini saja).
`jalankan.bat cek` juga memberi peringatan bila server yang sedang jalan memakai build lama.
Mengecek kesiapan tanpa menyalakan apa pun: `jalankan.bat cek` dari Command Prompt.

Aplikasi memakai **port 8000** (sama dengan alamat versi Laravel dulu, jadi tim memakai link yang sama).
`jalankan.bat` versi Laravel tidak lagi menyalakan server tim, jadi keduanya tidak bentrok.

Tanpa scheduler pun kurs tetap diperbarui saat halaman dibuka dan kurs terakhir sudah lebih dari 60 menit. Bila API kurs
gagal, aplikasi memakai kurs terakhir dengan badge **"Mode Fallback: Kurs Terakhir"**; admin bisa mengisi kurs manual.

### Modal Buat Pesanan: menutup dan draf

- **–** (Minimalkan), klik di luar modal, atau **Esc**: modal disembunyikan dan isian **tetap tersimpan** sebagai draf
  (per akun, tetap ada walau browser di-refresh). Buka lagi lewat tombol **"Lanjutkan draf pesanan"** di kanan bawah.
- **✕** (Tutup dan buang): isian **dibuang**. Bila sudah ada yang diisi, muncul konfirmasi "Buang pesanan ini?" dulu.
- Di modal **Edit Pesanan** sama: – menyimpan perubahan sementara ("Lanjutkan edit JST-CN-…"), ✕ membatalkan perubahan.

## Akses tim lewat Tailscale

**Link untuk tim: `http://jastip:8000`** (`jastip` = nama mesin Tailscale laptop ini; alternatif `http://<IP Tailscale>:8000`).
Login memakai akun masing-masing.

Server hanya mendengarkan di `localhost` dan **IP Tailscale** (diambil otomatis dengan `tailscale ip -4` setiap kali
`jalankan.bat` dibuka, jadi tidak perlu ditulis manual). Dari Wi-Fi atau LAN aplikasi tidak bisa dibuka.

**Yang harus menyala di laptop ini:** laptop tidak *sleep*, Tailscale *Connected*, MySQL Laragon, dan `jalankan.bat`.
Bila Tailscale belum login atau belum terhubung, `jalankan.bat` menampilkan pesan dan aplikasi tetap jalan lokal saja;
setelah Tailscale tersambung, tutup jendela server lalu buka `jalankan.bat` lagi.

**Sekali saja (sebagai Administrator): pasang aturan firewall** supaya port 8000 hanya menerima koneksi dari jaringan
Tailscale (`100.64.0.0/10`):

```powershell
# Start → ketik "PowerShell" → klik kanan → Run as administrator, lalu:
cd C:\laragon\www\jastip-china-next
powershell -ExecutionPolicy Bypass -File .\firewall-tailscale.ps1
# hapus aturan port 8001 sisa masa uji coba:
powershell -ExecutionPolicy Bypass -File .\firewall-tailscale.ps1 -Port 8001 -Hapus
# menghapus aturan port 8000:  powershell -ExecutionPolicy Bypass -File .\firewall-tailscale.ps1 -Hapus
```

Nama aturannya sama dengan versi Laravel, jadi menjalankannya mengganti aturan port 8000 lama tanpa dobel.

Saat pertama dijalankan Windows bisa menampilkan peringatan firewall untuk Node.js; aturan blokir di atas tetap menang.

**Mengundang anggota tim:** [login.tailscale.com/admin/machines](https://login.tailscale.com/admin/machines) → mesin
**jastip** → menu **⋯** → **Share…** → kirim link undangan. Setelah diterima, mereka membuka `http://jastip:8000`.

Catatan:
- Login berlaku per alamat. Pindah dari `http://jastip:8000` ke IP Tailscale atau `localhost` berarti login sekali lagi.
- Link invoice (detail pesanan dan pesan WhatsApp) selalu **`http://jastip:8000/invoice/…`**, walau admin membuka
  aplikasi dari `localhost`: `jalankan.bat` mengisi `INVOICE_BASE_URL` dari nama Tailscale. Bila Tailscale belum
  terhubung, link mengikuti alamat yang sedang dibuka. Pelanggan di luar jaringan Tailscale tidak bisa membukanya
  (sama dengan versi Laravel).

## Akun login

- Akun hanya dibuat **admin** di menu **Pengguna**. Tidak ada pendaftaran mandiri.
- Instalasi baru: `npm run db:seed` membuat **`admin@jastip.test`** (admin) dan **`tim@jastip.test`** (tim) dengan
  password dari `SEED_ADMIN_PASSWORD` dan `SEED_TIM_PASSWORD` di `.env`. Setelah migrasi dari Laravel, akun dan
  password lama yang dipakai (seeder tidak perlu dijalankan).
- Ganti password lewat menu **Profil**. Password tidak dicatat di mana pun.

| Role | Bisa |
|---|---|
| **admin** (owner) | Semua fitur, melihat profit, kelola pengguna, ubah kurs manual, export rekap keuangan |
| **tim** (staff) | Pesanan, pelanggan, katalog, kunjungan pabrik, tombol WA, export pesanan/pelanggan/pabrik. **Tidak bisa melihat profit** (diblokir di server, termasuk URL langsung, server action, dan file Excel) |

### Lupa password

Aplikasi lokal tidak mengirim email, jadi tidak ada "lupa password" lewat email.
- **Ada admin lain yang bisa login:** menu **Pengguna** → ikon gembok **Reset password** di baris akun → isi password baru.
- **Admin satu-satunya lupa password:** di laptop server, buka Command Prompt di folder proyek:
  ```
  npm run user:reset-password -- admin@jastip.test
  ```
  Password baru diketik dua kali (tidak tampil di layar dan tidak tersimpan di riwayat terminal), minimal 8 karakter.
  Role dan status akun tidak berubah.

## Backup dan restore

**Backup:** klik dua kali **`backup.bat`** (MySQL harus menyala). Hasilnya:

```
backup\jastip_china_next_2026-11-12_14-30-05\
    database.sql   isi database lengkap (mysqldump)
    uploads\       salinan foto katalog & kunjungan pabrik
```

- Nama memuat tanggal dan jam, jadi backup lama tidak tertimpa. **30 backup terbaru** disimpan; yang lebih lama dihapus.
- Folder `backup\` tidak masuk git (berisi data pelanggan). Salin sesekali ke flashdisk atau cloud pribadi.
- Simpan juga salinan file `.env` di tempat aman (tidak ikut backup karena berisi rahasia).
- Backup otomatis harian: Task Scheduler Windows → *Create Basic Task* → *Daily* → *Start a program*:
  `C:\laragon\www\jastip-china-next\backup.bat`, argumen `diam`.

**Restore** (mengembalikan data dari backup), dari Command Prompt di folder proyek:

```
REM 1. Coba dulu ke database terpisah, aplikasi tidak terpengaruh:
npm run backup:restore -- backup\jastip_china_next_2026-11-12_14-30-05 --database=jastip_coba_restore --foto=storage\coba-restore

REM 2. Mengembalikan data kerja (tutup jendela server dulu):
npm run backup:restore -- backup\jastip_china_next_2026-11-12_14-30-05 --timpa
```

- Tanpa `--timpa`, database yang sudah berisi tabel dan folder foto yang sudah berisi file tidak disentuh.
- Dengan `--timpa`, isi lama **dibackup otomatis dulu** ke `backup\`, dan folder foto lama diganti nama menjadi
  `storage\uploads.sebelum-restore-<tanggal>`. Tidak ada data yang hilang.
- Setelah restore, buka `jalankan.bat` lagi. Database percobaan bisa dihapus dari HeidiSQL Laragon.

## Pindah dari versi Laravel (migrasi data)

**Sudah selesai 12 November 2026 dengan pilihan mulai bersih:** pesanan Laravel tidak dipindahkan (isinya hanya data
demo dan satu pesanan uji). Cara kembali ke Laravel ada di [docs/PERPINDAHAN.md](docs/PERPINDAHAN.md). Skrip migrasi
tetap tersedia bila suatu saat data Laravel perlu dipindahkan:

```
npm run migrasi:laravel -- --dry-run                      laporan saja, tidak menulis apa pun
npm run migrasi:laravel -- --tujuan=jastip_china_next     migrasi sungguhan
```

- Database `jastip_china` dan folder Laravel **hanya dibaca**.
- Id, kode JST-CN, link invoice, kurs per pesanan, total, tanggal, status, riwayat kurs, pengguna (password lama tetap
  bisa dipakai), dan PIC kunjungan disalin apa adanya. Foto disalin dan dibersihkan dari EXIF/GPS (hanya salinannya).
- Data demo (pelanggan berawalan "Demo ") tidak ikut. Jumlahnya ditampilkan di laporan.
- Aman dijalankan ulang (tidak dobel). Di akhir ada laporan verifikasi yang membandingkan jumlah baris, total tagihan,
  modal, profit, dan status di kedua database.

## Instalasi pertama (komputer baru)

Butuh Laragon (MySQL 8), Node.js 20 atau lebih baru, dan Tailscale. Di folder proyek:

```
npm install
copy .env.example .env          lalu isi BETTER_AUTH_SECRET (teks acak ≥ 32 karakter) dan password seeder
npx prisma migrate deploy       membuat database jastip_china_next beserta tabelnya
npm run db:seed                 akun admin & tim (lewati bila akan migrasi dari Laravel)
npm run build
```

Lalu jalankan `firewall-tailscale.ps1` sekali (lihat di atas) dan buka `jalankan.bat`.

## Untuk pengembang

Jalankan tes dari **PowerShell** (bukan Git Bash):

```
npm run typecheck && npm run lint
npm test                 Vitest; memakai database jastip_china_next_test, database kerja aman
npm run test:e2e         Playwright terhadap build produksi (server.mjs, port 3100)
npm run kurs:fetch       ambil kurs sekarang secara manual
```

Server produksi selalu `npm start` / `node server.mjs`, **bukan** `next start`: `server.mjs` membuang header
`X-Forwarded-*` kiriman klien sehingga batas percobaan login dan invoice per IP tidak bisa dilewati (SPEC § 9.20).
