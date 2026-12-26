import path from "node:path";
import { type Page, expect, test } from "@playwright/test";
import { prisma } from "../../src/lib/db";
import { makeOrder } from "../helpers/factories";
import { loginAs, seedAccounts, seedKurs } from "./helpers";

// SPEC § 11.8 (pilih barang dari Katalog di modal) dan § 11.9 (tombol Muat ulang).

async function shot(page: Page, name: string, { fullPage = false } = {}) {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(process.env.SHOT_DIR, `${name}.png`), fullPage });
}

const modal = (page: Page) => page.getByRole("dialog", { name: "Buat Pesanan" });
const panel = (page: Page) => page.getByTestId("katalog-panel");

async function seedCatalog() {
  const accounts = await seedAccounts();
  await seedKurs({ rate: 2000 });
  await prisma.catalogItem.create({
    data: { kategori: "Sepatu", judul: "Sneakers Putih", supplier: "Putian Shoes", hargaModalYuan: 80, hargaJualIdr: 250000 },
  });
  await prisma.catalogItem.create({
    data: { kategori: "Tas", judul: "Tas Kulit Wanita", supplier: "Guangzhou Leather", hargaModalYuan: 125.5, hargaJualIdr: 450000 },
  });
  return accounts;
}

test.describe("Pilih barang dari Katalog di modal (SPEC § 11.8)", () => {
  test("isi baris kosong, timpa dengan konfirmasi, tambah baris baru; nilai tersalin ke pesanan", async ({ page }) => {
    await seedCatalog();
    await loginAs(page, "tim@jastip.test");
    await page.getByRole("button", { name: "Buat Pesanan" }).first().click();
    const dialog = modal(page);

    await dialog.getByRole("button", { name: "Katalog untuk barang 1" }).click();
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).getByLabel("Cari barang katalog")).toBeFocused();
    await expect(panel(page).getByText("Jual Rp 450.000")).toBeVisible();
    await panel(page).getByLabel("Cari barang katalog").fill("tas");
    await expect(panel(page).getByRole("button", { name: /^Pilih Sneakers/ })).toBeHidden();
    await shot(page, "08-panel-katalog");
    await panel(page).getByRole("button", { name: "Pilih Tas Kulit Wanita, ¥ 125,50" }).click();
    await expect(panel(page)).toBeHidden();
    await expect(dialog.locator("#om-nama-0")).toHaveValue("Tas Kulit Wanita");
    await expect(dialog.locator("#om-yuan-0")).toHaveValue("125,5");
    await expect(dialog.locator("#om-qty-0")).toBeFocused();
    await expect(dialog.getByText("Barang 1 diisi “Tas Kulit Wanita” dari katalog.")).toBeVisible();

    // Baris sudah berisi: konfirmasi dulu. Batal tidak mengubah apa pun.
    await dialog.locator("#om-qty-0").fill("2");
    await dialog.getByRole("button", { name: "Katalog untuk barang 1" }).click();
    await panel(page).getByRole("button", { name: /^Pilih Sneakers Putih/ }).click();
    await expect(panel(page).getByRole("alertdialog")).toHaveText(/^Barang 1 sudah diisi “Tas Kulit Wanita”\./);
    await panel(page).getByRole("button", { name: "Batal" }).click();
    await expect(dialog.locator("#om-nama-0")).toHaveValue("Tas Kulit Wanita");
    await panel(page).getByRole("button", { name: /^Pilih Sneakers Putih/ }).click();
    await panel(page).getByRole("button", { name: "Ganti dengan “Sneakers Putih”" }).click();
    await expect(dialog.locator("#om-nama-0")).toHaveValue("Sneakers Putih");
    await expect(dialog.locator("#om-yuan-0")).toHaveValue("80");
    await expect(dialog.locator("#om-qty-0")).toHaveValue("2");

    // Tambahkan sebagai barang baru (dari konfirmasi dan dari tombol + di daftar).
    await dialog.getByRole("button", { name: "Katalog untuk barang 1" }).click();
    await panel(page).getByRole("button", { name: /^Pilih Tas Kulit Wanita/ }).click();
    await panel(page).getByRole("button", { name: "Tambahkan sebagai barang baru" }).click();
    await expect(dialog.locator("#om-nama-1")).toHaveValue("Tas Kulit Wanita");
    await dialog.getByRole("button", { name: "Katalog untuk barang 2" }).click();
    await panel(page).getByRole("button", { name: "Tambahkan Sneakers Putih sebagai barang baru" }).click();
    await expect(dialog.locator("#om-nama-2")).toHaveValue("Sneakers Putih");
    await expect(dialog.locator("#om-nama-0")).toHaveValue("Sneakers Putih");

    // Escape menutup panel dulu, bukan modal.
    await dialog.getByRole("button", { name: "Katalog untuk barang 3" }).click();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(dialog).toBeVisible();

    // Lengkapi dan simpan: validasi dan hitungan sama dengan isian manual.
    await dialog.locator("#om-nama").fill("Siti Aminah");
    await dialog.locator("#om-wa").fill("081234567890");
    for (const i of [0, 1, 2]) await dialog.locator(`#om-fee-${i}`).fill("10");
    // (80 × 2000 × 1,1) × 2 + 125,5 × 2000 × 1,1 + 80 × 2000 × 1,1 = 352.000 + 276.100 + 176.000
    await expect(dialog.getByTestId("om-total-tagihan")).toHaveText("Rp 804.100");
    await dialog.getByRole("button", { name: "Simpan Pesanan" }).click();
    await expect(dialog.getByText("Pesanan JST-CN-0001 tersimpan.")).toBeVisible();

    // Katalog diubah setelahnya: pesanan tetap memakai nilai saat dipilih (salinan, bukan relasi).
    await prisma.catalogItem.updateMany({ where: { judul: "Tas Kulit Wanita" }, data: { judul: "Tas Model Baru", hargaModalYuan: 999 } });
    const items = await prisma.orderItem.findMany({ orderBy: { id: "asc" } });
    expect(items.map((i) => [i.namaBarang, i.hargaYuan.toString(), i.qty])).toEqual([
      ["Sneakers Putih", "80", 2],
      ["Tas Kulit Wanita", "125.5", 1],
      ["Sneakers Putih", "80", 1],
    ]);
  });

  test("§ 11.11: konfirmasi ganti memakai bahasa sehari-hari; nama panjang dipotong '…' tetapi lengkap untuk pembaca layar", async ({
    page,
  }) => {
    await seedCatalog();
    const panjang = "Tas Selempang Kulit Asli Wanita Model Korea Premium Edisi Terbatas Warna Coklat Tua";
    await prisma.catalogItem.create({ data: { kategori: "Tas", judul: panjang, hargaModalYuan: 210 } });
    await loginAs(page, "tim@jastip.test");
    await page.getByRole("button", { name: "Buat Pesanan" }).first().click();
    const dialog = modal(page);
    await dialog.locator("#om-nama-0").fill("Jaket Hoodie Oversize Bahan Fleece Tebal Untuk Musim Dingin Warna Abu");
    await dialog.getByRole("button", { name: "Katalog untuk barang 1" }).click();
    await panel(page).getByRole("button", { name: new RegExp(`^Pilih ${panjang}`) }).click();

    const konfirmasi = panel(page).getByTestId("katalog-konfirmasi");
    await expect(konfirmasi).toContainText("Barang 1 sudah diisi “Jaket Hoodie Oversize Bahan Fleece Tebal Untuk Musim Dingin Warna Abu”.");
    const ganti = konfirmasi.getByRole("button", { name: `Ganti dengan “${panjang}”` });
    await expect(ganti).toBeVisible();
    await expect(ganti).toBeFocused();
    await expect(konfirmasi.getByRole("button", { name: "Tambahkan sebagai barang baru" })).toBeVisible();
    await expect(konfirmasi.getByRole("button", { name: "Batal" })).toBeVisible();
    // Di layar dipotong "…" (CSS), teks lengkap tetap ada di halaman.
    const terpotong = await ganti.locator(".truncate").evaluate((el) => ({
      ellipsis: getComputedStyle(el).textOverflow,
      lebihPanjang: el.scrollWidth > el.clientWidth,
    }));
    expect(terpotong).toEqual({ ellipsis: "ellipsis", lebihPanjang: true });
    const text = await konfirmasi.evaluate((el) => (el as HTMLElement).innerText);
    expect(text).not.toMatch(/\b(baris|timpa|item)\b/i);
    if (process.env.SHOT_DIR) {
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(process.env.SHOT_DIR, "13-konfirmasi-katalog.png") });
    }

    await ganti.click();
    await expect(dialog.locator("#om-nama-0")).toHaveValue(panjang);
  });

  test("batas 50 barang: tombol tambahkan barang baru terkunci, mengganti barang tetap bisa", async ({ page }) => {
    const { tim } = await seedCatalog();
    await loginAs(page, "tim@jastip.test");
    const draft = {
      v: 2,
      mode: "manual",
      customer: { id: null, nama: "Siti", whatsapp: "081234567890", alamat: "" },
      tanggal: "2026-11-12",
      catatan: "",
      items: Array.from({ length: 50 }, (_, i) => ({ nama_barang: `Barang ${i + 1}`, harga_yuan: "1", qty: "1", fee_persen: "0", ongkir_idr: "" })),
    };
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [`jc-draf-pesanan:${tim.id}`, JSON.stringify(draft)]);
    await page.reload();
    await page.getByRole("button", { name: /^Lanjutkan draf pesanan/ }).click();
    await modal(page).getByRole("button", { name: "Katalog untuk barang 50" }).click();
    await expect(panel(page).getByRole("button", { name: "Tambahkan Sneakers Putih sebagai barang baru" })).toBeDisabled();
    await panel(page).getByRole("button", { name: /^Pilih Sneakers Putih/ }).click();
    await expect(panel(page).getByRole("button", { name: "Tambahkan sebagai barang baru" })).toBeDisabled();
    await expect(panel(page)).toContainText("Sudah 50 barang, tidak bisa menambah barang lagi.");
    await panel(page).getByRole("button", { name: "Ganti dengan “Sneakers Putih”" }).click();
    await expect(modal(page).locator("#om-nama-49")).toHaveValue("Sneakers Putih");
    await expect(modal(page).locator("#om-nama-50")).toHaveCount(0);
  });

  test("modal Edit: Katalog tersedia untuk Belum Lunas, tidak ada untuk barang terkunci", async ({ page }) => {
    await seedCatalog();
    const open = await makeOrder({ kode: "JST-CN-0001", statusBayar: "BELUM_LUNAS" });
    const lunas = await makeOrder({ kode: "JST-CN-0002", statusBayar: "LUNAS" }, { nama: "Budi", whatsapp: "6289999999999" });
    await loginAs(page, "tim@jastip.test");
    await page.goto(`/orders/${open.id}`);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const edit = page.getByRole("dialog", { name: /^Edit Pesanan/ });
    await edit.getByRole("button", { name: "Katalog untuk barang 2" }).click();
    await panel(page).getByRole("button", { name: /^Pilih Sneakers Putih/ }).click();
    await panel(page).getByRole("button", { name: "Ganti dengan “Sneakers Putih”" }).click();
    await expect(edit.locator("#om-nama-1")).toHaveValue("Sneakers Putih");
    // Kurs pesanan (2000) yang dipakai: 80 × 2000 × 1 = 160.000
    await expect(edit.getByTestId("om-satuan-1")).toHaveText("Rp 160.000 /pcs");
    await page.keyboard.press("Escape");

    await page.goto(`/orders/${lunas.id}`);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(page.getByRole("dialog", { name: /^Edit Pesanan/ }).getByRole("button", { name: /^Katalog untuk/ })).toHaveCount(0);
  });
});

