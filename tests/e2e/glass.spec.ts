import { type Locator, type Page, expect, test } from "@playwright/test";
import { prisma } from "../../src/lib/db";
import { makeOrder } from "../helpers/factories";
import { loginAs, seedAccounts, seedKurs } from "./helpers";

// Gaya glass di SEMUA halaman (SPEC § 11.14, STYLE.md § Gaya glass): latar gumpalan warna, kaca, tanpa kotak ikon
// di judul, tabel bersih dengan status titik + teks, panel ringkasan yang sama, tata letak rapi, animasi grafik.

const DESKTOP = { width: 1440, height: 900 };
const HP = { width: 390, height: 844 };
const pad = (n: number) => String(n).padStart(2, "0");

/** Tanggal di bulan berjalan WIB (YYYY-MM-DD), supaya grafik 6 bulan terisi kapan pun tes dijalankan. */
function bulanIni(hari: number) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit" })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${pad(hari)}`;
}

let detail = "";
let invoice = "";

test.beforeEach(async () => {
  const { admin } = await seedAccounts();
  await seedKurs({ rate: 2000 });
  // Pelanggan dan nomor fiktif.
  const pertama = await makeOrder(
    { tanggal: bulanIni(2), statusBayar: "LUNAS", statusKirim: "SELESAI" },
    { nama: "Siti Aminah", whatsapp: "6281234567890", alamat: "Medan" },
  );
  await makeOrder(
    { tanggal: bulanIni(3), statusBayar: "DP", nominalDp: 100000, statusKirim: "MASUK_KOPER" },
    { nama: "Budi Santoso", whatsapp: "6289999999999", alamat: "Surabaya" },
  );
  await makeOrder(
    { tanggal: bulanIni(4), statusBayar: "BELUM_LUNAS" },
    { nama: "Rina Wulandari Kusumaningtyas", whatsapp: "6285611112222", alamat: null },
  );
  await makeOrder(
    { tanggal: bulanIni(5), statusBayar: "DIBATALKAN" },
    { nama: "Dewi Lestari", whatsapp: "6287712345678", alamat: "Bandung" },
  );
  const terhapus = await makeOrder(
    { tanggal: bulanIni(6), statusBayar: "REFUNDED" },
    { nama: "Agus Pratama", whatsapp: "6281300000001", alamat: "Medan" },
  );
  await prisma.order.update({ where: { id: terhapus.id }, data: { deletedAt: new Date(), deletedBy: admin.id } });
  detail = `/orders/${pertama.id}`;
  invoice = `/invoice/${pertama.invoiceToken}`;
  await prisma.catalogItem.create({
    data: { kategori: "Tas", judul: "Tas selempang kulit sintetis", supplier: "Guangzhou Leather", hargaModalYuan: 68.5 },
  });
  await prisma.factoryVisit.create({
    data: {
      kategoriIndustri: "Tas & kulit",
      statusNegosiasi: "NEGOSIASI",
      namaPabrik: "Guangzhou Baiyun Leather",
      wechat: "gz_leather88",
      tanggalVisit: new Date("2026-10-06T00:00:00Z"),
      catatan: "Bisa custom logo mulai 100 pcs.",
      picUserId: admin.id,
    },
  });
});

const css = (locator: Locator, prop: string) =>
  locator.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
const box = async (locator: Locator) => (await locator.boundingBox())!;
/** Opasitas latar dari "rgba(255, 255, 255, 0.84)"; "rgb(...)" = 1. */
const alpha = (color: string) => {
  // "rgba(255, 255, 255, 0.84)" atau "color(srgb 1 1 1 / 0.84)"; tanpa alpha = 1.
  if (color.startsWith("rgb(")) return 1;
  const i = Math.max(color.lastIndexOf(","), color.lastIndexOf("/"));
  const n = Number(color.slice(i + 1, -1));
  return i < 0 || Number.isNaN(n) ? 1 : n;
};

