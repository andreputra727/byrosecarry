import path from "node:path";
import ExcelJS from "exceljs";
import { type Locator, type Page, expect, test } from "@playwright/test";
import { prisma } from "../../src/lib/db";
import { makeOrder } from "../helpers/factories";
import { loginAs, seedAccounts, seedKurs } from "./helpers";

// Dashboard (SPEC § 1.2, § 2.3, § 6.10, § 6.15 no. 9, § 7.9) dan ekspor Rekap Keuangan (§ 6.12 no. 5–6, § 7.3).

async function shot(page: Page, name: string) {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(1300); // animasi masuk grafik (±900 ms) selesai
  await page.mouse.move(0, 0);
  await page.screenshot({ path: path.join(process.env.SHOT_DIR, `${name}.png`), fullPage: true });
}

const DESKTOP = { width: 1440, height: 900 };
const HP = { width: 390, height: 844 };

const pad = (n: number) => String(n).padStart(2, "0");
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** Bulan berjalan WIB dan bulan lalu, sebagai { y, m } (m 1–12). */
function months() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit" })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value]),
  );
  const now = { y: Number(parts.year), m: Number(parts.month) };
  const prev = now.m === 1 ? { y: now.y - 1, m: 12 } : { y: now.y, m: now.m - 1 };
  return { now, prev, date: (b: { y: number; m: number }, d: number) => `${b.y}-${pad(b.m)}-${pad(d)}` };
}

/**
 * Data contoh (sama dengan tes Laravel DashboardTest): 4 pesanan contoh SPEC § 2.1, tagihan Rp 556.000,
 * modal ¥ 250,50, kurs 2000, ongkir Rp 15.000 → profit Rp 40.000 per pesanan. Pelanggan dan nomor fiktif.
 */
async function seedDashboard() {
  const { now, prev, date } = months();
  await makeOrder(
    { tanggal: date(now, 2), statusBayar: "LUNAS" },
    { nama: "Siti Aminah", whatsapp: "6281234567890", alamat: "Medan" },
  );
  await makeOrder(
    { tanggal: date(now, 5), statusBayar: "DP", nominalDp: 100000 },
    { nama: "Budi Santoso", whatsapp: "6289999999999", alamat: "Surabaya" },
  );
  await makeOrder(
    { tanggal: date(prev, 15), statusBayar: "BELUM_LUNAS" },
    { nama: "Rina Wulandari", whatsapp: "6285611112222", alamat: null },
  );
  await makeOrder(
    { tanggal: date(prev, 20), statusBayar: "DIBATALKAN" },
    { nama: "Dewi Lestari", whatsapp: "6287712345678", alamat: "Bandung" },
  );
}

test.beforeEach(async () => {
  await seedAccounts();
  await seedKurs({ rate: 2000 });
  await seedDashboard();
});

test("angka miliaran di panel ringkasan tidak melewati kolomnya di semua lebar layar", async ({ page }) => {
  await prisma.order.updateMany({ data: { totalTagihan: "98765432109", totalModalYuan: "12345678.90" } });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [email, jumlah] of [["admin@jastip.test", 5], ["tim@jastip.test", 4]] as const) {
    await page.context().clearCookies();
    await loginAs(page, email);
    for (const url of ["/dashboard", "/orders"]) {
      await page.goto(url);
      const angka = page.locator(".ringkasan-nilai");
      await expect(angka).toHaveCount(url === "/dashboard" ? jumlah : 4);
      for (const width of [360, 390, 640, 768, 1024, 1200, 1280, 1366, 1440, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        // Dua frame: ukuran huruf baru menyusul setelah lebar berubah (transisi 0,01 ms di mode kurangi gerak).
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const lebih = await angka.evaluateAll((els) =>
          els.map((el) => {
            const isi = document.createRange();
            isi.selectNodeContents(el.querySelector("[data-countup]") ?? el);
            return Math.round(isi.getBoundingClientRect().right - el.getBoundingClientRect().right);
          }),
        );
        expect(Math.max(...lebih), `${email} ${url} ${width}px: ${lebih}`).toBeLessThanOrEqual(0);
      }
    }
  }
});

const card = (page: Page, title: string) =>
  page.locator("section.card", { has: page.getByRole("heading", { level: 2, name: title, exact: true }) });

const box = async (locator: Locator) => (await locator.boundingBox())!;

