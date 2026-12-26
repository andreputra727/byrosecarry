import { type Page, expect, test } from "@playwright/test";
import { makeOrder } from "../helpers/factories";
import { PASSWORD, loginAs, seedAccounts, seedKurs } from "./helpers";

// SPEC § 6.16 (loading dan gerak), § 7.8, dan prefers-reduced-motion.

const DESKTOP = { width: 1440, height: 900 };

test.beforeEach(async () => {
  await seedAccounts();
  await seedKurs({ rate: 2000 });
  await makeOrder({ tanggal: "2026-11-02", statusBayar: "LUNAS" }, { nama: "Siti Aminah", whatsapp: "6281234567890" });
  await makeOrder(
    { tanggal: "2026-11-05", statusBayar: "DP", nominalDp: 100000 },
    { nama: "Budi Santoso", whatsapp: "6289999999999" },
  );
});

/** Tunda jawaban navigasi di dalam aplikasi (payload RSC) supaya keadaan memuat bisa diamati. */
async function slowNavigation(page: Page, match: (url: URL) => boolean, ms = 900) {
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (route.request().headers()["rsc"] && match(url)) await new Promise((r) => setTimeout(r, ms));
    await route.continue();
  });
}

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
}

test.describe("Loading (SPEC § 6.16 no. 1–5)", () => {
  test("1. progress bar ada di halaman login dan halaman aplikasi, tersembunyi saat diam", async ({ page }) => {
    await page.goto("/login");
    const bar = page.locator("#progres-nav");
    await expect(bar).toHaveCount(1);
    await expect(bar).toHaveAttribute("aria-hidden", "true");
    await expect(bar).toHaveCSS("opacity", "0");
    await expect(bar).toHaveCSS("height", "3px");
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders");
    await expect(page.locator("#progres-nav")).toHaveCount(1);
  });

  test("progress bar dan skeleton tabel muncul saat filter lebih dari 150 ms, lalu selesai", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    // Dipasang sebelum halaman dibuka: prefetch Next.js untuk tautan pil juga ikut lambat.
    await slowNavigation(page, (url) => url.pathname === "/orders" && url.searchParams.get("status_bayar") === "DP", 1500);
    await page.goto("/orders");
    const card = page.locator("[data-muat-tabel]");
    const skeleton = card.locator(".tabel-skeleton");
    await expect(skeleton).toBeHidden();

    await page.getByRole("link", { name: /^DP/ }).click();
    await expect(page.locator("#progres-nav")).toHaveClass(/aktif/);
    await expect(card).toHaveAttribute("aria-busy", "true");
    await expect(skeleton).toBeVisible();
    // Kepala tabel tetap terlihat di atas skeleton.
    await expect(card.locator("thead")).toBeVisible();

    await expect(page).toHaveURL(/status_bayar=DP/);
    await expect(card).not.toHaveAttribute("aria-busy", "true");
    await expect(skeleton).toBeHidden();
    await expect(page.locator("#progres-nav")).not.toHaveClass(/aktif/, { timeout: 2000 });
  });

  test("navigasi cepat (< 150 ms) tidak memunculkan progress bar", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders");
    await page.evaluate(() => {
      const bar = document.getElementById("progres-nav")!;
      (window as unknown as { muncul: boolean }).muncul = false;
      new MutationObserver(() => {
        if (bar.classList.contains("aktif")) (window as unknown as { muncul: boolean }).muncul = true;
      }).observe(bar, { attributes: true });
    });
    // Tautan di halaman yang sama (anchor) dan klik yang langsung selesai tidak dihitung navigasi lambat.
    await page.getByRole("link", { name: "Lewati ke konten" }).focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => (window as unknown as { muncul: boolean }).muncul)).toBe(false);
  });

  test("2. splash hanya setelah login, hanya di Dashboard, sekali per sesi browser", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await login(page, "admin@jastip.test");
    // Splash tampil di atas Dashboard lalu hilang sendiri.
    await expect(page.locator("html")).toHaveClass(/splash-aktif/);
    await expect(page.locator("#splash")).toBeVisible();
    await expect(page.locator("#splash")).toContainText("BYROSECARRY");
    await expect(page.locator("html")).not.toHaveClass(/splash-aktif/, { timeout: 3000 });
    await expect(page.locator("#splash")).toBeHidden();
    // Tanda sekali pakai sudah dihapus: memuat ulang Dashboard tidak memunculkan splash lagi.
    expect((await page.context().cookies()).some((c) => c.name === "jc-splash")).toBe(false);
    await page.reload();
    await expect(page.locator("#splash")).toHaveCount(0);

    // Sesi login berakhir lalu masuk lagi di tab yang sama (sesi browser sama): splash tidak diulang.
    await page.context().clearCookies();
    await login(page, "admin@jastip.test");
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
    await page.waitForTimeout(150);
    await expect(page.locator("html")).not.toHaveClass(/splash-aktif/);
  });

  test("3. splash tidak muncul di halaman lain walau ada tanda splash", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await page.evaluate(() => sessionStorage.removeItem("jc-splash"));
    await page.context().addCookies([{ name: "jc-splash", value: "1", url: "http://127.0.0.1:3100" }]);
    await page.goto("/orders");
    await expect(page.locator("#splash")).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveClass(/splash-aktif/);
  });

  test("4. skeleton tabel dan grafik disiapkan tanpa tampil secara bawaan", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    await expect(page.locator("[data-chart-skeleton]")).toHaveCount(0); // grafik sudah siap
    for (const path of ["/orders", "/customers"]) {
      await page.goto(path);
      await expect(page.locator("[data-muat-tabel] .tabel-skeleton")).toHaveCount(1);
      await expect(page.locator("[data-muat-tabel] .tabel-skeleton")).toBeHidden();
    }
  });

  test("5. tombol simpan dan ekspor punya keadaan memuat: teks, spinner, nonaktif", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");

    // Ekspor: "Menyiapkan file…" selama file dibuat.
    await page.route("**/export/rekap-keuangan", async (route) => {
      await new Promise((r) => setTimeout(r, 800));
      await route.continue();
    });
    const exportLink = page.getByRole("link", { name: /Ekspor Rekap Keuangan/ });
    const downloading = page.waitForEvent("download");
    await exportLink.click();
    await expect(page.getByRole("link", { name: /Menyiapkan file…/ })).toHaveAttribute("aria-busy", "true");
    await downloading;
    await expect(exportLink).toBeVisible();

    // Simpan (popup Bayar): "Menyimpan…" dan nonaktif, jadi tidak bisa diklik dua kali.
    await page.route("**/dashboard", async (route) => {
      if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 800));
      await route.continue();
    });
    const dialog = page.getByRole("dialog", { name: "Update Pembayaran" });
    await expect(async () => {
      await page.locator('tr[data-order-row="1"]').getByRole("button", { name: "Bayar" }).click({ timeout: 2000 });
      await expect(dialog).toBeVisible({ timeout: 1000 });
    }).toPass();
    await dialog.getByLabel("Belum Lunas", { exact: true }).check();
    await dialog.getByRole("button", { name: "Simpan" }).click();
    const busy = dialog.getByRole("button", { name: /Menyimpan…/ });
    await expect(busy).toBeDisabled();
  });
});

