import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { type Page, expect, request as playwrightRequest, test } from "@playwright/test";
import { prisma } from "../../src/lib/db";
import { makeOrder } from "../helpers/factories";
import { loginAs, seedAccounts, seedKurs } from "./helpers";

// Isi SHOT_DIR untuk menyimpan screenshot (bukan bagian dari pemeriksaan).
async function shot(page: Page, name: string, { fullPage = true } = {}) {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(process.env.SHOT_DIR, `${name}.png`), fullPage });
}

const DESKTOP = { width: 1440, height: 900 };
const HP = { width: 390, height: 844 };
const UPLOADS = path.resolve(process.env.UPLOAD_DIR ?? "storage/test-uploads/e2e");
const toast = (page: Page, text: string) => page.locator(".toast-masuk").getByText(text, { exact: true });

/** Foto seperti dari HP: EXIF berisi kamera dan lokasi GPS (koordinat fiktif). */
const fotoHp = (color = "#d5306d") =>
  sharp({ create: { width: 800, height: 600, channels: 3, background: color } })
    .jpeg()
    .withExif({
      IFD0: { Make: "KameraUji", Model: "HP Uji 1" },
      IFD3: { GPSLatitudeRef: "S", GPSLatitude: "3/1 35/1 1234/100", GPSLongitudeRef: "E", GPSLongitude: "98/1 40/1 5678/100" },
    })
    .toBuffer();

/** Tidak ada elemen yang melewati tepi kanan layar (html memakai overflow-x: clip, jadi scrollWidth saja tidak cukup). */
async function noSideScroll(page: Page, label: string) {
  const result = await page.evaluate(() => {
    const width = window.innerWidth;
    const offenders = [...document.querySelectorAll("main *")]
      .filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 1 && rect.right > width + 1 && getComputedStyle(el).visibility !== "hidden";
      })
      .map((el) => `${el.tagName}.${(el as HTMLElement).className}`.slice(0, 80));
    return { scroll: document.documentElement.scrollWidth - width, offenders };
  });
  expect(result.scroll, `scroll samping di ${label}`).toBeLessThanOrEqual(0);
  expect(result.offenders, `elemen keluar layar di ${label}`).toEqual([]);
}

/** Kontrol yang terlihat di HP minimal 44×44 px (SPEC § 7.9). */
async function touchTargets(page: Page, label: string) {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("main a.btn, main a[class*='btn-'], main button, main input:not([type=hidden]):not(.sr-only), main select")]
      .filter((el) => {
        const rect = el.getBoundingClientRect();
        // .tautan-sentuh: tautan teks kecil yang area sentuhnya diperluas lewat ::after (SPEC § 7.9).
        if (el.classList.contains("tautan-sentuh")) return false;
        return rect.width > 0 && rect.height > 0 && !el.closest(".sr-only") && (rect.height < 44 || rect.width < 44);
      })
      .map((el) => `${el.tagName} ${el.getAttribute("aria-label") ?? el.textContent?.trim()}`),
  );
  expect(small, `kontrol kecil di ${label}`).toEqual([]);
}

let ids: { admin: number; tim: number };

test.beforeEach(async () => {
  rmSync(UPLOADS, { recursive: true, force: true });
  const { admin, tim } = await seedAccounts();
  ids = { admin: admin.id, tim: tim.id };
  await seedKurs({ rate: 2250 });
});

async function addCatalogItem(page: Page, { foto = true } = {}) {
  await page.goto("/catalog/create");
  if (foto) {
    await page
      .locator('input[type="file"][name="foto"]')
      .setInputFiles({ name: "tas-dari-hp.jpg", mimeType: "image/jpeg", buffer: await fotoHp() });
    await expect(page.getByRole("img", { name: "Pratinjau foto" })).toBeVisible();
  }
  await page.getByLabel("Judul barang").fill("Tas Kulit Mini");
  await page.getByLabel("Kategori", { exact: true }).fill("Tas");
  await page.getByLabel("Supplier / toko").fill("Toko Guangzhou");
  await page.getByLabel("Kontak WeChat").fill("gz_bags");
  await page.getByLabel("Tautan China (Taobao, 1688, dll.)").fill("https://item.taobao.com/item.htm?id=123");
  await page.getByLabel("Harga modal (¥)").fill("120");
  await page.getByLabel("Rekomendasi harga jual (Rp)").fill("450000");
  await page.getByRole("button", { name: "Tambah ke Katalog" }).click();
  await expect(toast(page, 'Barang "Tas Kulit Mini" ditambahkan ke katalog.')).toBeVisible();
  await expect(page).toHaveURL(/\/catalog$/);
}