async function noSideScroll(page: Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `scroll samping di ${label}`).toBeLessThanOrEqual(0);
}

/** Kolom panel ringkasan (SPEC § 11.14): yang sebaris harus sama tinggi. */
async function statRowsEqualHeight(page: Page) {
  const boxes = await page.locator(".ringkasan [data-kolom]").evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), height: Math.round(r.height) };
    }),
  );
  const rows = new Map<number, number[]>();
  for (const b of boxes) rows.set(b.top, [...(rows.get(b.top) ?? []), b.height]);
  for (const heights of rows.values()) expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
  return boxes;
}

test.describe("Dashboard admin (SPEC § 6.10 no. 2, 4–6, 8)", () => {
  test("panel ringkasan 5 kolom dengan angka data contoh, grafik Omset vs Profit 2/3 + status pembayaran 1/3, Pesanan Terbaru selebar penuh", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    await expect(page).toHaveTitle("Dashboard, BYROSECARRY");

    // Satu panel ringkasan, 5 kolom sebaris (SPEC § 11.14), tanpa kotak ikon dan badge.
    const stats = page.getByRole("region", { name: "Ringkasan" });
    const kolom = stats.locator("[data-kolom]");
    await expect(kolom).toHaveCount(5);
    expect(await kolom.evaluateAll((els) => els.map((el) => el.getAttribute("data-kolom")))).toEqual([
      "uang-masuk",
      "profit",
      "modal",
      "pesanan",
      "pelanggan",
    ]);
    const tops = await kolom.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    await expect(stats.locator(".icon-box")).toHaveCount(0);
    const value = (key: string) => stats.locator(`[data-kolom="${key}"] .ringkasan-nilai .sr-only`);
    await expect(value("uang-masuk")).toHaveText("Rp 656.000");
    await expect(value("profit")).toHaveText("Rp 120.000");
    await expect(value("modal")).toHaveText("¥ 751,50");
    await expect(value("pesanan")).toHaveText("2");
    await expect(value("pelanggan")).toHaveText("4");
    // Angka pendukung dari data asli: bulan ini, modal × kurs hari ini (2000), lunas/DP, pelanggan baru.
    await expect(stats.getByText("Rp 656.000 bulan ini")).toBeVisible();
    await expect(stats.getByText("Rp 80.000 bulan ini")).toBeVisible();
    await expect(stats.getByText("≈ Rp 1.503.000 di kurs hari ini")).toBeVisible();
    await expect(stats.getByText("1 lunas · 1 DP")).toBeVisible();
    await expect(stats.getByText("4 baru bulan ini")).toBeVisible();
    // Uang masuk & Profit lebih lebar dari kolom lain; sparkline 6 bulan dengan nilai untuk pembaca layar.
    const um = await box(stats.locator(`[data-kolom="uang-masuk"]`));
    const modal = await box(stats.locator(`[data-kolom="modal"]`));
    expect(um.width / modal.width).toBeGreaterThan(1.3);
    await expect(stats.locator(".sparkline")).toHaveCount(2);
    await expect(stats.locator(`[data-kolom="uang-masuk"] .sparkline .sr-only`)).toContainText(
      "Uang masuk 6 bulan terakhir:",
    );
    // Definisi pindah ke ikon info: tersembunyi, muncul saat difokus keyboard, Esc menutup, terhubung aria-describedby.
    const tip = stats.getByRole("button", { name: "Keterangan Uang masuk" });
    // role=tooltip yang tersembunyi tidak ada di pohon aksesibilitas, jadi dicari lewat atributnya.
    const tipText = stats.locator("[role=tooltip]").filter({ hasText: "tagihan pesanan Lunas penuh ditambah nominal DP" });
    await expect(tipText).toBeHidden();
    await tip.focus();
    await expect(tipText).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tipText).toBeHidden();
    await expect(tip).toHaveAttribute("aria-describedby", (await tipText.getAttribute("id"))!);
    await page.mouse.click(5, 5);
    await stats.getByRole("button", { name: "Keterangan Profit" }).hover();
    await expect(stats.getByRole("tooltip").filter({ hasText: "Estimasi dari semua pesanan aktif" })).toBeVisible();
    await page.mouse.move(0, 0);
    // Seluruh kolom Pelanggan adalah tautan ke Daftar Pelanggan.
    const pelanggan = stats.getByRole("link", { name: /Pelanggan.*buka Daftar Pelanggan/ });
    await expect(pelanggan).toHaveAttribute("href", "/customers");
    const link = await box(pelanggan);
    const cell = await box(stats.locator(`[data-kolom="pelanggan"]`));
    expect(link.height).toBeGreaterThan(cell.height - 16);

    // Grafik: canvas siap, aria-label berisi 6 bulan berturut-turut dengan omset dan profit per bulan.
    const chart = card(page, "Omset vs Profit per Bulan");
    await expect(chart.getByText("6 bulan terakhir, dari semua pesanan aktif (Belum Lunas, DP, Lunas) termasuk yang belum lunas")).toBeVisible();
    // Tanpa kotak ikon di judul kartu mana pun.
    await expect(page.locator("main .icon-box")).toHaveCount(0);
    const canvas = chart.locator("canvas[role=img]");
    await expect(canvas).toBeVisible();
    const { now, prev } = months();
    // Satu sumbu Rupiah: legenda kecil selalu tampil (Omset, Profit), tanpa label ujung seri dan sumbu kanan.
    await expect(chart.locator("[data-grafik][data-siap]")).toHaveCount(1);
    const legenda = chart.getByRole("list", { name: "Keterangan grafik" });
    await expect(legenda.getByRole("listitem")).toHaveText([
      "Omset (nilai pesanan), garis utuh",
      "Profit (estimasi), garis putus-putus",
    ]);
    await expect(legenda).toBeVisible();
    expect((await box(legenda)).width).toBeGreaterThan(100);
    const label = (await canvas.getAttribute("aria-label"))!;
    expect(label).toContain(`${BULAN[now.m - 1]} ${now.y} omset Rp 1.112.000, profit Rp 80.000`);
    expect(label).toContain(`${BULAN[prev.m - 1]} ${prev.y} omset Rp 556.000, profit Rp 40.000`);
    expect(label.match(/omset Rp/g)).toHaveLength(6);
    await expect(chart.locator("[data-chart-skeleton]")).toHaveCount(0);

    // Tata letak: grafik 2/3 + status pembayaran 1/3 sebaris dan sama tinggi; Pesanan Terbaru selebar keduanya.
    const donut = card(page, "Status Pembayaran");
    const latest = card(page, "Pesanan Terbaru");
    // Kursor di luar kartu: kartu yang disorot naik 2px dan akan menggeser hasil ukur.
    await page.mouse.move(0, 0);
    await page.waitForTimeout(300);
    const [c, d, l] = [await box(chart), await box(donut), await box(latest)];
    expect(Math.abs(c.y - d.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(c.height - d.height)).toBeLessThanOrEqual(1);
    expect(c.width / d.width).toBeGreaterThan(1.9);
    expect(l.y).toBeGreaterThan(c.y + c.height);
    expect(Math.abs(l.width - (d.x + d.width - c.x))).toBeLessThanOrEqual(1);
    await statRowsEqualHeight(page);
    await noSideScroll(page, "dashboard admin");

    await expect(page.getByRole("link", { name: /Ekspor Rekap Keuangan/ })).toHaveAttribute(
      "href",
      "/export/rekap-keuangan",
    );
    await shot(page, "dashboard-admin-desktop");

    // Sorot (mouse atau keyboard): garis bantu + tooltip kartu kecil berisi bulan, Omset, Profit.
    const kartuTip = chart.locator(".grafik-tip");
    await expect(kartuTip).not.toHaveAttribute("data-tampil", "");
    const grup = chart.getByRole("group", { name: /^Grafik Omset vs Profit/ });
    await grup.focus();
    await page.keyboard.press("End");
    await expect(kartuTip).toHaveAttribute("data-tampil", "");
    for (const teks of [`${BULAN[now.m - 1]} ${now.y}`, "Omset", "Rp 1.112.000", "Profit", "Rp 80.000"]) {
      await expect(kartuTip).toContainText(teks);
    }
    await page.keyboard.press("ArrowLeft");
    for (const teks of [`${BULAN[prev.m - 1]} ${prev.y}`, "Rp 556.000", "Rp 40.000"]) {
      await expect(kartuTip).toContainText(teks);
    }
    await expect(chart.locator("p[aria-live=polite]")).toHaveText(
      `${BULAN[prev.m - 1]} ${prev.y}: omset Rp 556.000, profit Rp 40.000`,
    );
    await page.keyboard.press("Escape");
    await expect(kartuTip).not.toHaveAttribute("data-tampil", "");
    const area = await box(canvas);
    await page.mouse.move(area.x + area.width * 0.3, area.y + area.height / 2);
    await expect(kartuTip).toHaveAttribute("data-tampil", "");
    await expect(kartuTip).toContainText("Omset");
    if (process.env.SHOT_DIR) {
      await chart.screenshot({ path: path.join(process.env.SHOT_DIR, "dashboard-admin-tooltip.png") });
    }
    await page.mouse.move(0, 0);
  });

  test("5 & 6. tombol Ekspor Rekap Keuangan mengunduh rekap bulanan + profit per pesanan", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    const downloading = page.waitForEvent("download");
    await page.getByRole("link", { name: /Ekspor Rekap Keuangan/ }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/^rekap-keuangan_\d{4}-\d{2}-\d{2}_\d{6}\.xlsx$/);
    if (process.env.SHOT_DIR) await download.saveAs(path.join(process.env.SHOT_DIR, "contoh-rekap-keuangan.xlsx"));

    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(await download.path());
    const { now, prev } = months();
    const rekap = book.getWorksheet("Rekap Bulanan")!;
    const values = (n: number) => (rekap.getRow(n).values as unknown[]).slice(1);
    expect(values(2)).toEqual([`${BULAN[prev.m - 1]} ${prev.y}`, 1, 556000, 250.5, 501000, 15000, 40000]);
    expect(values(3)).toEqual([`${BULAN[now.m - 1]} ${now.y}`, 2, 1112000, 501, 1002000, 30000, 80000]);
    expect(values(4)).toEqual(["TOTAL", 3, 1668000, 751.5, 1503000, 45000, 120000]);
    expect(String(rekap.getCell("A6").value)).toMatch(/^Keterangan: Omset \(nilai pesanan\) & Profit \(estimasi\)/);
    const detail = book.getWorksheet("Profit per Pesanan")!;
    expect(detail.getCell("J2").value).toBe(40000);
    expect(detail.getCell("J2").numFmt).toBe("#,##0");
  });

  test("Status Pembayaran: diagram lingkaran + daftar (jumlah, persen, total tagihan), tiap baris ke Tabel Pesanan terfilter", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    const status = card(page, "Status Pembayaran");
    await expect(status.getByText("Semua pesanan")).toBeVisible();
    // Donut SVG dari server, bukan kanvas Chart.js.
    await expect(status.locator("canvas")).toHaveCount(0);
    const donat = status.getByTestId("status-donat");
    // Tengah: persen Lunas (1 dari 4 pesanan = 25%) dan total pesanan.
    await expect(donat.locator(".donat-info[data-utama] .sr-only")).toHaveText("25");
    await expect(donat.locator(".donat-info[data-utama]")).toContainText("%lunas dari 4 pesanan");

    // Satu segmen per status yang ada isinya (Refunded 0 tidak digambar), sudut sebanding jumlah, sudut segmen
    // membulat (garis tepi bersambungan bulat, sewarna isinya), cincin tebal, warna status tetap.
    const segmen = donat.locator(".donat-segmen");
    await expect(segmen).toHaveCount(4);
    await page.waitForTimeout(1100); // animasi masuk selesai
    const info = await segmen.evaluateAll((els) =>
      els.map((el) => {
        const s = getComputedStyle(el);
        return {
          kode: el.getAttribute("data-kode"),
          derajat: Number(el.getAttribute("data-derajat")),
          isi: s.fill,
          tepi: s.stroke,
          sambungan: s.strokeLinejoin,
        };
      }),
    );
    expect(info.map((s) => s.kode)).toEqual(["BELUM_LUNAS", "DP", "LUNAS", "DIBATALKAN"]);
    for (const s of info) {
      expect(s.derajat).toBe(90);
      expect(s.tepi).toBe(s.isi);
      expect(s.sambungan).toBe("round");
    }
    expect(info.map((s) => s.isi)).toEqual([
      "rgb(239, 212, 122)",
      "rgb(238, 177, 125)",
      "rgb(46, 158, 107)",
      "rgb(209, 213, 219)",
    ]);
    expect(await donat.locator(".donat-jalur").evaluate((el) => getComputedStyle(el).strokeWidth)).toBe("22px");

    // Daftar: kotak warna, nama, jumlah, persen, total tagihan per status.
    const baris = status.getByRole("listitem");
    await expect(baris).toHaveCount(5);
    await expect(baris.nth(0)).toHaveText("Belum Lunas1 pesanan,25%total tagihan Rp 556.000");
    await expect(baris.nth(4)).toHaveText("Refunded0 pesanan,0%total tagihan Rp 0");
    await expect(baris.locator(".status-kotak")).toHaveCount(5);
    // Daftar di bawah donut.
    const [ring, list] = [await box(donat), await box(status.getByRole("list"))];
    expect(list.y).toBeGreaterThan(ring.y + ring.height);
    // Nama status tidak terpotong di kolom 1/3 (1440px).
    const clipped = await status
      .locator("li a span.truncate")
      .evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent));
    expect(clipped).toEqual([]);

    // Menyorot baris membesarkan segmennya, meredupkan yang lain, dan tengah berganti ke status itu.
    await status.getByRole("link", { name: /^DP/ }).hover();
    await expect.poll(() => segmen.nth(1).evaluate((el) => getComputedStyle(el).transform)).not.toBe("none");
    await expect.poll(() => segmen.nth(0).evaluate((el) => getComputedStyle(el).opacity)).toBe("0.3");
    await expect(donat.locator('.donat-info[data-kode="DP"]')).toHaveCSS("opacity", "1");
    await expect(donat.locator('.donat-info[data-kode="DP"]')).toHaveText("25%DP");
    await expect(donat.locator(".donat-info[data-utama]")).toHaveCSS("opacity", "0");
    // Baris tanpa pesanan (Refunded 0) tidak meredupkan donut dan tidak mengosongkan tengahnya.
    await status.getByRole("link", { name: /^Refunded/ }).hover();
    await expect.poll(() => segmen.nth(0).evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
    await expect(donat.locator(".donat-info[data-utama]")).toHaveCSS("opacity", "1");

    // Tiap baris menuju Tabel Pesanan terfilter status itu.
    await expect(status.getByRole("link", { name: /^Dibatalkan/ })).toHaveAttribute(
      "href",
      "/orders?status_bayar=DIBATALKAN",
    );
    await status.getByRole("link", { name: /^DP/ }).click();
    await expect(page).toHaveURL(/\/orders\?status_bayar=DP$/);
    await expect(page.locator("tbody tr")).toHaveCount(1);
  });
});