/** Elemen yang keluar dari layar atau isinya tumpah dari sel/kartunya (html memakai overflow-x: clip). */
async function tumpah(page: Page) {
  return page.evaluate(() => {
    const lebar = window.innerWidth;
    const label = (el: Element) =>
      `${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 2).join(".")} "${(el.textContent ?? "").trim().slice(0, 30)}"`;
    const keluar = [...document.querySelectorAll("body *")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        if (el.closest(".latar-glass, .sr-only, .skip-link, [aria-hidden=true], .panel-bulatan, .tabel-skeleton")) return false;
        const s = getComputedStyle(el);
        if (s.visibility === "hidden" || s.position === "fixed") return false;
        return r.right > lebar + 0.5 || r.left < -0.5;
      })
      .map(label);
    const sel = [...document.querySelectorAll("main td, main th, main .ringkasan-sel, main .card")]
      // Tooltip nama panjang (ClampedName) sengaja melayang keluar sel saat disorot; itu bukan isi yang tumpah.
      .filter((el) => !el.querySelector("[data-tooltip]") && el.scrollWidth > el.clientWidth + 1)
      .map(label);
    return { keluar, sel };
  });
}

test.describe("Kaca di semua halaman", () => {
  test("latar gumpalan warna + kaca di tiap halaman, tanpa kotak ikon di judul; kartu HP tanpa blur", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    const halaman = [
      "/dashboard",
      "/orders",
      "/customers",
      "/catalog",
      "/factory-visits",
      "/users",
      "/profile",
      "/orders/terhapus",
      "/catalog/create",
      "/factory-visits/create",
      "/users/create",
      detail,
    ];
    for (const url of halaman) {
      await page.goto(url);
      await expect(page.locator(".latar-glass"), url).toHaveCount(1);
      await expect(page.locator("#gaya-glass"), url).toHaveCount(0); // penanda uji coba Dashboard sudah tidak dipakai
      expect(await css(page.locator("aside.shell-sidebar"), "backdrop-filter"), url).toContain("blur(20px)");
      expect(await css(page.locator("main .card").first(), "backdrop-filter"), url).toContain("blur(20px)");
      // Judul bagian cukup teks: tidak ada kotak ikon dekoratif di isi halaman.
      await expect(page.locator("main .icon-box"), url).toHaveCount(0);
      await expect(page.locator("main :is(h2, h3, label).card-title svg"), url).toHaveCount(0);
    }
    // Kartu pengingat di sidebar juga tanpa kotak ikon; ikon menu sidebar tetap ada.
    await expect(page.locator("aside .kartu-promo svg")).toHaveCount(0);
    expect(await page.locator("aside nav a svg").count()).toBeGreaterThan(5);

    // Invoice publik (tanpa kerangka aplikasi) memakai latar dan kaca yang sama.
    await page.goto(invoice);
    await expect(page.locator(".latar-glass")).toHaveCount(1);
    expect(await css(page.locator(".invoice-kartu"), "backdrop-filter")).toContain("blur(20px)");
    expect(alpha(await css(page.locator(".invoice-kartu"), "background-color"))).toBeCloseTo(0.7, 2);

    // HP: kartu tanpa blur (kaca pekat), kapsul topbar tetap kaca.
    await page.setViewportSize(HP);
    for (const url of ["/dashboard", "/orders", "/catalog"]) {
      await page.goto(url);
      expect(await css(page.locator("main .card").first(), "backdrop-filter"), url).toBe("none");
      expect(alpha(await css(page.locator("main .card").first(), "background-color")), url).toBeGreaterThanOrEqual(0.72);
      expect(await css(page.getByRole("button", { name: "Buka menu" }), "backdrop-filter"), url).toContain("blur(20px)");
    }
  });

  test("halaman login: form di kartu kaca di atas latar gumpalan warna", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/login");
    await expect(page.locator(".latar-glass")).toHaveCount(1);
    const kartu = page.locator(".card", { has: page.getByRole("heading", { level: 1, name: "Masuk" }) });
    expect(await css(kartu, "backdrop-filter")).toContain("blur(20px)");
    expect(alpha(await css(kartu, "background-color"))).toBeCloseTo(0.7, 2);
    await expect(kartu.getByLabel("Email")).toBeVisible();
  });

  test("token kaca: semua kartu 70 % (termasuk tabel), tepi berkilau, sidebar sticky; solid saat transparansi dikurangi", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    const panel = page.locator(".ringkasan");
    const tabel = page.locator("section.card", { has: page.getByRole("heading", { level: 2, name: "Pesanan Terbaru" }) });
    expect(alpha(await css(panel, "background-color"))).toBeCloseTo(0.7, 2);
    // Semua kartu bening sama, termasuk kartu berisi tabel (permintaan pemilik 14 November 2026).
    expect(alpha(await css(tabel, "background-color"))).toBeCloseTo(0.7, 2);
    expect(await panel.evaluate((el) => getComputedStyle(el, "::before").backgroundImage)).toContain("linear-gradient");
    expect(await css(page.locator("aside.shell-sidebar"), "position")).toBe("sticky");
    expect(await css(panel, "border-radius")).toBe("28px");

    // Pengguna meminta transparansi dikurangi: semua kaca menjadi putih solid tanpa blur.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
    });
    for (const el of [panel, tabel, page.locator("aside.shell-sidebar")]) {
      expect(await css(el, "backdrop-filter")).toBe("none");
      expect(await css(el, "background-color")).toBe("rgb(255, 255, 255)");
    }
  });

  test("melayang: overlay modal buram dan benar-benar mengenai halaman, panel modal dan menu baris tanpa blur", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    await page.goto("/orders");

    // Menu ⋯ di dalam kartu kaca: putih penuh, tanpa blur (maks. 1 lapis blur per area).
    await page.getByRole("button", { name: /^Aksi lain untuk/ }).first().click();
    const menu = page.locator(".menu-diam");
    await expect(menu).toBeVisible();
    expect(await css(menu, "backdrop-filter")).toBe("none");
    expect(await css(menu, "background-color")).toBe("rgb(255, 255, 255)");
    await page.keyboard.press("Escape");

    // Menu akun melayang di atas halaman: kaca pekat dengan blur.
    await page.getByRole("button", { name: "Menu akun" }).click();
    expect(await css(page.locator(".menu-kaca", { hasText: "Keluar" }), "backdrop-filter")).toContain("blur(20px)");
    await page.keyboard.press("Escape");

    // Popup Bayar: overlay blur 8px. Wadahnya tidak boleh beranimasi opacity, karena itu memutus blur dari halaman.
    const dialog = page.getByRole("dialog", { name: "Update Pembayaran" });
    await expect(async () => {
      await page.getByRole("button", { name: "Bayar" }).first().click({ timeout: 2000 });
      await expect(dialog).toBeVisible({ timeout: 1000 });
    }).toPass();
    const latar = dialog.locator(".modal-latar");
    expect(await css(latar, "backdrop-filter")).toContain("blur(8px)");
    expect(await css(dialog, "animation-name")).toBe("none");
    expect(await css(dialog, "opacity")).toBe("1");
    const panel = dialog.locator(".modal-kaca");
    expect(await css(panel, "backdrop-filter")).toBe("none");
    expect(alpha(await css(panel, "background-color"))).toBeGreaterThanOrEqual(0.96);
    // Judul popup cukup teks.
    await expect(dialog.locator(".icon-box")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Batal" }).click();

    // Modal Buat Pesanan: sama, dan judul bagiannya tanpa kotak ikon.
    await page.getByRole("button", { name: "Buat Pesanan" }).click();
    const modal = page.getByRole("dialog", { name: "Buat Pesanan" });
    await expect(modal).toBeVisible();
    expect(await css(modal.locator(".modal-latar"), "backdrop-filter")).toContain("blur(8px)");
    expect(await css(modal, "animation-name")).toBe("none");
    await expect(modal.locator(".icon-box")).toHaveCount(0);
    await expect(modal.getByRole("heading", { level: 3, name: "Data Pemesan" })).toBeVisible();
  });
});