test.describe("Tombol Muat ulang (SPEC § 11.9)", () => {
  test("memuat pesanan baru dari user lain tanpa reload penuh; filter, tab, dan pencarian tetap", async ({ page }) => {
    const { admin } = await seedAccounts();
    await seedKurs({ rate: 2000 });
    await makeOrder({ kode: "JST-CN-0001", statusBayar: "BELUM_LUNAS" });
    await loginAs(page, "tim@jastip.test");
    const url = "/orders?q=Siti&status_bayar=BELUM_LUNAS&status_kirim=semua";
    await page.goto(url);
    await expect(page.getByTestId("diperbarui")).toHaveText(/^Diperbarui \d{2}\.\d{2}$/);
    await expect(page.getByRole("link", { name: "Belum Lunas 1" })).toBeVisible();
    // Penanda di window: hilang bila halaman di-reload penuh.
    await page.evaluate(() => ((window as unknown as { tanda: number }).tanda = 1));

    // User lain menambah pesanan yang cocok dengan filter.
    await makeOrder({ kode: "JST-CN-0002", statusBayar: "BELUM_LUNAS", tanggal: "2026-11-10", createdBy: admin.id });
    await expect(page.getByText("JST-CN-0002")).toHaveCount(0);

    await page.getByRole("button", { name: "Muat ulang data" }).click();
    await expect(page.getByRole("link", { name: "JST-CN-0002" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Belum Lunas 2" })).toBeVisible();
    await expect(page.getByLabel("Status kirim")).toHaveValue("semua");
    await expect(page.getByLabel("Status kirim").locator("option").nth(1)).toHaveText("Semua (2)");
    await expect(page.locator("#q")).toHaveValue("Siti");
    expect(new URL(page.url()).search).toBe("?q=Siti&status_bayar=BELUM_LUNAS&status_kirim=semua");
    expect(await page.evaluate(() => (window as unknown as { tanda?: number }).tanda)).toBe(1);
    await shot(page, "09-tombol-muat-ulang");
  });

  test("tab browser aktif kembali: muat ulang hanya bila data lebih dari 30 detik; tidak ada refresh berkala", async ({
    page,
  }) => {
    await seedAccounts();
    await seedKurs({ rate: 2000 });
    await makeOrder({ kode: "JST-CN-0001" });
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders");
    await makeOrder({ kode: "JST-CN-0002", tanggal: "2026-11-10" }, { nama: "Budi", whatsapp: "6289999999999" });

    const tabAktifLagi = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    // Baru saja dimuat: tidak memuat ulang.
    await tabAktifLagi();
    await page.waitForTimeout(1500);
    await expect(page.getByRole("link", { name: "JST-CN-0002" })).toHaveCount(0);

    // 31 detik kemudian (jam browser dimajukan): memuat ulang.
    await page.evaluate(() => {
      const asli = Date.now.bind(Date);
      Date.now = () => asli() + 31_000;
    });
    await tabAktifLagi();
    await expect(page.getByRole("link", { name: "JST-CN-0002" }).first()).toBeVisible();
  });

  test("Daftar Pelanggan: pelanggan baru muncul, pencarian tetap", async ({ page }) => {
    await seedAccounts();
    await prisma.customer.create({ data: { nama: "Siti Aminah", whatsapp: "6281234567890" } });
    await loginAs(page, "tim@jastip.test");
    await page.goto("/customers?q=Siti");
    await prisma.customer.create({ data: { nama: "Siti Rahma", whatsapp: "6281234500000" } });
    await page.getByRole("button", { name: "Muat ulang data" }).click();
    await expect(page.getByText("Siti Rahma")).toBeVisible();
    await expect(page.getByRole("link", { name: "Aktif 2" })).toBeVisible();
    await expect(page.locator("#q")).toHaveValue("Siti");
    await shot(page, "10-muat-ulang-pelanggan");
  });
});