test.describe("Dashboard tim (SPEC § 4.1, § 6.10 no. 3, 7)", () => {
  test("panel 4 kolom tanpa profit; status pembayaran 1/3 + Pesanan Terbaru 2/3; HTML, payload RSC, dan rekap bersih dari profit", async ({
    page,
  }) => {
    const payloads: string[] = [];
    page.on("response", async (response) => {
      if (!(response.headers()["content-type"] ?? "").includes("text/x-component")) return;
      try {
        payloads.push(await response.text());
      } catch {
        // respons yang sudah dibuang browser
      }
    });

    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");

    const stats = page.getByRole("region", { name: "Ringkasan" });
    await expect(stats.locator("[data-kolom]")).toHaveCount(4);
    await expect(stats.locator(`[data-kolom="profit"]`)).toHaveCount(0);
    await expect(stats.getByText("Uang masuk", { exact: true })).toBeVisible();
    await expect(stats.locator(".ringkasan-nilai .sr-only", { hasText: "Rp 656.000" })).toHaveCount(1);
    await expect(stats.locator(".ringkasan-nilai .sr-only", { hasText: "¥ 751,50" })).toHaveCount(1);
    await expect(stats.getByText("1 lunas · 1 DP")).toBeVisible();
    await expect(stats.locator(".sparkline")).toHaveCount(1);
    await expect(card(page, "Omset vs Profit per Bulan")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Ekspor/ })).toHaveCount(0);

    // Tim juga melihat donut status dengan total tagihan per status (bukan profit), tanpa kanvas grafik.
    const statusTim = card(page, "Status Pembayaran");
    await expect(statusTim.locator(".donat-segmen")).toHaveCount(4);
    await expect(statusTim.getByText("Rp 556.000")).toHaveCount(4);
    await expect(page.locator("canvas")).toHaveCount(0);
    // Tata letak tim: status pembayaran 1/3 + Pesanan Terbaru 2/3, sebaris dan sama tinggi.
    // Kursor di luar kartu: kartu yang disorot naik 2px dan akan menggeser hasil ukur.
    await page.mouse.move(0, 0);
    await page.waitForTimeout(300);
    const [d, l] = [await box(card(page, "Status Pembayaran")), await box(card(page, "Pesanan Terbaru"))];
    expect(Math.abs(d.y - l.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(d.height - l.height)).toBeLessThanOrEqual(1);
    expect(l.width / d.width).toBeGreaterThan(1.9);
    await statRowsEqualHeight(page);
    await shot(page, "dashboard-tim-desktop");

    // HTML awal (berisi payload RSC) tanpa profit, laba, data grafik, atau tautan rekap.
    const html = await (await page.request.get("/dashboard")).text();
    expect(html.toLowerCase()).not.toMatch(/profit|laba|rekap/);
    expect(html).not.toMatch(/120\.000|40\.000|"120000|"40000|80\.000/);
    expect(html).not.toContain("Omset");

    // Payload RSC saat kembali ke Dashboard lewat navigasi di dalam aplikasi.
    await page.getByRole("link", { name: "Pelanggan", exact: true }).click();
    await expect(page).toHaveURL(/\/customers$/);
    await page.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
    await page.waitForTimeout(300);
    expect(payloads.some((p) => p.includes("Status Pembayaran"))).toBe(true);
    for (const body of payloads) {
      expect(body.toLowerCase()).not.toMatch(/profit|laba|rekap/);
      expect(body).not.toMatch(/"120000|"40000|"80000/);
    }

    // URL langsung ke rekap keuangan: 403 dengan pesan Laravel.
    const rekap = await page.request.get("/export/rekap-keuangan");
    expect(rekap.status()).toBe(403);
    expect(rekap.headers()["content-type"] ?? "").not.toContain("spreadsheetml");
    await page.goto("/export/rekap-keuangan");
    await expect(page.getByText("Anda tidak memiliki akses ke halaman ini.")).toBeVisible();
  });
});