test.describe("Tabel dan panel ringkasan", () => {
  test("status = titik warna + teks (DP tetap dengan nominal), kepala tabel tanpa latar, baris lega, sorotan halus", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    await page.goto("/orders?status_kirim=semua");
    const tabel = page.locator("table.tabel");
    // Kepala tanpa latar tebal: transparan, label kecil, garis tipis di bawah.
    const kepala = tabel.locator("thead th").first();
    expect(await css(kepala, "background-color")).toBe("rgba(0, 0, 0, 0)");
    expect(await css(kepala, "font-size")).toBe("12px");
    expect(parseFloat(await css(kepala, "border-bottom-width"))).toBe(1);
    // Baris lega: padding sel 16px atas-bawah.
    const sel = tabel.locator("tbody tr").first().locator("td").first();
    expect(await css(sel, "padding-top")).toBe("16px");
    expect(await css(sel, "padding-bottom")).toBe("16px");

    // Status bayar dan kirim: titik 8px + teks gelap, tanpa latar pil.
    const dp = tabel.locator(".status:visible", { hasText: "DP Rp 100.000" }).first();
    await expect(dp).toBeVisible();
    expect(await css(dp, "background-color")).toBe("rgba(0, 0, 0, 0)");
    expect(await css(dp.locator(".status-dot"), "background-color")).toBe("rgb(238, 177, 125)"); // caramel
    expect(await css(dp.locator(".status-dot"), "width")).toBe("8px");
    for (const [teks, warna] of [
      ["Lunas", "rgb(46, 158, 107)"],
      ["Belum Lunas", "rgb(239, 212, 122)"],
      ["Dibatalkan", "rgb(209, 213, 219)"],
      ["Selesai", "rgb(46, 158, 107)"],
      ["Masuk Koper", "rgb(213, 48, 109)"],
      ["Menunggu Pembelian", "rgb(209, 213, 219)"],
    ] as const) {
      const status = tabel.locator(".status:visible", { hasText: new RegExp(`^${teks}$`) }).first();
      expect(await css(status, "background-color"), teks).toBe("rgba(0, 0, 0, 0)");
      expect(await css(status.locator(".status-dot"), "background-color"), teks).toBe(warna);
    }
    // Tidak ada pil status berlatar di tabel.
    expect(await tabel.locator("tbody .rounded-full:not(.status-dot):not(a):not(button)").count()).toBe(0);

    // Sorotan baris halus (blush), bukan blok tebal.
    const baris = tabel.locator("tbody tr").first();
    expect(await css(baris.locator("td").first(), "background-color")).toBe("rgba(0, 0, 0, 0)");
    await baris.hover();
    await expect.poll(() => css(baris.locator("td").first(), "background-color")).toContain("0.45");

    // Tabel lain memakai gaya yang sama.
    for (const [url, teks] of [
      ["/dashboard", "DP Rp 100.000"],
      ["/users", "Aktif"],
      ["/orders/terhapus", "Refunded"],
    ] as const) {
      await page.goto(url);
      const t = page.locator("table.tabel");
      expect(await css(t.locator("thead th").first(), "background-color"), url).toBe("rgba(0, 0, 0, 0)");
      const status = t.locator(".status:visible", { hasText: teks }).first();
      await expect(status, url).toBeVisible();
      expect(await css(status, "background-color"), url).toBe("rgba(0, 0, 0, 0)");
      await expect(status.locator(".status-dot"), url).toHaveCount(1);
    }
    await page.goto("/customers");
    expect(await css(page.locator("table.tabel thead th").first(), "background-color")).toBe("rgba(0, 0, 0, 0)");
  });

  test("Tabel Pesanan dan Daftar Pelanggan memakai panel ringkasan yang sama dengan Dashboard", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");

    await page.goto("/orders");
    const pesanan = page.getByRole("region", { name: "Ringkasan" });
    await expect(pesanan).toHaveClass(/ringkasan card/);
    expect(alpha(await css(pesanan, "background-color"))).toBeCloseTo(0.7, 2);
    await expect(pesanan.locator("[data-kolom]")).toHaveCount(4);
    await expect(pesanan.locator(".ringkasan-label")).toHaveText([
      "Pesanan bulan ini",
      "Tagihan bulan ini",
      "DP menunggu pelunasan",
      "Belum lunas",
    ]);
    // 4 pesanan aktif contoh bulan ini kecuali Dibatalkan: 3 pesanan, tagihan 3 × 556.000.
    await expect(pesanan.locator(".ringkasan-nilai")).toHaveText(["3", "Rp 1.668.000", "1", "1"]);
    await expect(pesanan.getByText("Sisa Rp 456.000")).toBeVisible();
    await expect(pesanan.getByText("Rp 556.000", { exact: true })).toBeVisible();
    // Tanpa kotak ikon dan tanpa pil; satu baris dengan garis pemisah tipis.
    await expect(pesanan.locator(".icon-box, .status, .rounded-full")).toHaveCount(0);
    const atas = await pesanan.locator("[data-kolom]").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(new Set(atas).size).toBe(1);
    expect(await css(pesanan.locator("[data-kolom]").nth(1), "border-left-width")).toBe("1px");

    await page.goto("/customers");
    const pelanggan = page.getByRole("region", { name: "Ringkasan" });
    await expect(pelanggan.locator("[data-kolom]")).toHaveCount(3);
    await expect(pelanggan.locator(".ringkasan-label")).toHaveText([
      "Total pelanggan",
      "Pelanggan baru bulan ini",
      "Repeat order",
    ]);
    await expect(pelanggan.locator(".ringkasan-nilai")).toHaveText(["5", "5", "0"]);
    await expect(pelanggan.getByText("Otomatis masuk dari pesanan")).toBeVisible();
    await expect(pelanggan.getByText("≥ 2 pesanan")).toBeVisible();
    await expect(pelanggan.locator(".icon-box, .status, .rounded-full")).toHaveCount(0);

    // HP: grid 2 kolom dengan garis pemisah; kolom terakhir yang sendirian selebar penuh.
    await page.setViewportSize(HP);
    const kiri = await pelanggan.locator("[data-kolom]").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
    expect(new Set(kiri).size).toBe(2);
    const [a, c] = [await box(pelanggan.locator("[data-kolom]").first()), await box(pelanggan.locator("[data-kolom]").last())];
    expect(c.width).toBeGreaterThan(a.width * 1.8);
  });
});