test.describe("Gerak (SPEC § 6.16 no. 10, § 7.8)", () => {
  test("10. count-up angka kartu dari 0 ke nilai server; 4 blok muncul bertahap sekali per sesi", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    await page.goto("/orders");
    await page.evaluate(() => sessionStorage.removeItem("jc-dasbor-reveal"));

    // Rekam angka yang tampil di kolom Uang masuk selama halaman dimuat.
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { seen: string[] }).seen = seen;
      new MutationObserver(() => {
        const el = document.querySelector('[data-countup="idr"]');
        if (el?.textContent) seen.push(el.textContent);
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await page.goto("/dashboard");
    await expect(page.locator("html")).toHaveClass(/reveal-once/);
    await expect(page.locator("[data-reveal]")).toHaveCount(4);
    const first = page.locator("[data-reveal]").first();
    expect(await first.evaluate((el) => getComputedStyle(el).animationName)).toBe("rise");

    const value = page.locator('[data-countup="idr"]').first();
    await expect(value).toHaveText("Rp 656.000"); // nilai akhir sama persis dengan server
    const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
    expect(seen).toContain("Rp 0");
    expect(seen.length).toBeGreaterThan(3);
    // Pembaca layar selalu membaca nilai akhir.
    await expect(page.locator(".ringkasan-nilai .sr-only").first()).toHaveText("Rp 656.000");

    // Kunjungan kedua dalam sesi yang sama: tanpa kemunculan bertahap, tetapi count-up tetap jalan.
    await page.goto("/orders");
    await page.goto("/dashboard");
    await page.waitForTimeout(100);
    await expect(page.locator("html")).not.toHaveClass(/reveal-once/);
  });

  test("token gerak 150–250 ms ease-out; tombol mengecil 0,98 saat ditekan", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    const tokens = await page.evaluate(() => {
      const s = getComputedStyle(document.documentElement);
      return ["--dur-micro", "--dur-short", "--dur-long", "--ease-out"].map((t) => s.getPropertyValue(t).trim());
    });
    // CSS hasil build menulis angka dalam bentuk ringkas (.15s, .22); yang dibandingkan nilainya.
    const ms = (v: string) => (v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000);
    expect(tokens.slice(0, 3).map(ms)).toEqual([150, 200, 250]);
    expect(tokens[3].match(/[\d.]+/g)!.map(Number)).toEqual([0.22, 1, 0.36, 1]);
    const button = page.getByRole("button", { name: "Buat Pesanan" });
    const box = (await button.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect.poll(() => button.evaluate((el) => getComputedStyle(el).transform)).toContain("matrix(0.98");
    await page.mouse.up();
  });
});