test.describe("Pesanan Terbaru dan popup Bayar (SPEC § 6.10 no. 8–9)", () => {
  test("maksimal 5 baris terbaru dengan WhatsApp dan Bayar; Bayar tetap di Dashboard, toast, baris berkedip", async ({
    page,
  }) => {
    for (let i = 0; i < 3; i++) {
      await makeOrder({ tanggal: months().date(months().now, 6) }, { nama: `Pelanggan Baru ${i + 1}`, whatsapp: `62813000000${i}` });
    }
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    const latest = card(page, "Pesanan Terbaru");
    const rows = latest.locator("tbody tr");
    await expect(rows).toHaveCount(5);
    await expect(rows.first().getByRole("link", { name: "JST-CN-0007", exact: true })).toHaveAttribute(
      "href",
      "/orders/7",
    );
    await expect(rows.last().getByRole("link", { name: "JST-CN-0003", exact: true })).toBeVisible();
    await expect(latest.getByRole("link", { name: "Lihat semua" })).toHaveAttribute("href", "/orders");

    const wa = rows.first().getByRole("link", { name: "Kirim tagihan JST-CN-0007 via WhatsApp" });
    await expect(wa).toHaveAttribute("href", /^https:\/\/wa\.me\/628130000002\?text=/);
    await expect(wa).toHaveAttribute("target", "_blank");
    await expect(wa).toHaveAttribute("rel", /noopener/);

    // Bayar dari Dashboard: popup, simpan, toast, tetap di Dashboard, baris berkedip.
    const target = latest.locator('tr[data-order-row="3"]');
    const dialog = page.getByRole("dialog", { name: "Update Pembayaran" });
    await expect(async () => {
      await target.getByRole("button", { name: "Bayar" }).click({ timeout: 2000 });
      await expect(dialog).toBeVisible({ timeout: 1000 });
    }).toPass();
    await dialog.getByLabel("Lunas", { exact: true }).check();
    await dialog.getByRole("button", { name: "Simpan" }).click();
    await expect(page.locator(".toast-masuk").getByText("Status bayar JST-CN-0003 diperbarui.")).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(target).toHaveClass(/row-flash/);
    // Data dimuat ulang di tempat: kartu ikut berubah (Pesanan Aktif 2 → 3, Lunas 1 → 2).
    await expect(page.getByText("2 lunas · 1 DP")).toBeVisible();
  });
});