test.describe("Tata letak rapi (1440, 1280, 1024, 768, 390)", () => {
  test("tanpa elemen keluar layar atau tumpah dari selnya; tepi panel sejajar judul; jarak antar panel seragam", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    const halaman = ["/dashboard", "/orders?status_kirim=semua", "/customers", "/catalog", "/factory-visits", "/users", "/profile", detail];
    for (const width of [1440, 1280, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const url of halaman) {
        await page.goto(url);
        await expect(page.locator("main .card").first()).toBeVisible();
        const di = `${url} @ ${width}px`;
        expect(await tumpah(page), di).toEqual({ keluar: [], sel: [] });

        const ukur = await page.evaluate(() => {
          const rect = (el: Element | null) => el?.getBoundingClientRect();
          const isi = document.querySelector("main .halaman-isi");
          const panel = isi ? [...isi.children].filter((el) => el.getBoundingClientRect().height > 0) : [];
          const jarak = panel.slice(1).map((el, i) => Math.round(el.getBoundingClientRect().top - panel[i].getBoundingClientRect().bottom));
          const judul = rect(document.querySelector("h1"));
          const kepala = rect(document.querySelector("header > div"));
          const aksi = rect(document.querySelector("header > div > div:last-child:not(:first-child)"));
          const blokJudul = rect(document.querySelector("header > div > div:first-child"));
          return {
            jarak,
            kiriJudul: judul?.left,
            kiriPanel: panel[0]?.getBoundingClientRect().left,
            kananKepala: kepala?.right,
            kananPanel: panel[0]?.getBoundingClientRect().right,
            sebaris: aksi && blokJudul ? aksi.top < blokJudul.bottom && aksi.bottom > blokJudul.top : false,
            tengahAksi: aksi ? aksi.top + aksi.height / 2 : null,
            tengahJudul: blokJudul ? blokJudul.top + blokJudul.height / 2 : null,
          };
        });
        // Jarak antar panel seragam: 24px, atau 16px di layar < 640px.
        for (const j of ukur.jarak) expect(j, `jarak panel ${di}`).toBe(width < 640 ? 16 : 24);
        // Tepi kiri dan kanan panel pertama sejajar dengan judul halaman dan kepala halaman.
        expect(Math.abs(ukur.kiriPanel! - ukur.kiriJudul!), `tepi kiri ${di}`).toBeLessThanOrEqual(1);
        expect(Math.abs(ukur.kananPanel! - ukur.kananKepala!), `tepi kanan ${di}`).toBeLessThanOrEqual(1);
        // Judul + role dan tombol aksi sejajar vertikal di tengah (bila masih sebaris).
        if (ukur.sebaris) expect(Math.abs(ukur.tengahAksi! - ukur.tengahJudul!), `kepala ${di}`).toBeLessThanOrEqual(1.5);
      }
    }
  });

  test("panel sebaris sama tinggi dan angka panel ringkasan sejajar baseline", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    // Dashboard: grafik dan status pembayaran sama tinggi.
    const tinggi = await page.locator("main .halaman-grid > .card").evaluateAll((els) =>
      els.slice(0, 2).map((el) => {
        const r = el.getBoundingClientRect();
        return [Math.round(r.top), Math.round(r.height)];
      }),
    );
    expect(Math.abs(tinggi[0][0] - tinggi[1][0])).toBeLessThanOrEqual(1);
    expect(Math.abs(tinggi[0][1] - tinggi[1][1])).toBeLessThanOrEqual(1);
    // Angka besar (Uang masuk, Profit) dan angka biasa berdiri di garis dasar yang sama.
    const dasar = await page.locator(".ringkasan-nilai").evaluateAll((els) =>
      els.map((el) => {
        // Penanda tanpa tinggi di akhir baris: posisi bawahnya = garis dasar teks.
        const tanda = document.createElement("span");
        tanda.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
        el.appendChild(tanda);
        const y = tanda.getBoundingClientRect().bottom;
        tanda.remove();
        return Math.round(y);
      }),
    );
    expect(dasar).toHaveLength(5);
    expect(Math.max(...dasar) - Math.min(...dasar)).toBeLessThanOrEqual(1);
    // Label kecil ink-muted, angka ink, teks pendukung kecil ink-muted; tanpa huruf kapital semua.
    const gaya = await page.evaluate(() => {
      const s = (sel: string) => getComputedStyle(document.querySelector(sel)!);
      return {
        label: [s(".ringkasan-label").fontSize, s(".ringkasan-label").color],
        nilai: s(".ringkasan-nilai").color,
        catatan: [s(".ringkasan-catatan").fontSize, s(".ringkasan-catatan").color],
        kapital: [...document.querySelectorAll("main *")].filter((el) => getComputedStyle(el).textTransform === "uppercase").length,
      };
    });
    expect(gaya.label).toEqual(["14px", "rgb(122, 90, 104)"]);
    expect(gaya.nilai).toBe("rgb(74, 21, 48)");
    expect(gaya.catatan).toEqual(["12px", "rgb(122, 90, 104)"]);
    expect(gaya.kapital).toBe(0);
  });
});