test.describe("prefers-reduced-motion: semua gerak mati, nilai akhir langsung tampil", () => {
  test.use({ reducedMotion: "reduce" });

  test("count-up, kemunculan bertahap, grafik, splash, toast, progress bar", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { seen: string[] }).seen = seen;
      new MutationObserver(() => {
        const el = document.querySelector('[data-countup="idr"]');
        if (el?.textContent) seen.push(el.textContent);
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await loginAs(page, "admin@jastip.test");

    // Count-up tidak berjalan: angka selalu nilai akhir.
    await expect(page.locator('[data-countup="idr"]').first()).toHaveText("Rp 656.000");
    const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
    expect(seen.every((t) => t === "Rp 656.000" || t === "Rp 120.000")).toBe(true);

    // Animasi CSS praktis nol: kemunculan bertahap, splash, dan kedip baris tidak terlihat bergerak.
    const durations = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          "[data-reveal], .btn-primary, .sparkline-gambar, .sparkline-titik, .donat-segmen, .donat-sapu, .donat-tengah, .donat-info",
        ),
      ].map((el) => {
        const s = getComputedStyle(el);
        return Math.max(parseFloat(s.animationDuration) || 0, parseFloat(s.transitionDuration) || 0);
      }),
    );
    expect(Math.max(...durations)).toBeLessThan(0.001);

    // Grafik langsung tampil di keadaan akhir: animasi masuk Chart.js mati dan langsung ditandai siap,
    // sparkline dan segmen donut tidak beranimasi.
    await expect(page.locator("canvas[role=img]").first()).toBeVisible();
    await expect(page.locator("[data-grafik][data-siap]")).toHaveCount(1);
    await expect(page.locator(".sparkline-gambar")).toHaveCount(2);
    expect(await page.locator(".donat-segmen").evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity))).toEqual(
      Array(await page.locator(".donat-segmen").count()).fill("1"),
    );

    // Toast tetap muncul (tanpa gerak) setelah simpan.
    const dialog = page.getByRole("dialog", { name: "Update Pembayaran" });
    await expect(async () => {
      await page.locator('tr[data-order-row="2"]').getByRole("button", { name: "Bayar" }).click({ timeout: 2000 });
      await expect(dialog).toBeVisible({ timeout: 1000 });
    }).toPass();
    await dialog.getByLabel("Lunas", { exact: true }).check();
    await dialog.getByRole("button", { name: "Simpan" }).click();
    await expect(page.locator(".toast-masuk").getByText("Status bayar JST-CN-0002 diperbarui.")).toBeVisible();

    // Progress bar tidak bergerak: transisinya praktis nol.
    expect(
      await page.locator("#progres-nav").evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration)),
    ).toBeLessThan(0.001);
  });
});
