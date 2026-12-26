import { createHmac } from "node:crypto";
import path from "node:path";
import ExcelJS from "exceljs";
import { type Page, type Request, expect, test } from "@playwright/test";
import { prisma } from "../../src/lib/db";
import { makeOrder } from "../helpers/factories";
import { loginAs, seedAccounts, seedKurs } from "./helpers";

// Isi SHOT_DIR untuk menyimpan screenshot (bukan bagian dari pemeriksaan).
async function shot(page: Page, name: string, { fullPage = true } = {}) {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(400);
  await page.mouse.move(0, 0);
  await page.screenshot({ path: path.join(process.env.SHOT_DIR, `${name}.png`), fullPage });
}

const DESKTOP = { width: 1440, height: 900 };
const HP = { width: 390, height: 844 };
const LARAVEL_KEY = "base64:dGVzdC1rdW5jaS1wYWxzdS11bnR1ay11amktc2FqYQ=="; // kunci uji palsu, sama dengan playwright.config.ts

const row = (page: Page, id: number) => page.locator(`tr[data-order-row="${id}"]`);
const payDialog = (page: Page) => page.getByRole("dialog", { name: "Update Pembayaran" });
const shipDialog = (page: Page) => page.getByRole("dialog", { name: "Update Pengiriman" });
const isAction = (request: Request) => request.method() === "POST" && Boolean(request.headers()["next-action"]);

/** Data contoh: 6 pesanan dengan status campuran (pelanggan dan nomor fiktif). */
async function seedOrders(timId: number) {
  const siti = { nama: "Siti Aminah", whatsapp: "6281234567890", alamat: "Jl. Gatot Subroto No. 12, Medan" };
  const budi = { nama: "Budi Santoso", whatsapp: "6289999999999", alamat: "Surabaya" };
  const rina = { nama: "Rina Wulandari", whatsapp: "6285611112222", alamat: null };
  const dewi = { nama: "Dewi Lestari", whatsapp: "12345", alamat: "Bandung" }; // nomor rusak
  const item = (namaBarang: string, hargaYuan: number, qty: number, subtotalIdr: number) => ({
    namaBarang,
    hargaYuan,
    qty,
    feePersen: 10,
    ongkirIdr: 0,
    hargaSatuanIdr: subtotalIdr / qty,
    subtotalIdr,
  });

  await makeOrder(
    { statusBayar: "DP", nominalDp: 200000, createdBy: timId, catatan: "Koper biru, titip di bandara" },
    siti,
  );
  await makeOrder(
    {
      tanggal: "2026-11-08",
      statusBayar: "LUNAS",
      statusKirim: "KIRIM_KE_KURIR_LOKAL",
      resiLokal: "JNE0123456789",
      totalTagihan: 1490000,
      totalModalYuan: 550,
    },
    budi,
  );
  await makeOrder(
    {
      tanggal: "2026-11-09",
      totalTagihan: 875000,
      totalModalYuan: 320,
      items: [
        item("Kemeja linen", 120, 2, 528000),
        item("Topi bucket", 40, 1, 88000),
        item("Kaos kaki (5 pasang)", 30, 2, 132000),
        item("Gantungan kunci", 10, 4, 88000),
      ],
    },
    rina,
  );
  await makeOrder({ tanggal: "2026-11-10", statusBayar: "BELUM_LUNAS", statusKirim: "MASUK_KOPER" }, dewi);
  await makeOrder({ tanggal: "2026-11-05", statusBayar: "DIBATALKAN" }, budi);
  await makeOrder({ tanggal: "2026-11-04", statusBayar: "REFUNDED", statusKirim: "SELESAI" }, rina);
}

let ids: { admin: number; tim: number };

test.beforeEach(async () => {
  const { admin, tim } = await seedAccounts();
  ids = { admin: admin.id, tim: tim.id };
  await seedKurs({ rate: 2000 });
  await seedOrders(tim.id);
});

async function noSideScroll(page: Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `scroll samping di ${label}`).toBeLessThanOrEqual(0);
}