test.describe("Animasi grafik: sekali saat halaman dibuka", () => {
  /** Animasi CSS grafik yang sedang berjalan (sparkline, titik, segmen bar bertumpuk). */
  const berjalan = (page: Page) =>
    page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === "running" && a instanceof CSSAnimation)
        .map((a) => (a as CSSAnimation).animationName)
        .filter((n) => ["gambar-kanan", "titik-muncul", "donat-sapu", "donat-tengah"].includes(n)),
    );

  test("sparkline tergambar kiri → kanan, cincin donut tersapu searah jarum jam, garis grafik tergambar sekali; tidak diulang saat hover/resize", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    await page.goto("/orders");
    await page.goto("/dashboard", { waitUntil: "commit" });
    await page.locator(".donat-segmen").first().waitFor();

    // Aturan animasinya terpasang: sparkline (clip melebar), segmen (skala dari kiri) dengan jeda 90 ms per segmen.
    expect(await css(page.locator(".sparkline-gambar").first(), "animation-name")).toBe("gambar-kanan");
    expect(parseFloat(await css(page.locator(".sparkline-gambar").first(), "animation-duration"))).toBeCloseTo(0.7, 2);
    // Donut: cincin tersapu searah jarum jam sekali (mask), segmen sendiri tidak beranimasi masuk.
    expect(await css(page.locator(".donat-sapu"), "animation-name")).toBe("donat-sapu");
    expect(parseFloat(await css(page.locator(".donat-sapu"), "animation-duration"))).toBeCloseTo(0.82, 2);
    expect(await css(page.locator(".donat-segmen").first(), "animation-name")).toBe("none");
    // Total dalam 600–900 ms: penyapu selesai di 80 + 820 = 900 ms.

    // Grafik: animasi masuk garis selesai (data-siap); sesudah itu semua animasi selesai.
    await expect(page.locator("[data-grafik][data-siap]")).toHaveCount(1, { timeout: 5000 });
    await page.waitForTimeout(1200);
    expect(await berjalan(page)).toEqual([]);
    const matriks = () => page.locator(".donat-segmen").evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity));
    expect(await matriks()).toEqual(["1", "1", "1", "1"]);

    // Hover di grafik dan di bar, lalu ubah ukuran jendela: tidak ada animasi masuk yang terulang.
    const kanvas = await box(page.locator("canvas[role=img]"));
    await page.mouse.move(kanvas.x + kanvas.width * 0.3, kanvas.y + kanvas.height * 0.5);
    await page.locator('.status-baris[data-kode="DP"]').hover();
    expect(await berjalan(page)).toEqual([]);
    await page.mouse.move(0, 0);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(250);
    expect(await berjalan(page)).toEqual([]);
    await expect.poll(matriks).toEqual(["1", "1", "1", "1"]);
    await expect(page.locator("[data-grafik][data-siap]")).toHaveCount(1);
  });

  test("data berubah (setelah simpan): transisi halus dari nilai lama, bukan animasi ulang dari nol", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    await expect(page.locator("[data-grafik][data-siap]")).toHaveCount(1, { timeout: 5000 });
    await page.waitForTimeout(1200);
    // Tandai elemen yang ada sekarang; elemen yang sama harus tetap dipakai setelah data berubah.
    await page.evaluate(() => {
      for (const el of document.querySelectorAll(".donat-segmen, .sparkline-gambar, canvas[role=img]")) {
        (el as HTMLElement).dataset.lama = "ya";
      }
    });
    const lunas = page.locator('.donat-segmen[data-kode="LUNAS"]');
    const panjang = () => lunas.evaluate((el) => Number(el.getAttribute("data-derajat")));
    const awal = await panjang();
    // Bentuk segmen (CSS d) bergeser halus saat data berubah.
    expect((await css(lunas, "transition-property")).split(", ")).toContain("d");

    // DP → Lunas lewat popup Bayar di Pesanan Terbaru.
    const dialog = page.getByRole("dialog", { name: "Update Pembayaran" });
    await expect(async () => {
      await page.locator('tr[data-order-row="2"]').getByRole("button", { name: "Bayar" }).click({ timeout: 2000 });
      await expect(dialog).toBeVisible({ timeout: 1000 });
    }).toPass();
    await dialog.getByLabel("Lunas", { exact: true }).check();
    await dialog.getByRole("button", { name: "Simpan" }).click();
    await expect(page.locator(".toast-masuk")).toBeVisible();
    await expect(page.locator(".donat-segmen")).toHaveCount(3); // DP habis: segmennya hilang

    // Segmen Lunas adalah elemen yang sama; sudutnya melebar (1 dari 4 → 2 dari 4 pesanan) tanpa animasi masuk.
    await expect(lunas).toHaveAttribute("data-lama", "ya");
    await expect.poll(panjang).toBeGreaterThan(awal * 1.8);
    expect(await berjalan(page)).toEqual([]);
    // Sparkline dan kanvas grafik juga tidak dibuat ulang (tanpa animasi masuk ulang).
    await expect(page.locator(".sparkline-gambar[data-lama]")).toHaveCount(2);
    await expect(page.locator("canvas[role=img][data-lama]")).toHaveCount(1);
    await expect(page.locator("[data-grafik][data-siap]")).toHaveCount(1);
  });
});

test("semua kartu naik 2px dengan bayangan lebih dalam saat disorot", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await loginAs(page, "admin@jastip.test");
  for (const url of ["/dashboard", "/orders", "/customers", "/profile"]) {
    await page.goto(url);
    const kartu = page.locator("main .card");
    const n = await kartu.count();
    for (let i = 0; i < n; i++) {
      const k = kartu.nth(i);
      await k.scrollIntoViewIfNeeded();
      await page.mouse.move(0, 0);
      await expect.poll(() => css(k, "transform"), `${url} kartu ${i}`).toBe("none");
      const b = await box(k);
      await page.mouse.move(b.x + b.width - 8, b.y + 8);
      await expect.poll(() => css(k, "transform"), `${url} kartu ${i}`).toBe("matrix(1, 0, 0, 1, 0, -2)");
    }
  }
});