test.describe("Tampilan HP (SPEC § 7.9)", () => {
  for (const role of ["admin", "tim"] as const) {
    test(`${role}: panel ringkasan 2 kolom, donut status di atas daftarnya, tanpa scroll samping, kontrol ≥ 44px`, async ({
      page,
    }) => {
      await page.setViewportSize(HP);
      await loginAs(page, `${role}@jastip.test`);
      await noSideScroll(page, `dashboard ${role} HP`);

      const boxes = await statRowsEqualHeight(page);
      const columns = new Set(
        await page
          .locator(".ringkasan [data-kolom]")
          .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left))),
      );
      expect(columns.size).toBe(2);
      expect(boxes.length).toBe(role === "admin" ? 5 : 4);
      // Uang masuk (dan Profit untuk admin) di baris paling atas.
      const tops = boxes.map((b) => b.top);
      expect(tops[0]).toBe(Math.min(...tops));
      if (role === "admin") expect(tops[1]).toBe(tops[0]);

      // Donut di tengah kartu, daftar status di bawahnya.
      const status = card(page, "Status Pembayaran");
      const [ring, list, kartu] = [
        await box(status.getByTestId("status-donat")),
        await box(status.getByRole("list")),
        await box(status),
      ];
      expect(Math.abs(ring.x + ring.width / 2 - (kartu.x + kartu.width / 2))).toBeLessThanOrEqual(2);
      expect(list.y).toBeGreaterThan(ring.y + ring.height);
      if (role === "admin") {
        // Grafik sempit: legenda kecil tetap tampil.
        const chart = card(page, "Omset vs Profit per Bulan");
        await expect(chart.locator("canvas[role=img]")).toBeVisible();
        expect((await box(chart.getByRole("list", { name: "Keterangan grafik" }))).width).toBeGreaterThan(100);
      }

      // Setiap kontrol di isi halaman minimal 44×44 px.
      const small = await page.locator("main a:visible, main button:visible").evaluateAll((els) =>
        els
          .map((el) => {
            const r = el.getBoundingClientRect();
            const after = getComputedStyle(el, "::after");
            const extended = after.content !== "none" && after.position === "absolute";
            return { text: el.textContent?.trim() || el.getAttribute("aria-label"), w: r.width, h: r.height, extended };
          })
          .filter((c) => !c.extended && (c.w < 44 || c.h < 44)),
      );
      expect(small).toEqual([]);
      await shot(page, `dashboard-${role}-hp`);
    });
  }
});