test.describe("Tabel Pesanan (SPEC § 1.2, § 6.7)", () => {
  test("admin dan tim: kartu, pil, badge DP bernominal, WA + Bayar terlihat, tanpa scroll samping", async ({
    page,
  }) => {
    for (const email of ["admin@jastip.test", "tim@jastip.test"]) {
      await page.context().clearCookies();
      await page.setViewportSize(DESKTOP);
      await loginAs(page, email);
      await page.goto("/orders");

      await expect(page).toHaveTitle("Pesanan & Pelanggan, BYROSECARRY");
      await expect(page.getByRole("heading", { level: 1, name: "Pesanan & Pelanggan" })).toBeVisible();
      await expect(page.getByText("Pesanan bulan ini")).toBeVisible();
      await expect(page.getByText("DP menunggu pelunasan", { exact: true })).toBeVisible();
      await expect(page.getByRole("region", { name: "Ringkasan" }).getByText("Sisa Rp 356.000")).toBeVisible();

      const pills = page.getByRole("navigation", { name: "Filter status bayar" });
      await expect(pills.getByRole("link", { name: "Semua 6" })).toHaveAttribute("aria-current", "true");
      await expect(pills.getByRole("link", { name: "Belum Lunas 2" })).toBeVisible();

      const dp = row(page, 1);
      await expect(dp.getByText("DP Rp 200.000").filter({ visible: true })).toBeVisible();
      await expect(dp.getByText("Sisa Rp 356.000")).toBeVisible();
      await expect(dp.getByRole("link", { name: "JST-CN-0001", exact: true })).toHaveAttribute("href", "/orders/1");
      const wa = dp.getByRole("link", { name: "Kirim tagihan JST-CN-0001 via WhatsApp" });
      await expect(wa).toHaveAttribute("target", "_blank");
      await expect(wa).toHaveAttribute("rel", "noopener");
      await expect(dp.getByRole("button", { name: "Bayar" })).toBeVisible();
      await expect(row(page, 4).getByRole("img", { name: "Format nomor WhatsApp pelanggan salah" })).toBeVisible();
      await expect(row(page, 2).getByText("Resi JNE0123456789").filter({ visible: true })).toBeVisible();
      await expect(row(page, 3).getByText("+2 lainnya")).toBeVisible();
      await expect(page.getByRole("link", { name: /Ekspor Excel/ })).toHaveAttribute("href", "/export/pesanan");

      // Tim: tidak ada kata profit di halaman (termasuk payload RSC di HTML).
      if (email.startsWith("tim")) expect((await page.content()).toLowerCase()).not.toMatch(/profit|laba/);

      const who = email.startsWith("admin") ? "admin" : "tim";
      await shot(page, `pesanan-${who}-desktop`);
      for (const width of [1440, 1366, 1280, 1100, 1024, 768, 600]) {
        await page.setViewportSize({ width, height: 900 });
        await noSideScroll(page, `${width}px`);
      }

      await page.setViewportSize(HP);
      await noSideScroll(page, "HP 390px");
      await expect(dp.getByText("Siti Aminah").filter({ visible: true })).toBeVisible(); // di HP semua di kolom pertama
      const bayar = await dp.getByRole("button", { name: "Bayar" }).boundingBox();
      expect(bayar!.height).toBeGreaterThanOrEqual(44);
      await shot(page, `pesanan-${who}-hp`);
      await page.setViewportSize({ width: 360, height: 800 });
      await noSideScroll(page, "HP 360px");
    }
  });

  test("pencarian, pil (membawa kata kunci), status kirim otomatis, reset, paginasi", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders");

    await page.getByPlaceholder("Kode, nama, nomor WA, barang").fill("budi");
    await page.getByRole("button", { name: "Cari", exact: true }).click();
    await expect(page).toHaveURL(/\/orders\?q=budi/);
    const pills = page.getByRole("navigation", { name: "Filter status bayar" });
    await expect(pills.getByRole("link", { name: "Semua 2" })).toBeVisible();
    await expect(pills.getByRole("link", { name: "Lunas 1" })).toHaveAttribute(
      "href",
      "/orders?q=budi&status_bayar=LUNAS",
    );
    await pills.getByRole("link", { name: "Lunas 1" }).click();
    await expect(page).toHaveURL(/status_bayar=LUNAS/);
    await expect(page.locator("tbody tr[data-order-row]")).toHaveCount(1);
    await expect(page.getByRole("link", { name: /Ekspor Excel/ })).toHaveAttribute(
      "href",
      "/export/pesanan?q=budi&status_bayar=LUNAS",
    );

    await page.getByRole("link", { name: "Reset" }).click();
    await expect(page).toHaveURL(/\/orders$/);
    await page.getByLabel("Status kirim").selectOption("MASUK_KOPER");
    await expect(page).toHaveURL(/status_kirim=MASUK_KOPER/);
    await expect(page.locator("tbody tr[data-order-row]")).toHaveCount(1);
    await expect(row(page, 4)).toBeVisible();

    await page.getByPlaceholder("Kode, nama, nomor WA, barang").fill("tidak-ada-yang-cocok");
    await page.getByRole("button", { name: "Cari", exact: true }).click();
    await expect(page.getByText("Tidak ada pesanan yang cocok")).toBeVisible();

    // 16 pesanan → 2 halaman, filter terbawa.
    for (let i = 0; i < 10; i++) await makeOrder({ tanggal: "2026-10-01" });
    await page.goto("/orders");
    await expect(page.getByText("Menampilkan 1 sampai 15 dari 16 hasil")).toBeVisible();
    await page.getByRole("link", { name: "Ke halaman 2" }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page.locator("tbody tr[data-order-row]")).toHaveCount(1);
  });

  test("tab Daftar Pelanggan: kartu, pencarian, WA tanpa teks, badge nomor rusak, ekspor", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders");
    await page.getByRole("tab", { name: "Daftar Pelanggan" }).click();
    await expect(page).toHaveURL(/\/customers$/);
    await expect(page.getByRole("tab", { name: "Daftar Pelanggan" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("Total pelanggan")).toBeVisible();
    await expect(page.getByText("≥ 2 pesanan")).toBeVisible();

    const siti = page.locator("tr", { hasText: "Siti Aminah" });
    await expect(siti.getByRole("link", { name: "Chat WhatsApp dengan Siti Aminah" })).toHaveAttribute(
      "href",
      "https://wa.me/6281234567890",
    );
    await expect(page.locator("tr", { hasText: "Dewi Lestari" }).getByText("Format WA salah")).toBeVisible();
    // Budi: 2 pesanan, total belanja tanpa yang dibatalkan.
    const budi = page.locator("tr", { hasText: "Budi Santoso" });
    await expect(budi.getByRole("link", { name: "2" })).toHaveAttribute("href", "/orders?q=6289999999999");
    await expect(budi).toContainText("Rp 1.490.000");

    await page.getByPlaceholder("Nama atau nomor WA").fill("0856");
    await page.getByRole("button", { name: "Cari", exact: true }).click();
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.getByText("Rina Wulandari")).toBeVisible();
    await expect(page.getByRole("link", { name: /Ekspor Excel/ })).toHaveAttribute("href", "/export/pelanggan?q=0856");

    await page.setViewportSize(HP);
    await noSideScroll(page, "pelanggan HP");
  });
});

