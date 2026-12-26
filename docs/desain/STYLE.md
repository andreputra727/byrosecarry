# Panduan Gaya UI: BYROSECARRY

Acuan visual (gaya final **v2**): [`referensi-warna-v2.png`](referensi-warna-v2.png). Gambar itu acuan **gaya warna, permukaan
& layout**, bukan konten yang disalin (funnel, demografi, peta, sosial media di luar scope). Ungu di referensi diganti palette
Palette proyek: ungu → berry, pink terang → pinkmist, peach → caramel, kuning → jasmine.
Acuan awal [`dashboard-referensi.png`](dashboard-referensi.png) tetap berlaku untuk struktur modul Dashboard.

> Setiap halaman baru **wajib** memakai komponen Blade di bawah. Jangan menulis ulang kelas Tailwind untuk tombol,
> kartu, badge, atau tabel. Kalau butuh variasi baru, tambahkan di komponennya, bukan di halaman.

---

## 1. Warna

| Token | Hex | Dipakai untuk |
|---|---|---|
| `berry` | #D5306D | Aksi utama, menu aktif, angka penting, ikon dalam kotak |
| `pinkmist` | #FF92C1 | Hover, garis aksen, outline tombol sekunder, grafik Profit |
| `blush` | #FBE0E0 | Latar halaman (bersama gumpalan warna), sorotan baris tabel (`blush/45`), ikon keadaan kosong |
| `canvas` | #FFF7FA | **Latar halaman** & topbar (pinkmist ±7% di atas putih; turunan palette, bukan warna baru) |
| `caramel` | #EEB17D | Titik status DP, grafik Omset, avatar |
| `jasmine` | #EFD47A | Titik status Belum Lunas, peringatan Mode Fallback |
| `success` | #2E9E6B | Titik status Lunas/Selesai, segmen bar Status Pembayaran |
| `berry-700` | #AA2657 | **Teks** berry di atas blush (menu aktif, badge berry, hover). Shade tambahan, bukan warna baru |
| `ink-muted` | #7A5A68 | **Teks role** (Admin/Tim) di bawah judul halaman: ink yang dipudarkan (saturasi & kecerahan turun). 4,9:1 di blush, 6,0:1 di putih. Tailwind `text-ink-muted` |
| `ink` | #4A1530 | **Judul & angka besar** di gaya v2 (berry sangat gelap, ±14:1 di atas putih). Turunan berry, bukan warna baru |
| `success-700` | #227650 | **Teks** hijau (badge Lunas, alert sukses) dan **tombol WhatsApp**. Shade tambahan, bukan warna baru |
| Netral | white, gray-100/200 (kartu, garis), gray-500/600 (teks sekunder), gray-900 (teks utama) | gray-400 hanya untuk ikon dan garis, **bukan teks** |