test.describe("Katalog Barang (SPEC § 1.2, § 6.13)", () => {
  test("tim menambah barang berfoto: kartu lengkap, EXIF GPS dibuang, foto hanya setelah login", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await page.goto("/catalog");
    await expect(page).toHaveTitle("Katalog Barang, BYROSECARRY");
    await expect(page.getByText("Katalog masih kosong")).toBeVisible();

    await page.getByRole("link", { name: "Tambah Barang" }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Tambah Barang Katalog" })).toBeVisible();
    await expect(page).toHaveTitle("Tambah Barang Katalog, BYROSECARRY");
    await addCatalogItem(page);

    const card = page.locator("article").filter({ hasText: "Tas Kulit Mini" });
    await expect(card.getByText("Toko Guangzhou")).toBeVisible();
    await expect(card.getByText("WeChat: gz_bags")).toBeVisible();
    await expect(card.getByText("¥ 120,00")).toBeVisible();
    await expect(card.getByText("≈ Rp 270.000")).toBeVisible(); // kurs sekarang 2250
    await expect(card.getByText("Rp 450.000")).toBeVisible();
    await expect(card.getByText("Tas", { exact: true })).toBeVisible();
    const china = card.getByRole("link", { name: "Tautan China" });
    await expect(china).toHaveAttribute("href", "https://item.taobao.com/item.htm?id=123");
    await expect(china).toHaveAttribute("target", "_blank");
    await expect(china).toHaveAttribute("rel", "noopener noreferrer");
    await expect(card.getByRole("link", { name: "Ubah Tas Kulit Mini" })).toBeVisible();
    await expect(card.getByRole("button", { name: "Hapus Tas Kulit Mini" })).toBeVisible();

    // § 6.15 no. 10 dan § 6.17 no. 5: foto berukuran, lazy, URL relatif terhadap alamat yang sedang dibuka.
    const img = card.getByRole("img", { name: "Tas Kulit Mini" });
    await expect(img).toHaveAttribute("width", "400");
    await expect(img).toHaveAttribute("height", "300");
    await expect(img).toHaveAttribute("loading", "lazy");
    const src = (await img.getAttribute("src"))!;
    expect(src).toMatch(/^\/storage\/katalog\/[A-Za-z0-9]{40}\.jpg$/);
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(800);
    await shot(page, "katalog-desktop");

    // Foto tersaji setelah login, tanpa EXIF/GPS.
    const photo = await page.request.get(src);
    expect(photo.status()).toBe(200);
    expect(photo.headers()["content-type"]).toBe("image/jpeg");
    const meta = await sharp(await photo.body()).metadata();
    expect(meta.exif).toBeUndefined();
    expect((await photo.body()).includes(Buffer.from("KameraUji"))).toBe(false);

    // Tamu: dialihkan ke halaman login, bukan mendapat gambar.
    const guest = await playwrightRequest.newContext({ baseURL });
    const direct = await guest.get(src, { maxRedirects: 0 });
    expect(direct.status()).toBeGreaterThanOrEqual(300);
    expect(direct.status()).toBeLessThan(400);
    expect(direct.headers()["location"]).toMatch(/\/login/);
    const followed = await guest.get(src);
    expect(followed.url()).toMatch(/\/login/);
    expect(followed.headers()["content-type"]).toMatch(/text\/html/);
    await guest.dispose();
  });

  test("Hitung / Pesan membuka modal dengan nama barang dan harga Yuan dari katalog", async ({ page }) => {
    await prisma.catalogItem.create({ data: { kategori: "Tas", judul: "Tas Katalog", hargaModalYuan: 12.5 } });
    await loginAs(page, "tim@jastip.test");
    await page.goto("/catalog");
    await expect(page.getByText("Belum diisi")).toBeVisible(); // rekomendasi jual kosong
    await page.getByRole("button", { name: "Hitung / Pesan" }).click();
    await expect(page.getByRole("dialog", { name: "Buat Pesanan" })).toBeVisible();
    await expect(page.locator("#om-nama-0")).toHaveValue("Tas Katalog");
    await expect(page.locator("#om-yuan-0")).toHaveValue("12.5");
  });

  test("form ubah: tombol hapus foto (bukan checkbox) + Urungkan; foto benar-benar terhapus saat disimpan", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await addCatalogItem(page);
    const saved = await prisma.catalogItem.findFirstOrThrow();
    const file = path.join(UPLOADS, ...saved.foto!.split("/"));
    expect(existsSync(file)).toBe(true);

    await page.getByRole("link", { name: "Ubah Tas Kulit Mini" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Ubah Barang Katalog" })).toBeVisible();
    await expect(page.getByLabel("Judul barang")).toHaveValue("Tas Kulit Mini");
    await expect(page.getByLabel("Harga modal (¥)")).toHaveValue("120.00");
    await expect(page.getByLabel("Rekomendasi harga jual (Rp)")).toHaveValue("450000");
    const preview = page.getByRole("img", { name: "Pratinjau foto" });
    await expect(preview).toHaveAttribute("src", `/storage/${saved.foto}`);
    await expect(page.getByText("Ganti Foto")).toBeVisible();
    const hapus = page.getByRole("button", { name: "Hapus foto" });
    await expect(hapus).toHaveAttribute("title", "Hapus foto");
    await expect(page.locator('input[type="checkbox"][name="hapus_foto"]')).toHaveCount(0);
    const flag = page.locator('input[type="hidden"][name="hapus_foto"]');
    await expect(flag).toHaveValue("0");
    await shot(page, "form-katalog-ada-foto");

    // Klik tempat sampah: placeholder, Urungkan mendapat fokus, keterangan berubah.
    await hapus.click();
    await expect(preview).toHaveCount(0);
    const urungkan = page.getByRole("button", { name: "Urungkan" });
    await expect(urungkan).toBeFocused();
    await expect(page.getByText("Foto akan dihapus saat disimpan.")).toBeVisible();
    await expect(page.getByText("Pilih Foto")).toBeVisible();
    await expect(flag).toHaveValue("1");
    await shot(page, "form-katalog-setelah-hapus");

    // Urungkan mengembalikan foto lama dan fokus ke tombol hapus.
    await urungkan.click();
    await expect(preview).toBeVisible();
    await expect(hapus).toBeFocused();
    await expect(flag).toHaveValue("0");
    await expect(page.getByText("JPG, PNG, atau WEBP.")).toBeVisible();

    // Belum disimpan: file masih ada. Hapus lagi lalu simpan: hilang dari database dan disk.
    expect(existsSync(file)).toBe(true);
    await hapus.click();
    await page.getByRole("button", { name: "Simpan Perubahan" }).click();
    await expect(toast(page, 'Barang "Tas Kulit Mini" diperbarui.')).toBeVisible();
    await expect(page.locator("article").getByRole("img")).toHaveCount(0);
    expect((await prisma.catalogItem.findFirstOrThrow()).foto).toBeNull();
    expect(existsSync(file)).toBe(false);
  });

  test("ganti foto: file lama terhapus dari disk; file baru yang belum disimpan bisa dibatalkan", async ({ page }) => {
    await loginAs(page, "tim@jastip.test");
    await addCatalogItem(page);
    const lama = (await prisma.catalogItem.findFirstOrThrow()).foto!;
    await page.getByRole("link", { name: "Ubah Tas Kulit Mini" }).click();

    const input = page.locator('input[type="file"][name="foto"]');
    const png = {
      name: "baru.png",
      mimeType: "image/png",
      buffer: await sharp({ create: { width: 50, height: 50, channels: 3, background: "#2e9e6b" } }).png().toBuffer(),
    };
    // File baru yang belum disimpan ikut batal saat tempat sampah diklik; seperti Laravel, foto tersimpan
    // ikut ditandai hapus dan Urungkan mengembalikannya.
    await input.setInputFiles(png);
    await expect(page.getByText("baru.png")).toBeVisible();
    await page.getByRole("button", { name: "Hapus foto" }).click();
    expect(await input.evaluate((el: HTMLInputElement) => el.files?.length ?? 0)).toBe(0);
    await page.getByRole("button", { name: "Urungkan" }).click();
    await expect(page.getByRole("img", { name: "Pratinjau foto" })).toHaveAttribute("src", `/storage/${lama}`);

    await input.setInputFiles(png);
    await page.getByRole("button", { name: "Simpan Perubahan" }).click();
    await expect(toast(page, 'Barang "Tas Kulit Mini" diperbarui.')).toBeVisible();
    const baru = (await prisma.catalogItem.findFirstOrThrow()).foto!;
    expect(baru).toMatch(/^katalog\/[A-Za-z0-9]{40}\.png$/);
    expect(existsSync(path.join(UPLOADS, ...lama.split("/")))).toBe(false);
    expect(existsSync(path.join(UPLOADS, ...baru.split("/")))).toBe(true);
  });

  test("validasi berbahasa Indonesia; file bukan gambar ditolak server dan isian tetap", async ({ page }) => {
    await loginAs(page, "tim@jastip.test");
    await page.goto("/catalog/create");
    await page.getByRole("button", { name: "Tambah ke Katalog" }).click();
    await expect(page.getByText("Judul barang wajib diisi.")).toBeVisible();
    await expect(page.getByText("Kategori wajib diisi.")).toBeVisible();
    await expect(page.getByText("Harga modal Yuan wajib diisi.")).toBeVisible();

    await page.getByLabel("Judul barang").fill("Tas Mini");
    await page.getByLabel("Kategori", { exact: true }).fill("Tas");
    await page.getByLabel("Harga modal (¥)").fill("100");
    await page.getByLabel("Tautan China (Taobao, 1688, dll.)").fill("javascript:alert(1)");
    await page.getByRole("button", { name: "Tambah ke Katalog" }).click();
    await expect(
      page.getByText("Tautan China harus berupa alamat web lengkap (diawali http:// atau https://)."),
    ).toBeVisible();

    await page.getByLabel("Tautan China (Taobao, 1688, dll.)").fill("");
    await page
      .locator('input[type="file"][name="foto"]')
      .setInputFiles({ name: "virus.jpg", mimeType: "image/jpeg", buffer: Buffer.from("bukan gambar sama sekali") });
    await page.getByRole("button", { name: "Tambah ke Katalog" }).click();
    await expect(page.getByText("File harus berupa gambar.")).toBeVisible();
    await expect(page.getByLabel("Judul barang")).toHaveValue("Tas Mini");
    await expect(page.getByLabel("Harga modal (¥)")).toHaveValue("100");

    // Foto terlalu besar: 3 MB sampai ke server dan ditolak di sana; 12 MB ditolak sebelum sampai ke action.
    // Keduanya mendapat pesan yang sama.
    const jpegHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    for (const mb of [3, 12]) {
      await page.reload();
      await page.getByLabel("Judul barang").fill("Tas Mini");
      await page.getByLabel("Kategori", { exact: true }).fill("Tas");
      await page.getByLabel("Harga modal (¥)").fill("100");
      await page.locator('input[type="file"][name="foto"]').setInputFiles({
        name: `besar-${mb}mb.jpg`,
        mimeType: "image/jpeg",
        buffer: Buffer.concat([jpegHeader, Buffer.alloc(mb * 1024 * 1024)]),
      });
      await page.getByRole("button", { name: "Tambah ke Katalog" }).click();
      await expect(page.getByText("Ukuran foto maksimal 2 MB."), `${mb} MB`).toBeVisible();
      await expect(page.getByRole("button", { name: "Tambah ke Katalog" })).toBeEnabled();
    }
    expect(await prisma.catalogItem.count()).toBe(0);
  });

  test("pencarian, pil kategori dengan jumlah, reset, dan hapus barang dengan konfirmasi", async ({ page }) => {
    for (const [judul, kategori, supplier] of [
      ["Tas Kulit Mini", "Tas", "Toko Guangzhou"],
      ["Tas Selempang", "Tas", null],
      ["Sneakers Putih", "Sepatu", "Putian Shoes"],
    ] as const) {
      await prisma.catalogItem.create({ data: { judul, kategori, supplier, hargaModalYuan: 100 } });
    }
    await loginAs(page, "tim@jastip.test");
    await page.goto("/catalog");

    const pills = page.getByRole("navigation", { name: "Filter kategori" });
    await expect(pills.getByRole("link")).toHaveText(["Semua 3", "Sepatu 1", "Tas 2"]);
    await pills.getByRole("link", { name: "Tas 2" }).click();
    await expect(page).toHaveURL(/kategori=Tas/);
    await expect(pills.getByRole("link", { name: "Tas 2" })).toHaveAttribute("aria-current", "true");
    await expect(page.locator("article")).toHaveCount(2);

    await page.getByPlaceholder("Judul, supplier, atau WeChat").fill("selempang");
    await page.getByRole("button", { name: "Cari", exact: true }).click();
    await expect(page).toHaveURL(/q=selempang/);
    await expect(page).toHaveURL(/kategori=Tas/);
    await expect(page.locator("article")).toHaveCount(1);

    await page.getByPlaceholder("Judul, supplier, atau WeChat").fill("putian");
    await page.getByRole("button", { name: "Cari", exact: true }).click();
    await expect(page.getByText("Tidak ada barang yang cocok")).toBeVisible();
    await page.getByRole("link", { name: "Reset", exact: true }).click();
    await expect(page.locator("article")).toHaveCount(3);

    // Batal di dialog konfirmasi: tidak terhapus.
    page.once("dialog", (dialog) => dialog.dismiss());
    await page.getByRole("button", { name: "Hapus Sneakers Putih" }).click();
    await expect(page.locator("article")).toHaveCount(3);

    page.once("dialog", async (dialog) => {
      expect(dialog.message()).toBe("Hapus Sneakers Putih dari katalog?");
      await dialog.accept();
    });
    await page.getByRole("button", { name: "Hapus Sneakers Putih" }).click();
    await expect(toast(page, 'Barang "Sneakers Putih" dihapus dari katalog.')).toBeVisible();
    await expect(page.locator("article")).toHaveCount(2);
  });

  test("tampilan HP: tanpa scroll samping, kontrol ≥ 44px; admin juga bisa mengelola", async ({ page }) => {
    await page.setViewportSize(HP);
    await loginAs(page, "admin@jastip.test");
    await addCatalogItem(page);
    await prisma.catalogItem.create({
      data: { judul: "Sneakers Putih Edisi Panjang Sekali Untuk Uji Patah Baris", kategori: "Sepatu", hargaModalYuan: 1234.5 },
    });
    await page.goto("/catalog");
    await noSideScroll(page, "katalog HP");
    await touchTargets(page, "katalog HP");
    await shot(page, "katalog-hp");

    await page.goto("/catalog/create");
    await noSideScroll(page, "form katalog HP");
  });
});

test.describe("Direktori Kunjungan Pabrik (SPEC § 1.2, § 6.14)", () => {
  async function addVisit(page: Page, { nama = "Guangzhou Silk Factory", catatan = "Kualitas bagus, bisa custom label." } = {}) {
    await page.goto("/factory-visits/create");
    await page
      .locator('input[type="file"][name="foto"]')
      .setInputFiles({ name: "pabrik.jpg", mimeType: "image/jpeg", buffer: await fotoHp("#eeb17d") });
    await page.getByLabel("Nama perusahaan / pabrik").fill(nama);
    await page.getByLabel("Kategori industri").fill("Tekstil");
    await page.getByLabel("Kontak WeChat direct").fill("gz_silk_01");
    await page.getByLabel("Alamat lengkap di China").fill("Baiyun District, Guangzhou");
    await page.getByLabel("Status negosiasi").selectOption("NEGOSIASI");
    await page.getByLabel("MOQ (minimum order)").fill("500 pcs");
    await page.getByLabel("Catatan hasil survei").fill(catatan);
    await page.getByRole("button", { name: "Simpan Kunjungan" }).click();
    await expect(toast(page, `Kunjungan ke "${nama}" dicatat.`)).toBeVisible();
  }

  test("form baru terisi otomatis; catat dengan foto; kartu lengkap dengan Selengkapnya", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await page.goto("/factory-visits");
    await expect(page).toHaveTitle("Direktori Kunjungan Pabrik, BYROSECARRY");
    await expect(page.getByText("Belum ada catatan kunjungan")).toBeVisible();

    await page.getByRole("link", { name: "Catat Kunjungan Baru" }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Catat Kunjungan Baru" })).toBeVisible();
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
    await expect(page.getByLabel("Tanggal visit")).toHaveValue(today);
    await expect(page.getByLabel("Tanggal visit")).toHaveAttribute("max", today);
    await expect(page.getByLabel("Tim penanggung jawab (PIC)")).toHaveValue(String(ids.tim));
    await expect(page.getByLabel("Status negosiasi")).toHaveValue("SURVEI");
    await expect(page.getByLabel("Tim penanggung jawab (PIC)").locator("option")).toHaveText([
      "Belum dipilih",
      "Admin Jastip",
      "Tim Jastip",
    ]);
    // Tanggal di masa depan ditolak.
    await page.getByLabel("Tanggal visit").fill("2099-01-01");
    await page.getByRole("button", { name: "Simpan Kunjungan" }).click();
    await expect(page.getByText("Tanggal visit tidak boleh di masa depan.")).toBeVisible();
    await expect(page.getByText("Nama pabrik wajib diisi.")).toBeVisible();

    const panjang =
      "Kualitas jahitan rapi dan bahan sutra tebal. Pabrik bisa custom label dan kemasan, waktu produksi 14 hari. " +
      "Minta sampel tiga warna sebelum order pertama, dan pastikan harga sudah termasuk ongkir ke gudang Guangzhou.";
    await addVisit(page, { catatan: panjang });

    const card = page.locator("article").filter({ hasText: "Guangzhou Silk Factory" });
    for (const text of ["Tekstil", "Negosiasi", "gz_silk_01", "Tim Jastip", "500 pcs", "Baiyun District, Guangzhou"]) {
      await expect(card.getByText(text, { exact: true })).toBeVisible();
    }
    await expect(card.getByText(today.split("-").reverse().join("/"))).toBeVisible();
    const img = card.getByRole("img", { name: "Dokumentasi Guangzhou Silk Factory" });
    await expect(img).toHaveAttribute("src", /^\/storage\/pabrik\/[A-Za-z0-9]{40}\.jpg$/);
    await expect(img).toHaveAttribute("width", "400");

    const more = card.getByRole("button", { name: "Selengkapnya" });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.click();
    await expect(card.getByRole("button", { name: "Sembunyikan" })).toHaveAttribute("aria-expanded", "true");
    await card.getByRole("button", { name: "Sembunyikan" }).click();

    const pills = page.getByRole("navigation", { name: "Filter status negosiasi" });
    await expect(pills.getByRole("link")).toHaveText(["Semua 1", "Survei 0", "Negosiasi 1", "Deal 0", "Tidak Lanjut 0"]);
    await shot(page, "kunjungan-pabrik-desktop");
  });

  test("cari, filter status, ekspor membawa filter, ubah, dan hapus dengan konfirmasi", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await prisma.factoryVisit.create({
      data: {
        kategoriIndustri: "Mainan",
        statusNegosiasi: "DEAL",
        namaPabrik: "Yiwu Toys",
        wechat: "yiwu_toy",
        tanggalVisit: new Date("2026-10-01T00:00:00Z"),
        catatan: "Mainan anak",
        picUserId: ids.admin,
      },
    });
    await loginAs(page, "tim@jastip.test");
    await addVisit(page);

    await page.getByPlaceholder("Cari pabrik, WeChat, catatan…").fill("mainan");
    await page.getByRole("button", { name: "Cari", exact: true }).click();
    await expect(page.locator("article")).toHaveCount(1);
    await expect(page.locator("article")).toContainText("Yiwu Toys");
    const pills = page.getByRole("navigation", { name: "Filter status negosiasi" });
    await expect(pills.getByRole("link")).toHaveText(["Semua 1", "Survei 0", "Negosiasi 0", "Deal 1", "Tidak Lanjut 0"]);

    const ekspor = page.getByRole("link", { name: "Ekspor Excel" });
    await expect(ekspor).toHaveAttribute("href", "/export/kunjungan-pabrik?q=mainan");
    const download = page.waitForEvent("download");
    await ekspor.click();
    expect((await download).suggestedFilename()).toMatch(/^kunjungan-pabrik_\d{4}-\d{2}-\d{2}_\d{6}\.xlsx$/);

    await page.getByRole("link", { name: "Reset", exact: true }).click();
    await pills.getByRole("link", { name: "Negosiasi 1" }).click();
    await expect(page.locator("article")).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Ekspor Excel" })).toHaveAttribute(
      "href",
      "/export/kunjungan-pabrik?status_negosiasi=NEGOSIASI",
    );

    await page.getByRole("link", { name: "Ubah kunjungan Guangzhou Silk Factory" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Ubah Catatan Kunjungan" })).toBeVisible();
    await expect(page.getByLabel("Nama perusahaan / pabrik")).toHaveValue("Guangzhou Silk Factory");
    await page.getByLabel("Status negosiasi").selectOption("DEAL");
    await page.getByRole("button", { name: "Simpan Perubahan" }).click();
    await expect(toast(page, 'Kunjungan "Guangzhou Silk Factory" diperbarui.')).toBeVisible();
    expect((await prisma.factoryVisit.findFirstOrThrow({ where: { namaPabrik: "Guangzhou Silk Factory" } })).statusNegosiasi).toBe("DEAL");

    const foto = (await prisma.factoryVisit.findFirstOrThrow({ where: { namaPabrik: "Guangzhou Silk Factory" } })).foto!;
    page.once("dialog", async (dialog) => {
      expect(dialog.message()).toBe("Hapus catatan kunjungan Guangzhou Silk Factory?");
      await dialog.accept();
    });
    await page.getByRole("button", { name: "Hapus kunjungan Guangzhou Silk Factory" }).click();
    await expect(toast(page, 'Kunjungan "Guangzhou Silk Factory" dihapus.')).toBeVisible();
    expect(existsSync(path.join(UPLOADS, ...foto.split("/")))).toBe(false);
    await expect(page.locator("article")).toHaveCount(1);
  });

  test("tampilan HP tanpa scroll samping dan kontrol ≥ 44px", async ({ page }) => {
    await page.setViewportSize(HP);
    await loginAs(page, "tim@jastip.test");
    await addVisit(page, {
      nama: "PT Pabrik Tekstil Guangzhou Baiyun Internasional Sejahtera",
      catatan: "Catatan panjang ".repeat(20),
    });
    await noSideScroll(page, "pabrik HP");
    await touchTargets(page, "pabrik HP");
    await shot(page, "kunjungan-pabrik-hp");
    await page.goto("/factory-visits/create");
    await noSideScroll(page, "form pabrik HP");
  });
});

test.describe("Perbaikan langkah 4", () => {
  test("invoice di HP: tabel barang tidak terpotong, Subtotal terlihat tanpa geser", async ({ page }) => {
    await makeOrder(
      {
        statusBayar: "DP",
        nominalDp: 200000,
        invoiceToken: "InvoiceHp0123456789abcdefghijABCDEFGHIJ0",
        items: [
          { namaBarang: "Tas Kulit Mini Warna Coklat Tua Edisi Terbatas", hargaYuan: 100, qty: 2, feePersen: 10, ongkirIdr: 15000, hargaSatuanIdr: 220000, subtotalIdr: 455000 },
          { namaBarang: "Sepatu", hargaYuan: 50.5, qty: 1, feePersen: 0, ongkirIdr: 0, hargaSatuanIdr: 101000, subtotalIdr: 101000 },
        ],
      },
      { nama: "Siti Aminah", whatsapp: "6281234567890", alamat: "Jl. Gatot Subroto No. 12, Medan" },
    );

    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/invoice/InvoiceHp0123456789abcdefghijABCDEFGHIJ0");
      const table = page.locator("table");
      const fits = await table.evaluate((el) => {
        const card = el.closest(".overflow-hidden")!.getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        const scrollers = [...el.parentElement!.querySelectorAll("*"), el.parentElement!].filter(
          (node) => node instanceof HTMLElement && node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX !== "visible",
        );
        return { inside: rect.right <= card.right + 0.5, scrollers: scrollers.length };
      });
      expect(fits, `lebar ${width}px`).toEqual({ inside: true, scrollers: 0 });
      const header = page.getByRole("columnheader", { name: "Subtotal" });
      await expect(header).toBeInViewport({ ratio: 1 });
      for (const amount of ["Rp 455.000", "Rp 101.000"]) {
        await expect(page.getByRole("cell", { name: amount, exact: true })).toBeInViewport({ ratio: 1 });
      }
      // Harga, Qty, dan Ongkir tetap terbaca di bawah nama barang.
      await expect(page.getByText("Rp 220.000 × 2, Ongkir Rp 15.000")).toBeVisible();
      await noSideScroll(page, `invoice ${width}px`);
    }
    await page.setViewportSize(HP);
    await page.goto("/invoice/InvoiceHp0123456789abcdefghijABCDEFGHIJ0");
    await shot(page, "invoice-hp-diperbaiki");

    // Desktop tetap 5 kolom.
    await page.setViewportSize(DESKTOP);
    await expect(page.getByRole("columnheader")).toHaveText(["Barang", "Harga", "Qty", "Ongkir", "Subtotal"]);
  });

  test("Tabel Pesanan: nama pelanggan panjang maksimal 2 baris, nama lengkap saat hover dan fokus", async ({
    page,
  }) => {
    const nama = "Siti Aminah Rahmawati Kusumaningrum Wijayakusuma Binti Abdullah Syarifuddin";
    await makeOrder({}, { nama, whatsapp: "6281234567890" });
    await makeOrder({}, { nama: "Budi", whatsapp: "6289999999999" });
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    await page.goto("/orders");

    // Di 1440px nama ada di kolom Pelanggan; salinan untuk HP (kolom pertama) tersembunyi.
    const cell = page.locator("span.group").filter({ hasText: nama }).filter({ visible: true });
    const name = cell.locator("span.line-clamp-2");
    const lines = await name.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
    expect(lines).toBe(2);
    await expect(name).toHaveAttribute("tabindex", "0");

    const tooltip = cell.locator("[data-tooltip]");
    await expect(tooltip).toBeHidden();
    await name.hover();
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toHaveText(nama);
    await shot(page, "pesanan-nama-panjang-hover", { fullPage: false });
    await page.mouse.move(0, 0);
    await expect(tooltip).toBeHidden();

    await name.focus();
    await expect(tooltip).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tooltip).toBeHidden();

    // Nama pendek tidak terpotong: tanpa tooltip dan tidak masuk urutan Tab.
    const pendek = page.locator("span.line-clamp-2", { hasText: /^Budi$/ }).filter({ visible: true });
    await expect(pendek).not.toHaveAttribute("tabindex", "0");
  });
});