test.describe("Popup Bayar dan Status Kirim (SPEC § 3.6)", () => {
  test("Bayar: DP wajib nominal < total, pesan server, toast, baris berkedip, klik ganda hanya 1 simpan", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders");

    const target = row(page, 3); // Rina, Belum Lunas, Rp 875.000
    const bayar = target.getByRole("button", { name: "Bayar" });
    await expect(async () => {
      await bayar.click({ timeout: 2000 });
      await expect(payDialog(page)).toBeVisible({ timeout: 1000 });
    }).toPass();
    const dialog = payDialog(page);
    await expect(dialog.getByText("JST-CN-0003 untuk Rina Wulandari")).toBeVisible();
    await expect(dialog.getByText("Rp 875.000")).toBeVisible();
    await expect(dialog.getByLabel("Belum Lunas")).toBeFocused();

    await dialog.getByLabel("DP", { exact: true }).check();
    const nominal = dialog.getByLabel("Nominal DP (Rp)");
    await nominal.fill("300000");
    await expect(dialog.getByText("Sisa pelunasan: Rp 575.000")).toBeVisible();
    await shot(page, "popup-bayar", { fullPage: false });

    await nominal.fill("875000");
    await expect(dialog.getByText("Sisa pelunasan: Rp 0")).toBeVisible();
    await dialog.getByRole("button", { name: "Simpan" }).click();
    await expect(
      dialog.getByText("Nominal DP harus lebih kecil dari total tagihan. Jika sudah dibayar penuh, pilih Lunas."),
    ).toBeVisible();
    await expect(nominal).toHaveValue("875000"); // isian tidak hilang
    await shot(page, "popup-bayar-ditolak", { fullPage: false });

    await nominal.fill("");
    await dialog.getByRole("button", { name: "Simpan" }).click();
    await expect(dialog.getByText("Nominal DP wajib diisi.")).toBeVisible();

    await nominal.fill("300000");

    const actions: Request[] = [];
    page.on("request", (request) => isAction(request) && actions.push(request));
    await dialog.getByRole("button", { name: "Simpan" }).dblclick();

    await expect(dialog).toBeHidden();
    await expect(page.locator(".toast-masuk").getByText("Status bayar JST-CN-0003 diperbarui.")).toBeVisible();
    await expect(target).toHaveClass(/row-flash/);
    await expect(target.getByText("DP Rp 300.000").filter({ visible: true })).toBeVisible();
    expect(actions).toHaveLength(1);
    await expect(bayar).toBeFocused(); // fokus kembali ke pemicu
    const saved = await prisma.order.findUniqueOrThrow({ where: { id: 3 } });
    expect(saved.statusBayar).toBe("DP");
    expect(saved.nominalDp?.toFixed(0)).toBe("300000");

    // Kedip hanya sekali: setelah muat ulang tidak berkedip lagi.
    await page.reload();
    await expect(row(page, 3)).not.toHaveClass(/row-flash/);

    // Escape menutup popup tanpa menyimpan.
    await row(page, 3).getByRole("button", { name: "Bayar" }).click();
    await page.keyboard.press("Escape");
    await expect(payDialog(page)).toBeHidden();
  });

  test("Status Kirim lewat menu ⋯: peringatan belum lunas, ditolak server, lalu resi + catatan tersimpan", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    await page.goto("/orders");

    const target = row(page, 1); // DP
    await expect(async () => {
      await target.getByRole("button", { name: "Aksi lain untuk JST-CN-0001" }).click({ timeout: 2000 });
      await expect(target.getByRole("link", { name: "Lihat detail" })).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(target.getByRole("link", { name: "Lihat detail" })).toHaveAttribute("href", "/orders/1");
    await target.getByRole("button", { name: "Status Kirim" }).click();

    const dialog = shipDialog(page);
    await expect(dialog.getByLabel("Catatan (mis. kendala bagasi)")).toHaveValue("Koper biru, titip di bandara");
    await dialog.getByLabel("Status kirim").selectOption("KIRIM_KE_KURIR_LOKAL");
    await expect(
      dialog.getByText("Pesanan ini belum lunas. Kirim ke kurir lokal hanya bisa setelah lunas."),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Simpan" }).click();
    await expect(
      dialog.getByText("Pesanan belum lunas. Tahan pengiriman dan kirim tagihan pelunasan via WhatsApp dulu."),
    ).toBeVisible();

    await dialog.getByLabel("Status kirim").selectOption("TIBA_DI_INDONESIA");
    await dialog.getByLabel("Resi lokal (opsional)").fill("SICEPAT-77");
    await dialog.getByLabel("Catatan (mis. kendala bagasi)").fill("Koper 2");
    await dialog.getByRole("button", { name: "Simpan" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator(".toast-masuk").getByText("Status kirim JST-CN-0001 diperbarui.")).toBeVisible();
    await expect(target.getByText("Tiba di Indonesia").filter({ visible: true })).toBeVisible();
    await expect(target.getByText("Resi SICEPAT-77").filter({ visible: true })).toBeVisible();
    expect(await prisma.order.findUniqueOrThrow({ where: { id: 1 } })).toMatchObject({
      statusKirim: "TIBA_DI_INDONESIA",
      resiLokal: "SICEPAT-77",
      catatan: "Koper 2",
    });
  });
});

test.describe("Detail pesanan (SPEC § 6.8)", () => {
  test("admin melihat Rincian Profit; tim tidak menerima profit di HTML maupun payload RSC", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    await page.goto("/orders/1");
    await expect(page).toHaveTitle("Pesanan JST-CN-0001, BYROSECARRY");
    await expect(page.getByRole("link", { name: "Tabel Pesanan" })).toHaveAttribute("href", "/orders");
    const profit = page.locator("section", { hasText: "Rincian Profit" });
    await expect(profit.getByText("Rp 501.000")).toBeVisible();
    await expect(profit.getByText("Rp 15.000")).toBeVisible();
    await expect(profit.getByText("Rp 40.000")).toBeVisible();
    await shot(page, "detail-admin");

    await page.context().clearCookies();
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders/1");
    await expect(page.getByText("Rincian Internal")).toBeVisible();
    const main = page.locator("main");
    await expect(main.getByText("¥1 = Rp 2.000,00")).toBeVisible();
    await expect(main.getByText("¥ 250,50")).toBeVisible();
    await expect(main.getByText("Dibuat oleh").locator("..")).toContainText("Tim Jastip");
    await expect(page.getByText("Koper biru, titip di bandara")).toBeVisible();
    await expect(page.getByText("Sisa Pelunasan")).toBeVisible();
    const html = (await page.content()).toLowerCase();
    expect(html).not.toMatch(/profit|laba/);
    expect(html).not.toContain("501.000");
    expect(html).not.toContain("40.000");
    await shot(page, "detail-tim");

    await page.setViewportSize(HP);
    await noSideScroll(page, "detail HP");
  });

  test("link invoice: sama dengan pesan WA, tombol salin centang 2 detik, Lihat sebagai Pelanggan", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders/1");

    const token = (await prisma.order.findUniqueOrThrow({ where: { id: 1 } })).invoiceToken!;
    const link = `http://127.0.0.1:3100/invoice/${token}`;
    await expect(page.getByLabel("Link invoice untuk pelanggan")).toHaveValue(link);
    await expect(page.getByRole("link", { name: "Lihat sebagai Pelanggan" })).toHaveAttribute("href", link);
    const wa = await page.getByRole("link", { name: "Kirim tagihan via WhatsApp" }).getAttribute("href");
    expect(decodeURIComponent(wa!.split("?text=")[1])).toContain(`Invoice: ${link}`);

    await page.getByRole("button", { name: "Salin link invoice" }).click();
    await expect(page.getByRole("button", { name: "Link invoice tersalin" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
    await expect(page.getByRole("button", { name: "Salin link invoice" })).toBeVisible({ timeout: 4000 });
  });

  test("Bayar dari detail tetap di detail; kode di tabel menuju detail; pesanan tidak ada 404", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders");
    await row(page, 1).getByRole("link", { name: "JST-CN-0001", exact: true }).click();
    await expect(page).toHaveURL(/\/orders\/1$/);

    await expect(async () => {
      await page.getByRole("button", { name: "Bayar" }).click({ timeout: 2000 });
      await expect(payDialog(page)).toBeVisible({ timeout: 1000 });
    }).toPass();
    await payDialog(page).getByLabel("Lunas", { exact: true }).check();
    await payDialog(page).getByRole("button", { name: "Simpan" }).click();
    await expect(page.locator(".toast-masuk").getByText("Status bayar JST-CN-0001 diperbarui.")).toBeVisible();
    await expect(page).toHaveURL(/\/orders\/1$/);
    await expect(
      page.locator("section[aria-label='Status dan aksi']").getByText("Lunas", { exact: true }),
    ).toBeVisible();

    const missing = await page.goto("/orders/999");
    expect(missing!.status()).toBe(404);
    await page.context().clearCookies();
    await page.goto("/orders/1");
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("Invoice publik (SPEC § 2.10, § 6.9)", () => {
  test("bisa dibuka tanpa login, noindex + no-referrer, tanpa modal/profit/data internal", async ({ page }) => {
    const token = (await prisma.order.findUniqueOrThrow({ where: { id: 1 } })).invoiceToken!;
    await page.setViewportSize(HP);
    const response = await page.goto(`/invoice/${token}`);
    expect(response!.status()).toBe(200);
    await expect(page).toHaveTitle("Invoice JST-CN-0001, BYROSECARRY");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
    await expect(page.getByRole("heading", { level: 1, name: "Invoice" })).toBeVisible();
    await expect(page.getByText("Siti Aminah")).toBeVisible();
    await expect(page.getByText("DP Rp 200.000")).toBeVisible();
    await expect(page.getByText("Sisa Pelunasan")).toBeVisible();
    await expect(page.getByText("Terima kasih sudah memakai jasa titip kami.")).toBeVisible();
    await noSideScroll(page, "invoice HP");
    await shot(page, "invoice-publik-hp");

    const html = (await page.content()).toLowerCase();
    for (const forbidden of [
      "profit",
      "laba",
      "modal",
      "250,50",
      "2.000,00",
      "koper biru",
      "tim jastip",
      "6281234567890",
      "jst-cn-0002",
    ]) {
      expect(html, forbidden).not.toContain(forbidden);
    }
    await expect(page.getByRole("button", { name: "Buat Pesanan" })).toHaveCount(0); // tanpa kerangka aplikasi

    await page.setViewportSize(DESKTOP);
    await shot(page, "invoice-publik-desktop");
  });

  test("token salah, nomor urut, dan link lama tidak sah semuanya 404 yang sama; link lama sah dialihkan 301", async ({
    request,
  }) => {
    const token = (await prisma.order.findUniqueOrThrow({ where: { id: 1 } })).invoiceToken!;
    const changed = (token[0] === "a" ? "b" : "a") + token.slice(1);
    const guesses = [
      "/invoice/1",
      "/invoice/999",
      `/invoice/${"x".repeat(40)}`,
      `/invoice/${changed}`,
      `/invoice/${token.slice(0, 39)}`,
    ];

    const sign = (id: number) =>
      createHmac("sha256", LARAVEL_KEY).update(`http://127.0.0.1:3100/invoice/${id}`).digest("hex");
    guesses.push(
      `/invoice/2?signature=${sign(1)}`,
      `/invoice/999?signature=${sign(999)}`,
      `/invoice/1?signature=${sign(1)}&x=1`,
    );

    for (const url of guesses) {
      const response = await request.get(url, { maxRedirects: 0 });
      expect(response.status(), url).toBe(404);
      expect(await response.text(), url).toContain("Halaman Tidak Ditemukan");
    }

    const legacy = await request.get(`/invoice/1?signature=${sign(1)}`, { maxRedirects: 0 });
    expect(legacy.status()).toBe(301);
    expect(legacy.headers().location).toMatch(new RegExp(`^(http://127\\.0\\.0\\.1:3100)?/invoice/${token}$`));
  });

  test("dibatasi 60 permintaan per menit per IP", async ({ request }) => {
    const token = (await prisma.order.findUniqueOrThrow({ where: { id: 1 } })).invoiceToken!;
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) statuses.push((await request.get(`/invoice/${token}`)).status());
    expect(statuses.slice(0, 60).every((s) => s === 200)).toBe(true);
    expect(statuses[60]).toBe(429);
  });
});

test.describe("Keamanan khusus Next.js: tim tidak menerima profit (SPEC § 4.1)", () => {
  test("HTML, payload RSC navigasi, respons server action, route handler, dan file ekspor bersih dari profit", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");

    const payloads: { url: string; body: string }[] = [];
    page.on("response", async (response) => {
      const type = response.headers()["content-type"] ?? "";
      if (!type.includes("text/x-component")) return;
      try {
        payloads.push({ url: response.url(), body: await response.text() });
      } catch {
        // respons yang sudah dibuang browser
      }
    });

    // 1. HTML (berisi payload RSC awal) setiap halaman milik tim.
    for (const url of [
      "/dashboard",
      "/orders",
      "/orders?status_bayar=DP",
      "/orders/1",
      "/orders/2",
      "/customers",
      "/profile",
    ]) {
      await page.goto(url);
      const html = (await page.content()).toLowerCase();
      expect(html, url).not.toMatch(/profit|laba/);
      expect(html, url).not.toContain("/export/rekap-keuangan");
      expect(html, url).not.toContain("40.000"); // profit pesanan 1
    }

    // 2. Payload RSC saat berpindah halaman di dalam aplikasi.
    await page.goto("/orders");
    await page.getByRole("tab", { name: "Daftar Pelanggan" }).click();
    await expect(page).toHaveURL(/\/customers$/);
    await page.getByRole("tab", { name: "Tabel Pesanan" }).click();
    await expect(page).toHaveURL(/\/orders$/);
    await row(page, 1).getByRole("link", { name: "JST-CN-0001", exact: true }).click();
    await expect(page).toHaveURL(/\/orders\/1$/);
    await expect(page.getByText("Rincian Internal")).toBeVisible();

    // 3. Respons server action (Bayar) dan payload RSC setelah refresh.
    await expect(async () => {
      await page.getByRole("button", { name: "Bayar" }).click({ timeout: 2000 });
      await expect(payDialog(page)).toBeVisible({ timeout: 1000 });
    }).toPass();
    await payDialog(page).getByLabel("Lunas", { exact: true }).check();
    await payDialog(page).getByRole("button", { name: "Simpan" }).click();
    await expect(page.locator(".toast-masuk")).toBeVisible();
    await page.waitForTimeout(500);

    expect(payloads.length, "payload RSC tertangkap").toBeGreaterThan(2);
    expect(
      payloads.some((p) => p.body.includes("JST-CN-0001")),
      "payload memuat data pesanan",
    ).toBe(true);
    for (const { url, body } of payloads) {
      expect(body.toLowerCase(), url).not.toMatch(/profit|laba/);
      expect(body, url).not.toMatch(/40\.000|"40000/);
    }

    // 4. Route handler JSON dan file ekspor.
    const search = await page.request.get("/customers/search?q=");
    expect((await search.text()).toLowerCase()).not.toMatch(/profit|laba/);
    for (const url of ["/export/pesanan", "/export/pelanggan"]) {
      const response = await page.request.get(url);
      expect(response.status(), url).toBe(200);
      const book = new ExcelJS.Workbook();
      await book.xlsx.load((await response.body()) as never);
      book.eachSheet((sheet) => {
        sheet.eachRow((r) => expect(JSON.stringify(r.values).toLowerCase(), url).not.toMatch(/profit|laba/));
      });
    }
    // Rekap keuangan 403 untuk tim.
    expect((await page.request.get("/export/rekap-keuangan")).status()).toBe(403);
  });
});

test.describe("Ekspor, lonceng, kartu sidebar, pemberitahuan pesanan baru", () => {
  test("tombol Ekspor Excel mengunduh file bernama pesanan_YYYY-MM-DD_HHmmss.xlsx", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders?status_bayar=DP");
    const downloading = page.waitForEvent("download");
    await page.getByRole("link", { name: /Ekspor Excel/ }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/^pesanan_\d{4}-\d{2}-\d{2}_\d{6}\.xlsx$/);
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(await download.path());
    const sheet = book.getWorksheet("Pesanan")!;
    expect(sheet.rowCount).toBe(2);
    expect(sheet.getCell("A2").value).toBe("JST-CN-0001");
  });

  test("lonceng dan kartu sidebar menampilkan pesanan DP menunggu pelunasan; badge Pesanan berjalan", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    const bell = page.getByRole("link", { name: "Pengingat pelunasan DP" });
    await expect(bell).toHaveAttribute("title", "Pelunasan DP tertunda: 1");
    await expect(bell).toHaveAttribute("href", "/orders?status_bayar=DP");
    const sidebar = page.locator("aside");
    await expect(sidebar.getByText("1 pesanan DP menunggu pelunasan")).toBeVisible();
    await expect(sidebar.getByRole("link", { name: "Lihat pesanan" })).toHaveAttribute(
      "href",
      "/orders?status_bayar=DP",
    );
    // Berjalan: aktif (Belum Lunas, DP, Lunas) dan belum Selesai → pesanan 1, 2, 3, 4.
    await expect(sidebar.getByRole("link", { name: /^Pesanan/ }).locator(".side-badge")).toHaveText("4");
  });

  test("setelah Buat Pesanan di halaman Pesanan: 'Pesanan baru tersimpan.' + Muat ulang tabel", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders");
    await expect(async () => {
      await page.getByRole("button", { name: "Buat Pesanan", exact: true }).click({ timeout: 2000 });
      await expect(page.getByRole("dialog", { name: "Buat Pesanan" })).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.locator("#om-nama").fill("Joko");
    await page.locator("#om-wa").fill("081277778888");
    await page.locator("#om-nama-0").fill("Jaket");
    await page.locator("#om-yuan-0").fill("100");
    await page.locator("#om-qty-0").fill("1");
    await page.locator("#om-fee-0").fill("10");
    await page.getByRole("button", { name: "Simpan Pesanan" }).click();
    await expect(page.getByText("Pesanan JST-CN-0007 tersimpan.")).toBeVisible();
    await page.getByRole("dialog", { name: "Buat Pesanan" }).getByRole("button", { name: "Tutup" }).last().click();

    await expect(page.getByText("Pesanan baru tersimpan.")).toBeVisible();
    await page.getByRole("link", { name: "Muat ulang tabel" }).click();
    await expect(row(page, 7)).toBeVisible();
    expect(ids.tim).toBeGreaterThan(0);
  });
});