test.describe("Grafik gagal dimuat (SPEC § 6.15 no. 9, § 7.8)", () => {
  test("grafik menampilkan pesan + Muat ulang saat kode grafik gagal diunduh, lalu pulih", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");

    // Putuskan unduhan modul grafik (chart.js) saat halaman dibuka ulang.
    let block = true;
    await page.route("**/_next/static/chunks/**", async (route) => {
      if (!block) return route.continue();
      const response = await route.fetch();
      const body = await response.text();
      // "jastipGrafik" = id plugin grafik, hanya ada di modul grafik yang dimuat terpisah.
      if (body.includes("jastipGrafik")) return route.abort("internetdisconnected");
      return route.fulfill({ response, body });
    });
    await page.reload();

    const chart = card(page, "Omset vs Profit per Bulan");
    await expect(chart.getByRole("alert")).toHaveText(
      /Grafik gagal dimuat\. Periksa koneksi, lalu muat ulang halaman\.\s*Muat ulang/,
    );
    if (process.env.SHOT_DIR) await chart.screenshot({ path: path.join(process.env.SHOT_DIR, "dashboard-grafik-gagal.png") });

    block = false;
    await chart.getByRole("button", { name: "Muat ulang" }).click();
    await expect(chart.locator("canvas[role=img]")).toBeVisible();
    // Status Pembayaran tidak bergantung pada modul grafik: tetap tampil selama grafik gagal.
    await expect(card(page, "Status Pembayaran").locator(".donat-segmen")).toHaveCount(4);
  });
});