Semua token dideklarasikan di `:root` pada `resources/css/app.css` (format `R G B`) dan dipetakan di `tailwind.config.js`
(`bg-berry`, `text-berry-700`, `bg-success/15`, dst.). Termasuk gray, red, dan font (`--font-sans`).
**Jangan menulis kode warna (#…) atau nama font langsung** di Blade, CSS, atau JS; grafik membaca token lewat `getComputedStyle`.

Kontras minimum (WCAG AA): teks kecil 4,5:1, teks besar/ikon 3:1. Pasangan yang lolos:
putih di berry 4,7 · berry-700 di blush 5,4 · success-700 di success/15 4,7 · putih di success-700 5,6 · gray-500 di putih 4,8.
Pasangan yang **tidak boleh** untuk teks kecil: putih di `success` (3,4), `berry` di blush (3,8), `success` di success/15 (3,0), gray-400 di putih (2,5), putih/80 di berry (3,5).

Aturan:
- **Caramel & jasmine hanya sebagai isian** (titik status, batang, segmen, avatar) dengan teks gelap di sampingnya. Jangan dipakai sebagai warna teks.
- Merah (`red-*`) hanya untuk error, tren turun, dan tombol hapus.
- Tidak ada oranye dan tidak ada latar krem.

### Gaya v2 (gradasi & kapsul): gaya final, kerangka semua halaman

> **Catatan:** permukaan (kartu, sidebar, modal, tabel, badge, kotak ikon) di tabel berikut sudah digantikan
> **§ Gaya glass** di bawah. Yang tetap dari gaya v2: kerangka, menu aktif berry, judul besar ink + role, tipografi.

Referensi: `docs/desain/referensi-warna-v2.png` (hanya gaya warna & permukaan, bukan kontennya).
Satu kerangka untuk **semua** halaman: `<x-app-layout>` selalu memasang `<body class="gaya-v2">` (tidak ada lagi gaya v1).
Halaman tamu (login, lupa/reset password, `layouts/guest`) juga memakai `gaya-v2`: latar gradasi + panel identitas berry dan form (lihat § Halaman login).
Gaya alternatif v3 (sidebar berry, tab lekuk) **tidak dipakai**; hanya diarsipkan di branch `gaya-warna-v3`.
Semua aturannya ada di blok **Gaya warna v2** di akhir `app.css`.

| Bagian | Gaya v2 |
|---|---|
| Latar halaman | Gradasi halus blush → putih (170°, `background-attachment: fixed`), bukan warna rata |
| Kartu (`.card`, `.card-inner`) | **Putih solid**, garis `pinkmist/25`, **tanpa blur & tanpa bayangan** (kartu tidak melayang di atas konten) |
| Sidebar | Panel **putih solid**, garis `pinkmist/30`, tanpa blur & bayangan (topbar tidak punya latar) |
| **Menu sidebar aktif** | **Gradasi berry → berry-700 berkilau, sama dengan tombol Buat Pesanan** (`.side-link-aktif`), teks & ikon putih, semibold, bayangan berry tipis; badge hitungan putih dengan teks berry-700. Hover item lain: putih 75 %. Sama di semua halaman |
| Tab bersegmen & pil filter | Wadah tab: blush 50 % bergaris tipis; pil tidak aktif: putih solid bergaris `pinkmist/35`; yang aktif: gradasi berry → berry-700, teks putih. Angka di pil aktif: pil putih, teks berry-700 |
| Modal (Buat Pesanan, Bayar, Status Kirim) | `.modal-kaca`: putih 96 % + blur, sudut 24px, bayangan berry; overlay `ink/40` + blur tipis; judul ink 20px tebal |
| Judul halaman, judul kartu, angka besar | `text-ink` |
| Kotak ikon kartu statistik | Pastel berbeda per kartu: `tone="berry|pinkmist|caramel|success|jasmine"` (`.icon-box-*`). Caramel & jasmine: ikon `ink` |
| Tombol utama, pil/tab aktif, Buat Pesanan | Gradasi berry → berry-700 + kilau tipis pinkmist di tepi atas (`inset`). **Tanpa cahaya/bayangan**: tombol ada di setiap baris tabel |
| Menu sidebar aktif | Sama dengan tombol Buat Pesanan: gradasi berry → berry-700 + kilau tepi atas, teks & ikon putih |
| Grafik Omset vs Profit | **Garis + area**, satu sumbu Rupiah: Omset berry utuh dengan area bergradasi, Profit berry-700 putus-putus, pita "Bulan ini". Legenda kecil selalu tampil. Rincian di bagian Gaya glass |
| Tooltip grafik | Kartu kecil: putih, sudut 12px, garis pinkmist 45 %, judul ink tebal, titik warna seri |
| Donut Status Pembayaran | Cincin tebal bersegmen di tengah kartu, persen Lunas di tengah, daftar status di bawahnya. Rincian di bagian Gaya glass |
| Batas kaca & bayangan (R-10, R-12) | **Kaca (`backdrop-filter`) hanya di kapsul topbar dan modal.** Bayangan hanya untuk yang melayang di atas konten: kapsul topbar, modal, menu dropdown, tab draf, menu sidebar aktif. Kartu, sidebar, tab, pil, kolom: tanpa keduanya. Teks `gray-500` di dalam kartu tetap dinaikkan ke `gray-600` (cadangan kontras) agar tetap ≥ 4,5:1 |
| Tinggi kartu | Kartu yang bersebelahan dalam satu baris **sama tinggi**; isi kartu yang lebih pendek (donut) diletakkan di tengah secara vertikal |

**Layout & bentuk v2**

| Bagian | Aturan |
|---|---|
| Topbar | Tanpa bar & garis. Kapsul kaca (`.kapsul`) melayang di atas latar: kotak cari (kiri, `md+`), lalu di kanan Buat Pesanan, lonceng, chip kurs, menu akun (avatar + nama/role + ▾ mulai `xl`). Di bawah `xl` kurs tampil sebagai **kapsul ringkas** (ikon ¥ + angka, titik jasmine saat Mode Fallback); detail & ubah kurs manual ada di menu akun. HP: tombol ☰ + logo tulisan "BYROSECARRY" di kiri |
| Sidebar | Panel putih membulat `rounded-3xl`, berjarak 16px dari tepi (`sticky top-4 m-4`). HP: laci dengan bentuk sama, putih solid |
| Kartu bawah sidebar | Gaya "Upgrade to Pro" (`.kartu-promo`): kotak ikon pastel, judul tebal ink, keterangan, tombol pill bila ada aksi |
| Header halaman (`layouts/page-header`) | **Hanya judul**: h1 ink 32–44px tebal (paling dominan), **tanpa sapaan & tanpa subjudul**. **Tepat di bawah judul** (`mt-1`): role user yang login sebagai **teks biasa** "Admin"/"Tim", tanpa latar, pil, atau garis; `text-[15px] font-medium text-ink-muted`, sama untuk admin & tim; teks pembaca layar "Masuk sebagai …". Tautan kembali (detail/form) tetap di atas judul. Aksi halaman sebagai pill di sisi kanan header |
| Kartu | Radius 24px (`.card`), 20px (`.card-inner`), jarak antar kartu 20px (`gap-5`), tanpa garis pemisah antar kartu |
| Kartu statistik | Langsung di atas latar (bukan di dalam kartu), **di semua halaman** (Dashboard, Pesanan, Pelanggan), jarak 20px. ≥ 640px: ikon pastel 44px di kiri, label, angka, keterangan di kanan; HP: bertumpuk 2 kolom |
| Tabel | Menjorok di dalam kartu; kepala tabel berupa pita blush membulat |
| Lebar konten | `max-w-screen-2xl`, **rata kiri** (tanpa `mx-auto`) di topbar, header, dan semua halaman: konten mulai tepat setelah sidebar. Wadah halaman: `px-4 pb-10 pt-6 sm:px-6 lg:px-8` |

Pakai: `<x-app-layout title="…">` (+ `:back`, `back-label`, slot `actions`).

Kontras: teks putih **tidak** boleh di atas pinkmist atau campuran pinkmist–berry (putih di pinkmist ±2,1:1), karena itu
gradasi tombol dimulai dari berry (4,7:1), dan pinkmist hanya jadi cahaya. Semua teks Dashboard v2 sudah dicek ≥ 4,5:1
dengan latar terburuk (puncak blush).

### Gaya glass (semua halaman)

Gaya kaca (glassmorphism) di atas gaya v2, berlaku di **semua halaman**: Dashboard, Pesanan, Pelanggan, Katalog, Kunjungan
Pabrik, Pengguna, Profil, Terhapus, detail pesanan, semua form, invoice publik, dan login. Warna tetap palette proyek;
logika dan data tidak berubah. Latarnya (`<div className="latar-glass" aria-hidden />`) dipasang sekali di layout akar.
Token dan utilitas ada di bagian akhir `globals.css`; penerapannya di `@layer components` (`.card`, `.shell-sidebar`,
`.kapsul`, `.modal-kaca`, `.menu-kaca`, …), jadi halaman cukup memakai kelas komponen dan tidak menulis ulang `bg-white`.
Bila bagian ini bertentangan dengan aturan lama di dokumen ini (kartu putih solid, kotak ikon, badge pil, pita kepala
tabel), **bagian ini yang berlaku**. Aturan "kaca hanya di kapsul topbar dan modal" (R-10) tidak berlaku lagi.

| Token / kelas | Isi |
|---|---|
| `glass` (utilitas Tailwind `@utility`) | Putih **70 %** (HP tanpa blur: 72 %) + `backdrop-filter: blur(20px) saturate(170%)`, garis 1px putih 45 %, bayangan lembut berry + **cahaya dalam** putih (`inset 0 0 28px`), kilau (`--glass-gloss`: garis 1px putih → pinkmist di tepi atas + pantulan putih radial dari pojok kiri atas) |
| `glass-strong` | Sama, putih **84 %**. Hanya untuk yang melayang di atas halaman: menu, popover, toast, laci HP |
| `glass-diam` | Kaca **tanpa blur**, putih 97 % (`--glass-float-bg`) + kilau. Untuk permukaan yang sudah di atas/di dalam kaca lain: panel modal, menu ⋯ baris tabel |
| `glass-tepi` | **Tepi berkilau bergradasi**: `::before` 1,5px (mask), putih penuh di kiri-atas memudar ke pinkmist 35 % di kanan-bawah (`--glass-rim`). `isolation: isolate` + `z-index: -1`: di atas latar elemen, di bawah isinya; tidak mengubah `position` (sidebar tetap sticky) |
| Variabel `:root` | `--glass-bg`, `--glass-strong-bg`, `--glass-solid-bg`, `--glass-mobile-bg` (72 %), `--glass-mobile-strong-bg` (90 %), `--glass-inner-bg` (62 %, kartu di dalam kartu), `--glass-float-bg` (97 %), `--glass-edge`, `--glass-rim`, `--glass-filter`, `--glass-gloss`, `--glass-shadow`, `--glass-shadow-hover`, `--glass-shadow-float`, `--glass-radius` (28px), `--garis` (ink 10 %), `--garis-halus` (ink 6 %), `--berry-kilau`, `--berry-kilau-hover`, `--berry-tepi` |
| `.latar-glass` | Lapisan `position: fixed` di belakang konten: gradasi blush → canvas + 5 gumpalan `radial-gradient` besar yang diam: berry 26 % (kiri tengah), pinkmist 55 % (kanan atas), pinkmist 38 % di tengah (di belakang panel), caramel 62 % (kanan bawah), jasmine 60 % (bawah tengah). **Tanpa `filter: blur`**, jadi tidak membebani GPU. Area judul halaman dan logo dibiarkan terang. HP: 4 gumpalan dengan posisi lain. Tidak ikut tercetak |

| Bagian | Kelas | Gaya glass |
|---|---|---|
| Sidebar, laci HP | `.shell-sidebar` | `glass` + `glass-tepi`, sudut 28px; laci HP pekat 84 %. Kartu pengingat di dalamnya (`.kartu-promo`): gradasi blush 85 % → putih 55 %, **tanpa blur**, tanpa kotak ikon |
| Kapsul topbar, chip kurs | `.kapsul`, `.kurs-chip` | `glass` |
| Kartu / panel | `.card` | `glass` + `glass-tepi`, sudut 28px, padding 16px (HP) / 24px |
| Kartu berisi tabel, form, rincian | `.card` (`.card-pekat` hanya penanda) | **Sama 70 %** seperti kartu lain (permintaan pemilik 14 November 2026). Ikut terangkat 2px saat disorot seperti kartu lain |
| Semua kartu (sorotan) | `.card:hover` | Naik 2px + `--glass-shadow-hover` saat disorot, termasuk panel ringkasan, tabel, dan form (permintaan pemilik 14 November 2026). Hanya perangkat ber-mouse; mati di `prefers-reduced-motion` |
| Kartu di dalam kartu (barang katalog, kunjungan pabrik) | `.card-inner` | Putih 62 % **tanpa blur**, garis putih 75 %, bayangan tipis; `.card-lift` naik 2px saat disorot |
| Menu akun, popover kurs, toast, tab draf pesanan | `.menu-kaca` | `glass-strong` dengan blur, sudut 20px, bayangan `--glass-shadow-float` |
| Menu ⋯ baris tabel (di dalam kartu) | `.menu-diam` | Putih **penuh**, tanpa blur, supaya tombol di belakangnya tidak membayang |
| Modal + overlay | `.modal-latar`, `.modal-kaca` | Overlay `ink/30` + blur 8px. Panel modal **tanpa blur**, putih 97 % + kilau, sudut 28px, bayangan berry |
| Panel berry (Rincian Profit, kepala invoice) | `.kartu-berry` / gradasi `berry → berry-700` | Tanpa kilau di belakang teks putih (putih di berry 4,7:1) |
| Invoice (publik dan pratinjau) | `.invoice-kartu.card` | Kaca 70 % seperti kartu lain; saat dicetak putih solid tanpa bayangan |
| Halaman login | `.masuk-form.card.card-pekat` | Form di kartu kaca di area kanan; panel identitas berry di kiri tetap |
| Tombol utama, Buat Pesanan, pil/tab aktif | `.btn-primary`, `.topbar-utama`, `.filter-pill-active`, `.segmented-item-active` | Gradasi berry → berry-700 + kilau putih 26 % **hanya di 18 % teratas** (di atas teks) + garis dalam pinkmist di atas, berry-700 di bawah. Tombol ukuran normal diberi bayangan berry tipis; `btn-sm` tanpa bayangan |
| Tombol sekunder/outline, pil filter | `.btn-secondary`, `.btn-outline`, `.filter-pill` | Putih 70–80 % (tembus kaca). Teks outline `berry-700` |
| Logo "BYROSECARRY", tautan berry kecil | `text-berry-700` | Berry murni di atas kaca hanya 4,1:1, jadi teks kecil berwarna selalu `berry-700` |
| Fokus | `:focus-visible` | Satu tanda saja, tidak bergaris ganda. Tombol/tautan: satu garis 2px berry-700 berjarak 2px. Kotak isian (input, select, textarea): tepinya sendiri menjadi berry + cahaya lembut 3px (`berry/16`), tanpa garis kedua |

#### Tanpa kotak ikon di judul

Judul kartu, bagian form, popup, dan modal **cukup teks**: `card-title` 17px tebal `ink` (sedikit lebih tegas dari
sebelumnya) + `card-subtitle` 13px `ink-muted`. Komponen `Card` tidak lagi menerima `icon`. Ikon yang **punya fungsi**
tetap: menu sidebar, ikon di dalam tombol (termasuk tab draf pesanan), ikon ⓘ, ikon keadaan kosong, ikon kecil di samping
isian kartu kunjungan pabrik, placeholder foto, dan lingkaran ¥ di chip kurs.

#### Tata letak

- **Badan halaman** memakai `<PageBody>` (`.halaman` + `.halaman-isi`): tepi kiri/kanan sama dengan topbar dan judul
  halaman (16/24/32px), lebar konten maks. 1536px, **jarak antar panel 16px (HP) / 24px** di semua halaman. Baris panel
  memakai `.halaman-grid` dengan jarak yang sama. Wadah kosong tidak menambah jarak.
- Padding dalam panel seragam: 16px (HP) / 24px. Skala jarak kelipatan 4/8px.
- Panel dalam satu baris sama tinggi (grid). Kepala halaman: judul + role di kiri dan tombol aksi di kanan **sejajar
  vertikal di tengah** (`items-center`).
- Form (`max-w-3xl`) rata kiri di bawah judul; halaman form tidak punya tombol di kepala halaman.
- Diuji di 1440, 1280, 1024, 768, dan 390px: tidak ada elemen yang keluar layar atau tumpah dari sel/kartunya.

#### Panel ringkasan (`RingkasanPanel`)

Satu panel kaca (`.ringkasan`), kolom dipisah garis tipis `ink/12`. Tanpa kotak ikon dan tanpa pil. Dipakai Dashboard,
Tabel Pesanan, dan Daftar Pelanggan. Hierarki teks sama di semua panel: **label kecil `ink-muted`** (14px/500), **angka
besar `ink`** (tebal, tabular-nums), **teks pendukung kecil `ink-muted`** (12px). Tanpa huruf kapital semua.

| Halaman | Kolom → teks pendukung (semuanya dari data asli) |
|---|---|
| Dashboard | **Uang masuk** (lebar, angka terbesar): "Rp … bulan ini" + sparkline caramel 6 bulan, ⓘ definisi · **Profit** (lebar, admin saja): "Rp … bulan ini" + sparkline pinkmist, ⓘ · Modal di China: "≈ Rp … di kurs hari ini" · Pesanan aktif: "7 lunas · 4 DP" · Pelanggan: "{n} baru bulan ini", seluruh kolom tautan ke Daftar Pelanggan |
| Tabel Pesanan | Pesanan bulan ini · Tagihan bulan ini (tren atau keterangan) · DP menunggu pelunasan: "Sisa Rp …" · Belum lunas: "Rp …" |
| Daftar Pelanggan | Total pelanggan: "Otomatis masuk dari pesanan" · Pelanggan baru bulan ini (tren atau bulan) · Repeat order: "≥ 2 pesanan" |

- **Tren** (`Tren`): kalimat biasa, panah kecil + "naik 12,5%" / "turun 12,5%" berwarna (`success-700` naik, `red-700`
  turun) lalu "dari bulan lalu" `ink-muted`; persen bulat tanpa ",0" ("naik 100%"); tidak berubah: "Sama dengan bulan lalu".
  Hanya dari data nyata; tanpa pembanding, yang tampil keterangan biasa.
- **Lebar mengikuti panel** (`@container ringkasan`): panel sempit = grid 2 kolom dengan garis pemisah (Dashboard: Uang
  masuk & Profit di baris atas; kolom terakhir yang sendirian selebar penuh); panel cukup lebar = satu baris (3 kolom
  ≥ 544px, 4 kolom ≥ 800px, 5 kolom ≥ 896px). Ukuran angka memakai `cqi`, dan angka panjang
  (miliaran) mengecil sendiri mengikuti lebar kolomnya (`--muat`), jadi tidak pernah melewati garis pemisah atau turun baris.
- **Angka sejajar baseline** antar kolom walau ukurannya berbeda (penyangga tak terlihat seukuran angka terbesar).
- **Sparkline**: SVG statis dari server (tanpa library, tanpa sumbu), garis 2px + titik berry bulan berjalan; caramel
  berisi area bergradasi. Gambarnya `aria-hidden`; nilai per bulan dibacakan lewat teks sr-only.
- **ⓘ (`InfoTip`)**: terbuka saat hover, fokus keyboard, dan diketuk (HP); Esc atau ketuk di luar menutup. Terhubung
  `aria-describedby`. Kotak putih solid, teks gray-700 13px. Target sentuh HP 44px.
- Tim tidak menerima kolom, sparkline, maupun data profit.
- Pengecualian § 6 "titik tengah": "7 lunas · 4 DP" sengaja memakai titik
  tengah sesuai permintaan pemilik.

#### Status = titik warna + teks

Status pembayaran, pengiriman, negosiasi pabrik, role, dan akun aktif tidak lagi berupa pil berlatar. Komponen `Badge`
(dan `BayarBadge`/`KirimBadge`) merender `.status`: **titik 8px** berwarna + teks 12px/500 `gray-800`. Warna hanya di
titik, jadi kontras teks tidak bergantung pada warna status. DP tetap menampilkan nominalnya ("DP Rp 100.000").

| Variant | Titik | Dipakai untuk |
|---|---|---|
| `success` | success | Lunas, Selesai, Deal, Aktif |
| `jasmine` | jasmine | Belum Lunas, Negosiasi, Mode Fallback kurs |
| `caramel` | caramel | DP, role Tim |
| `berry` / `solid` | berry | Tahap pengiriman berjalan, Survei, role Admin, pelanggan baru |
| `neutral` | gray-300 | Menunggu Pembelian, Dibatalkan, Tidak Lanjut, Nonaktif, Diarsipkan |
| `dark` | gray-700 | Refunded |
| `danger` | red-600 | Format WA salah |

Yang tetap pil: hitungan di pil filter dan di menu sidebar, lonceng DP, dan label kategori di atas foto katalog.

#### Tabel

- `table.tabel` + `thead.table-head` + `tbody.table-body` + `tr.table-row`, selalu di dalam kartu.
- **Kepala tanpa latar**: label 12px/500 `ink-muted`, huruf biasa, garis bawah 1px `ink/10`.
- **Baris lega**: padding sel 16px atas-bawah, 12px kiri-kanan; pemisah baris 1px `ink/6`.
- **Sorotan baris halus**: `blush/45` dengan sudut membulat di kedua ujung baris.
- Tabel melebar 12px ke kiri dan kanan isi kartu, jadi teks kolom pertama sejajar judul kartu dan sorotan baris punya
  ruang di kedua sisi.
- Aturan kolom, aksi, dan "Belum diisi" di § 5 Tabel tetap berlaku.

#### Status Pembayaran (diagram lingkaran, 15 November 2026)

Komponen server `StatusBayarBar`: donut **SVG** tanpa library grafik, jadi Dashboard tim tidak mengunduh kode grafik.
Bentuk mengikuti contoh pemilik (cincin tebal bersegmen), dengan warna palette.
- **Donut 176px** di tengah kartu: **cincin tebal** (viewBox 120: jari-jari luar 56, dalam 34), jalur `ink` 6 %, satu
  segmen per status yang ada isinya, **sudut segmen membulat 4** (path sektor dikecilkan 4 lalu digaris tepi 8 sewarna
  dengan sambungan bulat), **celah 3,5** antar segmen, mulai jam 12 searah jarum jam. Warna status tetap (Belum Lunas
  jasmine, DP caramel, Lunas success, Dibatalkan gray-300, Refunded gray-700). Donut `aria-hidden`; angka ada di daftar.
- **Tengah**: persen Lunas besar (28px `ink`, menghitung naik) + "lunas dari {n} pesanan". Menyorot segmen atau
  barisnya mengganti tengah ke persen dan nama status itu (pengganti tooltip).
- **Daftar 5 baris** di bawahnya: **kotak warna** kecil membulat, nama status, jumlah, persen, dan total tagihan Rp per
  status (bukan profit, aman untuk tim). Tiap baris tautan ke Tabel Pesanan terfilter (`/orders?status_bayar=…`).
- Menyorot baris atau segmen: segmennya **membesar 4,5 %**, segmen lain meredup 30 %. Baris status tanpa pesanan
  (tanpa segmen) tidak meredupkan donut dan tidak mengganti tengahnya.

#### Grafik Omset vs Profit (garis + area, 15 November 2026)

- **Satu sumbu Rupiah** di kiri untuk kedua seri (profit adalah bagian dari omset; dua sumbu berbeda skala membuat
  profit tampak menyalip omset).
- **Omset**: garis `berry` utuh 2,5px + area bergradasi `berry` 20 % → 0 % ke dasar grafik. **Profit**: garis
  `berry-700` putus-putus (5/5) 2px + area samar `berry-700` 7 % → 0 %. Keduanya **monotone** (lengkung tidak pernah
  melewati titik datanya), tanpa titik kecuali saat disorot. Tiap bulan satu kolom sama lebar dengan titik di tengahnya.
- **Pita "Bulan ini"**: satu kolom utuh bulan berjalan, sudut membulat 12px, latar `ink` 4,5 % (angkanya belum
  final), label "Bulan ini" 12px `ink-muted` di tengah atas bila muat (HP: pita saja). Tooltip bulan itu: "Nov 2026 · bulan ini".
- **Sumbu** (`sumbuRupiah`, `angkaSumbu`): 3–4 angka bulat dari 0, `ink-muted` 12px, tanpa judul sumbu, lebar tetap
  52px. Profit negatif: sumbu turun secukupnya tanpa angka di batas bawah. Kisi `ink` 7 %, garis nol `ink` 20 %. Label
  bulan pendek ("Jun"); tahun di tooltip.
- **Legenda kecil selalu tampil**: potongan garis utuh "Omset" dan putus-putus "Profit" (13px `ink-muted`); keterangan
  lengkap untuk pembaca layar.
- **Sorot/ketuk**: garis bantu vertikal putus-putus + titik di kedua garis + **tooltip kartu kecil** (putih solid) berisi
  bulan, Omset, Profit dalam Rupiah penuh. Keyboard: grafik bisa difokus; panah kiri/kanan, Home, End berpindah bulan
  (dibacakan lewat `aria-live`), Esc melepas sorotan. Semua angka juga ada di `aria-label` kanvas.
- Belum ada data (6 bulan semua 0): keadaan kosong "Belum ada data pesanan".

#### Animasi grafik

Sekali saat halaman dibuka, ±600–900 ms, ease-out, berurutan:
- **Sparkline**: garis tergambar kiri → kanan (700 ms), lalu titik bulan berjalan muncul.
- **Garis Omset & Profit**: tergambar kiri → kanan bersama (760 ms, mulai 80 ms). Selesai ±900 ms (wadah grafik
  diberi `data-siap`).
- **Donut status**: cincin tersapu searah jarum jam dari jam 12 (mask, 820 ms mulai 80 ms); angka tengah muncul dan
  menghitung naik.
- **Data berubah** (Muat ulang, setelah simpan, filter): garis, sparkline, dan lebar segmen **bergeser halus dari
  nilai lama** (450–500 ms; bentuk segmen donut lewat CSS `d`), bukan animasi ulang dari nol. Elemen yang sama dipakai terus.
- Tidak diulang saat hover atau ubah ukuran jendela. Setelah login menunggu splash selesai.
- `prefers-reduced-motion`: semua mati, langsung tampil di keadaan akhir.
- Ringan: hanya `transform`, `clip-path`, `opacity`, dan `stroke-dasharray`.

Pengaman:
- **Maks. 1 lapis blur per area.** Tidak ada elemen ber-blur di dalam elemen ber-blur: kartu dalam, tooltip, menu baris,
  dan panel modal memakai kaca tanpa blur. Wadah modal **tidak boleh beranimasi opacity**: itu membuatnya menjadi
  backdrop root sehingga blur overlay tidak mengenai halaman (yang beranimasi overlay dan panelnya).
- **Fallback solid:** `@supports not (backdrop-filter)` dan `@media (prefers-reduced-transparency: reduce)` mengganti semua
  latar kaca dengan putih solid, `--glass-filter: none`, tepi `pinkmist/35`.
- **HP (< 640px):** kartu tidak diberi blur (kaca pekat 72 %/90 %). Blur hanya di kapsul topbar, laci, menu, toast, dan
  overlay modal.
- **Kontras** diukur dari piksel (teks dibuat transparan, ambil piksel latar terburuk di kotak teks) di tiap halaman,
  1440px dan 390px, admin dan tim, termasuk login dan invoice: semua teks ≥ 4,5:1 (terendah 4,7: teks putih menu sidebar
  aktif di atas berry). Angka sumbu grafik: kiri 5,9, kanan 5,8, label bulan 5,2. Teks `berry` (#D5306D) kecil tidak
  dipakai di atas kaca; pakai `berry-700`. Teks putih tidak boleh di atas bagian tombol yang terkena kilau.

### Halaman login (`layouts/guest` + `auth/login`)

| Bagian | Aturan |
|---|---|
| Layout | **Split** di `lg`: kiri ±45 % panel identitas (`.panel-identitas`, sticky setinggi layar), kanan form `max-w-sm` di tengah area (sedikit di atas pusat: `lg:mb-[10vh]`), tanpa kartu. HP: panel jadi header **160px** di atas, form langsung di bawahnya |
| Panel identitas | Gradasi berry-700 → berry, pinkmist hanya di ujung (desktop 160°, HP vertikal 180°). Bentuk blur lembut (`.panel-bulatan`, blur 56px) **di sudut, jauh dari teks**: desktop pinkmist kanan atas, jasmine kanan bawah, caramel kiri bawah; HP hanya satu caramel kecil di bawah teks. Isi: "BYROSECARRY" putih maks. 72px, mengecil mengikuti lebar panel (HP 40px) + tagline 1 baris "Tracking & operasional jastip China → Indonesia". Tanpa ilustrasi, testimoni, atau angka |
| Kontras teks putih | Diukur dari piksel latar di belakang teks (teks dibuat transparan, ambil piksel paling terang): desktop judul 5,2:1 · tagline 5,0:1; HP judul 5,8:1 · tagline 4,8:1. Jangan memindah bentuk blur ke belakang teks |
| Form | Judul "Masuk" ink 36px + subjudul "Masuk ke dashboard BYROSECARRY". Kolom 48px dengan ikon di dalam (surat, gembok); tombol mata tampil/sembunyikan password (`aria-label` & `aria-pressed` ikut berganti). Peringatan **Caps Lock aktif** (pil jasmine/60, teks ink) di bawah kolom password. Error di bawah kolom terkait, `text-berry-700`, kolom bergaris berry-700 + `aria-invalid`/`aria-describedby`. Tombol "Masuk" selebar form (`btn-primary`, gradasi berry), saat dikirim: "Masuk…" + nonaktif (`data-memuat`). "Ingat saya" dan "Lupa password? Hubungi admin untuk reset." tetap ada |
| Gerak | Satu momen masuk: merek lalu form naik 14px + blur 4px → normal (600/520ms, ease-out). Mati di `prefers-reduced-motion` |

### Aksesibilitas & sentuhan (hasil audit 001)

| Bagian | Aturan |
|---|---|
| Judul tab | Unik per halaman: `"<judul halaman>, BYROSECARRY"` (dari `title` di `x-app-layout`; halaman tamu: `judul` di `x-guest-layout`, mis. "Masuk") |
| Kursor | Diset sekali di base layer `app.css`: `cursor: pointer` untuk semua kontrol aktif (`a[href]`, `button`, `select`, `summary`, `label[for]`, label pembungkus checkbox/radio, checkbox, radio, input file, `role=button/tab/switch`); `cursor: not-allowed` untuk yang nonaktif. Jangan menambah `cursor-*` per komponen |
| Target sentuh HP | Di bawah 640px setiap kontrol **minimal 44×44 px**: tombol, tombol ikon (`.btn.p-0`), pil, tab, kolom, select, kapsul diperbesar lewat `min-height`/`min-width`. Tautan teks kecil (kode pesanan, "Buka basis data", tautan kembali, logo HP) memakai kelas **`tautan-sentuh`**: area sentuh diperluas lewat `::after` tanpa menggeser layout. Kontrol baru wajib lolos aturan ini |
| Error grafik | Grafik & donut Dashboard: bila Chart.js gagal dimuat, skeleton diganti pesan "Grafik gagal dimuat…" + tombol **Muat ulang** (`role="alert"`) |
| Ikon | Heroicons outline (MIT) digambar sendiri di `x-icon`: garis 1,5px membulat yang **sama tipisnya dengan Instrument Sans** sehingga ikon tidak lebih berat dari teks label; set ini dipilih karena lengkap untuk istilah operasional (truk, koper/bag, gembok, yen) tanpa paket tambahan. Ikon wajib relevan dengan isi; bila tidak ada yang cocok, tanpa ikon |

## 2. Layout

```
┌───────────── sidebar 256px (rona pink)┬─────────── topbar (sticky, gradasi pinkmist → blush) ────────────┐
│ BYROSECARRY (logo tulisan)          │ ← kembali (opsional)                    [🔍 cari…]  [+] [🔔] (A) │
│                                      │ Judul Halaman (24px bold)                                         │
│ OPERASIONAL                          ├───────────────────────────────────────────────────────────────────┤
│ ▣ Dashboard                          │                                     [aksi halaman di kanan]       │
│ ▣ Pesanan                    (4)     │ ┌ card ───────────────────────────────────────────────────────┐   │
│ ▣ Pelanggan                          │ │ …                                                            │   │
│ KEUANGAN (admin) / ADMINISTRASI      │ └──────────────────────────────────────────────────────────────┘   │
│ AKUN                                 │                                                                   │
│ [kartu pengingat di bawah]           │                     latar halaman: canvas                         │
└──────────────────────────────────────┴───────────────────────────────────────────────────────────────────┘
```

- **Sidebar** (`layouts/sidebar.blade.php`): panel putih 256px membulat, berjarak dari tepi layar (lihat § Gaya v2).
  - **Logo**: tulisan "BYROSECARRY" saja (`x-application-logo`: 18px bold berry, tracking rapat), **tanpa ikon kotak ✦**, sama di sidebar, topbar HP, halaman login (24px), dan splash. Favicon tetap.
  - Label grup: 12px, huruf biasa (bukan kapital), `gray-600`.
  - Item: 14px, ikon 20px. **Item aktif: gradasi berry berkilau seperti Buat Pesanan, teks & ikon putih, semibold, bayangan berry tipis** (`.side-link-aktif`).
  - **Badge hitungan** di kanan item: pil putih; teks berry-700 saat item aktif.
  - Di bawah ada satu kartu pengingat bergaya "Upgrade to Pro" (`.kartu-promo`).
  - Layar < 1024px: sidebar menjadi laci (tombol ☰ di topbar).
- **Topbar** (`layouts/topbar.blade.php`): kapsul melayang tanpa bar (lihat § Gaya v2). Hanya lonceng pengingat DP sebagai tombol ikon; jangan tambah ikon tanpa fungsi nyata.
- **Header halaman** (`layouts/page-header.blade.php`): tautan kembali (opsional), judul besar ink + role (Admin/Tim) sebagai teks kecil ink-muted di bawahnya, dan **aksi halaman** (Tambah, Ekspor, dll.) sebagai pill di kanan (slot `actions`). Tidak ada sapaan maupun subjudul.
- **Konten**: `max-w-screen-2xl` rata kiri, padding 16/24/32px (hp/tablet/desktop), jarak antar-kartu 16–20px.
- Tidak boleh ada scroll horizontal di lebar berapa pun (cek 375, 768, 1024, 1440px).

## 3. Bentuk: radius, garis, bayangan, jarak

| | Nilai |
|---|---|
| Radius kartu, modal, kartu dalam | `rounded-2xl` (16px) |
| Radius tombol, input, kotak ikon | `rounded-xl` (12px); tombol kecil `rounded-lg` |
| Radius pil, badge, avatar, kotak cari topbar | `rounded-full` |
| Garis | 1px `gray-100` (pemisah, kartu dalam), `gray-200` (input, tombol sekunder), `pinkmist` (aksen) |
| Bayangan | Hanya untuk elemen yang melayang: modal & popover/menu `shadow-xl`, tab draf, kapsul topbar, menu sidebar aktif. Kartu & tombol: tanpa bayangan |
| Jarak | Kelipatan 4px. Isi kartu 16px (hp) / 20px. Antar-kartu 12–16px. Antar-kontrol 8px |

## 4. Tipografi (Instrument Sans)

**Font:** Instrument Sans versi variable (satu file untuk bobot 400–700), di-host sendiri dari npm
`@fontsource-variable/instrument-sans`, di-import di `resources/css/app.css` dan ikut ter-bundle ke `public/build`
(jalan **offline**, tanpa Google Fonts atau CDN lain). Token `--font-sans` di `:root` → `fontFamily.sans` di `tailwind.config.js`.
Jangan menambah `<link>` font di layout.

| Bobot | Dipakai untuk | Kelas |
|---|---|---|
| 400 | Teks isi, keterangan, isi tabel | (default) |
| 500 | Label form, menu sidebar, label grup, kepala tabel | `font-medium` |
| 600 | Judul kartu, tombol, badge (12px agar tetap terbaca) | `font-semibold` |
| 700 | Angka besar kartu statistik, judul halaman | `font-bold` |

| Elemen | Ukuran / tebal |
|---|---|
| Judul halaman (topbar) | 24px / 700 (HP: 18px, boleh 2 baris) |
| Angka statistik | 30px / 700 (HP: 18px) |
| Judul kartu | 14–16px / 600 |
| Teks isi, tabel | 14px / 400 |
| Label kecil, keterangan, kepala tabel | 12px; kepala tabel 500 `gray-600`, **huruf biasa, tanpa spasi huruf lebar** |
| Terkecil yang boleh | 11px (keterangan chip kurs, badge Mode Fallback). Jangan di bawah 11px |

- **Angka tabular:** `font-variant-numeric: tabular-nums` aktif di `body`, jadi semua digit (uang, kurs, Yuan, kolom angka tabel)
  sama lebar dan rata ke bawah. Font mendukung fitur `tnum`. Jangan dimatikan per elemen.
- Uang selalu `whitespace-nowrap`: `Rp 1.234.567` dan `¥ 1.234,00` (lihat `App\Support\Format`).
- Bahasa UI: Indonesia.

## 5. Komponen

| Komponen | Pakai untuk | Contoh |
|---|---|---|
| `<x-app-layout>` | Kerangka halaman (sidebar + topbar) | `<x-app-layout title="Pesanan" :back="route('orders.index')" back-label="Tabel Pesanan">` + `<x-slot name="actions">` |
| `<x-card>` | Semua wadah konten | `<x-card icon="tag" title="Info Barang" subtitle="…">…</x-card>` · `:inner="true"` untuk kartu di dalam kartu |
| `<x-stat-card>` | Angka ringkasan | `<x-stat-card icon="bag" label="Pesanan bulan ini" :value="12" :trend="8.1" />` |
| `<x-badge>` | Status, label, tren | `<x-badge variant="success">Lunas</x-badge>` |
| `<x-status-badge>` | Status bayar/kirim pesanan | `<x-status-badge type="bayar" :order="$order" />` |
| `<x-button>` | Semua tombol & tautan berbentuk tombol | `<x-button variant="primary" icon="plus" :href="…">Tambah</x-button>` |
| `<x-table>` | Tabel data dalam kartu | `<x-table><x-slot name="head">…</x-slot> …baris… </x-table>` |
| `<x-filter-pills>` | Filter status dengan jumlah | daftar `['label','count','url','active']` |
| `<x-empty-state>` | Tampilan data kosong | `<x-empty-state icon="bag" title="Belum ada pesanan" />` |
| `<x-icon>` | Ikon garis 1.5px | `<x-icon name="truck" class="h-4 w-4" />` |

### Kartu statistik (`x-stat-card`)
> Digantikan **panel ringkasan** (§ Gaya glass → Panel ringkasan): tanpa kotak ikon dan tanpa pil. Aturan tren dari data nyata tetap berlaku.

Kotak ikon 36px (`blush`/`berry`) → label 14px `gray-500` → angka 30px bold → pil.
- `trend` > 0: pil hijau `↑ 8,1%` · `trend` < 0: pil merah `↓ 4,3%` · `trend` = 0: pil abu `0%`.
- Tanpa `trend`: isi pil dengan keterangan singkat lewat slot `pill`, misalnya "1 Lunas, 1 DP".
- Di HP (< 640px) kartu statistik tampil 2 kolom: kotak ikon dan label sebaris, angka 18px di bawahnya, agar tabel cepat terlihat.
- Tren hanya dihitung dari data nyata (contoh: bulan ini dibanding bulan lalu). Jangan menampilkan angka karangan.

### Badge (`x-badge`): pil lembut, latar pucat, teks tegas
> Digantikan **titik warna + teks** (§ Gaya glass → Status). Tabel variant di bawah tinggal sebagai riwayat.

| Variant | Tampilan | Contoh pemakaian |
|---|---|---|
| `success` | latar success/15, teks success-700 | Lunas, Selesai, Deal, Aktif |
| `jasmine` | latar jasmine, teks gray-900 | Belum Lunas, Negosiasi |
| `caramel` | latar caramel, teks gray-900 | DP |
| `berry` | latar blush, teks berry-700 | Tahap pengiriman berjalan, kategori, role Tim |
| `solid` | latar berry, teks putih | Role Admin |
| `neutral` | latar gray-100, teks gray-600 | Menunggu Pembelian, Dibatalkan, Nonaktif |
| `dark` | latar gray-700, teks putih | Refunded |
| `danger` | latar red-50, teks red-600 | Tren turun, error |

### Tombol (`x-button`)
| Variant | Untuk |
|---|---|
| `primary` (berry, putih) | Satu aksi utama per area: Simpan, Tambah, Bayar. **Semua tombol Ekspor** (Excel & Rekap Keuangan) juga primary agar seragam di setiap halaman |
| `secondary` (putih, garis gray-200) | Batal, Lihat sebagai Pelanggan |
| `outline` (putih, garis pinkmist, teks berry) | Aksi kedua yang tetap menonjol: Status Kirim, Ubah |
| `ghost` (tanpa latar) | Aksi ringan: Reset, Ubah/Hapus di kartu |
| `success` (latar success-700, teks putih) | WhatsApp |
| `danger` (ghost merah saat hover) | Hapus |

Ukuran: `md` (default, 40px) dan `sm` (32px, di tabel/kartu). Ikon di kiri teks, 16px.

### Tombol ikon (`x-icon-button`): kurangi tulisan, tapi jangan memaksakan
Pakai ikon saja **hanya** bila simbolnya umum dan tidak bisa salah arti:

| Ikon | Arti | Dipakai di |
|---|---|---|
| `trash` (tempat sampah) | Hapus | Baris barang di modal, kartu katalog & pabrik |
| `pencil` | Ubah | Kartu katalog & pabrik, daftar pengguna, chip kurs (admin) |
| `copy` → `check` | Salin → tersalin (2 detik) | Link invoice di detail pesanan |
| `whatsapp` (logo WA, tombol hijau `variant="success"`) | Chat / kirim tagihan via WhatsApp | Pelanggan, tabel Pesanan, Pesanan Terbaru (dashboard), detail pesanan (`size="md"`). Nomor salah: `:disabled="true"` abu-abu, tooltip menjelaskan alasannya |
| `x` | Tutup | Modal, toast |
| `ellipsis` (⋯) | Aksi lain | Tabel pesanan |

Tetap **pakai teks** untuk aksi utama atau yang simbolnya ambigu: Bayar, Simpan, Buat Pesanan, Tambah Item, Ekspor Excel,
Tautan China, Hitung / Pesan, Cari, Reset, Lihat sebagai Pelanggan.

Aturan: setiap tombol ikon wajib punya `label` (jadi tooltip `title` dan `aria-label` untuk pembaca layar), area klik 32×32px,
cincin fokus sama dengan tombol lain. Hapus memakai `variant="danger"` (abu-abu, merah saat disorot) dan tetap minta konfirmasi.
`<x-icon-button icon="trash" :label="'Hapus '.$item->judul" variant="danger" type="submit" />`

### Tabel (`x-table`)
- Selalu di dalam `x-card`, menempel tepi kartu (tanpa garis luar).
- Kepala: 12px/500 `ink-muted`, huruf biasa, tanpa latar, garis bawah `ink/10`. Baris lega (16px), dipisah `ink/6`, hover `blush/45` (§ Gaya glass → Tabel).
- Kolom pertama: teks utama tebal + keterangan 12px (avatar inisial boleh untuk pelanggan; jangan ikon hiasan yang sama di tiap baris).
- Kolom aksi di kanan, **satu baris**: 1–2 aksi tersering tampil sebagai tombol `sm` (mis. WA, Bayar), aksi lain masuk menu **⋯**.
- Sel kosong ditulis **"Belum diisi"** (abu-abu), bukan tanda strip.
- **Tabel Pesanan** (kolom detail): Kode pesanan · Tanggal · Pelanggan (nama, WA, barang) · Yuan · Tagihan IDR (+ sisa bila DP) ·
  Pembayaran · Pengiriman (+ resi) · Aksi. Kolom digabung bertahap agar tidak pernah perlu digeser:
  ≥ 1440px semua terpisah; 1280–1439 tanggal di bawah kode & Yuan di bawah tagihan; 768–1279 tagihan di bawah kode,
  Pembayaran + Pengiriman jadi satu kolom Status; HP semua di kolom pertama.
- Responsif: kolom kurang penting disembunyikan bertahap (`hidden md:table-cell`) dan isinya dipindah ke bawah kolom pertama. **Tidak boleh ada scroll horizontal.**

### Filter & tab
- Filter status = pil berisi jumlah (`x-filter-pills`), pil aktif `berry` solid. Di layar kecil pil turun ke baris berikutnya, tidak dipotong.
- Pilihan dua tampilan (mis. Pesanan / Pelanggan) = tab bersegmen (`segmented`).

### Form & modal
- Form dibagi per bagian dengan kartu berjudul teks (tanpa ikon, `pekat`), rata kiri di bawah judul, maks. `max-w-3xl`.
- Input `field` (rounded-xl, garis gray-200, fokus berry). Label 14px/500, error 12px merah.
- **Input angka uang/Yuan** memakai `type="text"` + `inputmode` (bukan `type="number"`) agar format Indonesia terbaca benar:
  Rupiah "25.000" / "Rp 25.000" = 25000; Yuan "12,5" / "1.234,50" = 12,5 / 1.234,5. Di bawah kolom tampil cara sistem membacanya
  ("= Rp 25.000"). **Qty dan Fee %** tetap `type="number"` (ada tombol naik/turun, langkah 1) karena angkanya kecil
  dan tidak memakai pemisah ribuan. **Huruf ditolak saat diketik atau ditempel**: Harga ¥ & Ongkir hanya menerima angka, titik,
  koma ("Rp 25.000" yang ditempel menjadi "25.000"); No. WhatsApp hanya angka, +, -, spasi, kurung; Qty & Fee menolak e/+/-.
  Bila ada karakter yang dibuang, tampil keterangan singkat di bawah kolom. Batas panjang & angka di browser sama dengan validasi server (`maxlength`, maks. 50 barang, total ≤ Rp 9.999.999.999.999).
- Galat dari server ditampilkan di kolom yang bermasalah; pesan galat umum memakai `role="alert"` dan menerima fokus.
  Galat jaringan menjelaskan apa yang terjadi dan apa yang harus dilakukan; isian tidak pernah hilang karena galat.
- **Input foto** (`x-photo-input`, form Katalog & Kunjungan Pabrik): pratinjau + tombol **Pilih/Ganti Foto** (outline). Saat ada foto, di sampingnya **tombol ikon tempat sampah** (`x-icon-button` outline 40px, label & tooltip "Hapus foto"). Klik → pratinjau langsung jadi placeholder, muncul tombol **Urungkan** dan keterangan "Foto akan dihapus saat disimpan."; foto tersimpan baru dihapus dari server saat form disimpan (`hapus_foto=1`). Tidak ada checkbox "Hapus foto".
- Modal: `.modal-kaca` (putih 97 %, sudut 28px) di atas overlay buram. Header: judul + keterangan + tombol tutup (×), tanpa kotak ikon. Tombol di kanan bawah: Batal (`secondary`) lalu aksi utama (`primary`).
- **Minimize modal Buat Pesanan:** tombol **minimize** (ikon garis) di header (juga ✕, Esc, klik di luar) menutup modal **tanpa menghapus isian**.
  Draf tampil sebagai **tab kecil di pojok kiri bawah** (di desktop mulai setelah sidebar, di HP selebar layar):
  ikon tas, "Draf pesanan", ringkasan "Nama, N barang, Rp total", tombol **Lanjutkan**, dan ikon tempat sampah **Buang draf** (dengan konfirmasi).
  Draf disimpan di browser **per akun** (`localStorage`, kunci `jc-draf-pesanan:{id akun}`), jadi tetap ada setelah pindah halaman,
  refresh, atau browser ditutup. Draf hilang hanya bila dibuang atau pesanan berhasil disimpan. "Hitung / Pesan" dari katalog
  **menambahkan** barang ke draf yang ada, tidak menimpanya.

## 5b. Gerak (micro-interaction)

Prinsip: gerak hanya untuk **menjelaskan perubahan** (apa yang baru, apa yang tersimpan, angka mana yang berubah).
Tanpa library baru: Alpine.js (`x-transition`), kelas di `resources/css/app.css`, helper `resources/js/motion.js`, animasi bawaan Chart.js.

| Token (`:root`) | Nilai | Untuk |
|---|---|---|
| `--dur-micro` | 150ms | Tekan tombol, menu ⋯ |
| `--dur-short` | 200ms | Hover kartu, warna badge/tombol, baris item baru, popup |
| `--dur-long` | 250ms | Kartu dashboard muncul bertahap |
| `--ease-out` | cubic-bezier(0.22, 1, 0.36, 1) | Semua gerak masuk. Keluar memakai `ease-in` ±150ms |

| Interaksi | Perilaku | Di mana |
|---|---|---|
| **Toast** | Pesan `session('status')` muncul di pojok kanan bawah, naik 8px + fade 200ms, hilang sendiri setelah **3 detik**; berhenti saat disorot mouse atau fokus keyboard; ada tombol tutup. Tanpa JS pesan tetap tampil sebagai teks. | `x-toast` di layout; event `window.dispatchEvent(new CustomEvent('toast', { detail: { message } }))` |
| **Pesanan berhasil disimpan** | Di modal: lingkaran hijau muncul dari skala 0,6 (200ms), cincin menyebar **sekali** lalu hilang (450ms), centang tergambar (250ms), lalu pesan, total, dan tombol naik bertahap (jeda 50ms). Total ±550ms, tanpa pantulan. Fokus pindah ke "Buat Pesanan Lain". Toast "Pesanan … tersimpan." baru muncul saat modal ditutup, supaya tidak dobel. | `anim-success-pop`, `anim-check-draw`, `anim-fade-up` |
| **Kedip baris** | Baris pesanan yang baru diubah (Bayar / Status Kirim) berlatar blush sekali (±1 detik total), lalu kembali normal. Hanya sekali setelah redirect. | flash `highlight` → kelas `row-flash` |
| **Item baru di modal** | Baris dari "+ Tambah Item" turun 6px + fade 200ms. Baris yang sudah ada tidak bergerak. | `anim-item-in` |
| **Angka total di modal** | Total Tagihan & Total Modal Yuan mengejar nilai baru dalam 200ms (bukan langsung lompat). | `tween()` di `order-modal.js` |
| **Modal & popup** | Latar fade 200ms; panel scale 0,97 → 1 + fade. Tutup 150ms. | `x-transition`, `anim-pop-in` |
| **Menu ⋯** | Scale 0,95 → 1 + fade 150ms dari pojok kanan atas. | tabel Pesanan |
| **Count-up dashboard** | Angka 5 kartu statistik naik dari 0 **sekali saat dimuat**, 600ms ease-out; teks akhir persis sama dengan format server. | `x-countup` (prop `count` + `format` di `x-stat-card`) |
| **Grafik** | Animasi masuk bawaan Chart.js 600ms `easeOutCubic` (batang tumbuh, donut berputar). | `dashboard-charts.js` |
| **Kartu muncul bertahap** | Kartu dashboard naik 6px + fade, jeda 40ms per kartu, **hanya kunjungan pertama dalam satu sesi browser**. | `data-reveal` + `--i`, kelas `reveal-once` |
| **Hover kartu** | Kartu yang bisa ditindaklanjuti (katalog, kunjungan pabrik) naik 2px + bayangan halus; sama saat ada fokus di dalamnya. Panel ringkasan tidak ikut agar tidak terlihat seperti bisa diklik. | `card-lift` |
| **Tekan tombol** | Mengecil ke 0,98 selama ditekan, 150ms. | semua `.btn*` |
| **Badge & pilihan status** | Warna berpindah halus 200ms. | `x-badge`, opsi di popup Bayar |

Aturan:
- Hanya `transform`, `opacity`, dan warna yang dianimasikan. **Jangan** animasikan `width`, `height`, `top`, `left`.
- **Tidak boleh:** animasi saat scroll, parallax, efek memantul/pegas, animasi berulang terus-menerus (kecuali indikator loading § 5c selama menunggu), atau animasi tanpa arti.
- **`prefers-reduced-motion: reduce` mematikan semuanya**: transisi & keyframes jadi seketika, count-up dan tween langsung ke nilai akhir,
  Chart.js tanpa animasi, kartu tidak terangkat, tombol tidak mengecil, baris tidak berkedip. Toast tetap muncul (itu informasi, bukan hiasan).
- Fokus keyboard tidak pernah dianimasikan.

## 5c. Loading

Tujuan: orang tahu sistem sedang bekerja, tanpa layar tunggu yang mengganggu. Kode: `resources/js/loading.js` (tanpa library),
kelas di `resources/css/app.css` (bagian *Loading*). **Tidak ada preloader layar penuh di halaman biasa.**

| Elemen | Perilaku | Cara pakai |
|---|---|---|
| **Progress bar navigasi** | Garis 3px berry di paling atas. Muncul **hanya bila navigasi/submit > 150ms**, bergerak cepat ke ±80%, lalu di halaman berikutnya diselesaikan ke 100% dan memudar (200ms). Digerakkan dengan `transform: scaleX`, bukan `width`. Link tab baru, unduhan, `#anchor`, dan form yang dibatalkan (`confirm`, validasi) tidak memicunya. | Otomatis untuk semua link & form; elemen `#progres-nav` di layout app & tamu |
| **Splash setelah login** | Logo tulisan "BYROSECARRY" di atas latar blush, masuk dengan fade + scale 0,92 → 1 (350ms), tampil ±600ms lalu memudar. **Sekali per sesi browser** (sessionStorage `jc-splash`), **hanya di dashboard setelah login**. Animasi kartu & count-up dashboard menunggu splash selesai. Tanpa JS tidak tampil. | flash `splash` dari login → `layouts/app.blade.php` |
| **Skeleton grafik** | Batang & cincin donut berkilau (blush → putih) di tempat grafik, **ukuran sama persis**, sampai Chart.js siap. | `x-show="!siap"` di dalam `x-data="chart(…)"` |
| **Skeleton kurs** | Angka kurs di chip berubah jadi skeleton selama "Simpan Kurs" diproses (ukuran teks tetap). | `menyimpan` di `x-kurs-widget` |
| **Skeleton tabel** | Saat filter, cari, tab, atau pindah halaman (> 150ms), isi tabel ditutup baris skeleton; kepala tabel tetap; tinggi kartu tidak berubah. | beri `data-muat-tabel` pada kartu yang memuat `x-table` |
| **Tombol memuat** | Spinner 16px + teks, tombol **nonaktif** agar tidak terkirim dua kali. "Menyimpan…" untuk Simpan Pesanan, Bayar, Status Kirim, Simpan Kurs; "Menyiapkan file…" untuk Ekspor Excel. Kembali normal bila pengguna menekan Back. | `data-memuat="Menyimpan…"` pada tombol submit; `data-unduh` pada link export |

Aturan:
- Jangan tampilkan indikator untuk proses < 150ms (mencegah kedipan).
- Skeleton harus **seukuran konten asli** (tanpa layout shift) dan tidak pernah tampil tanpa JS.
- Ekspor Excel diunduh lewat `fetch` agar tombol tahu kapan selesai; tanpa JS link tetap mengunduh biasa.
- **`prefers-reduced-motion`:** bar tampil diam di 80%, shimmer & spinner berhenti (tetap terlihat sebagai keadaan statis),
  splash tampil tanpa fade/scale. Informasinya tetap ada, hanya geraknya yang hilang.

## 6. Yang tidak boleh

- Menambah peta, heatmap, atau panel "Issue Management". Ini di luar scope PRD.
- Menampilkan profit/laba di tampilan, data, atau file milik role tim.
- Warna di luar palette (oranye, krem, indigo bawaan Breeze).
- Tabel atau halaman yang bisa digeser ke samping.
- Label huruf kapital berspasi (sidebar, kepala tabel, kategori di atas judul). Tulis huruf biasa, 12px.
- Teks yang disambung titik tengah ("A · B") atau panah yang menempel di teks link ("Lihat →"). Pakai koma, kata ("untuk"), atau label terpisah.
- Kartu di dalam kartu di dalam kartu (maks. 2 lapis). Blok di lapis ketiga diganti garis pemisah (`border-t gray-100`).
- Menulis status yang sama lebih dari sekali di satu halaman (mis. status bayar di detail pesanan cukup di bar aksi).
- Menghapus garis fokus. Fokus keyboard memakai `:focus-visible` (garis 2px `berry-700`) dan harus langsung terlihat.
- Animasi tanpa pengaman: `prefers-reduced-motion` di `app.css` sudah mematikan transisi; grafik juga mematikan animasinya.
- Judul melompat level: h1 (topbar) → h2 (judul kartu) → h3 (item di dalam kartu).

> **Isi dashboard dikunci ke aturan proyek modul 2:** 5 kartu (Total Profit Jastip khusus admin), grafik bulanan
> Omset vs Profit [admin], donut status pembayaran, tabel 5 pesanan terbaru dengan tombol WA & Bayar, export Excel [admin].
> "Alur Hand Carry", "Volume Pesanan Harian", dan "Perlu Perhatian" sudah dihapus (8 Nov 2026). Jangan ditambahkan lagi.
