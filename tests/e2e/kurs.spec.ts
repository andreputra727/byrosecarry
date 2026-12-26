import path from "node:path";
import { type Page, expect, test } from "@playwright/test";
import { prisma } from "../../src/lib/db";
import { loginAs, seedAccounts, seedKurs } from "./helpers";

// Isi SHOT_DIR untuk menyimpan screenshot header (bukan bagian dari pemeriksaan).
async function shot(page: Page, name: string, height = 220) {
  if (!process.env.SHOT_DIR) return;
  const width = page.viewportSize()!.width;
  await page.waitForTimeout(400); // tunggu animasi menu/popover selesai
  await page.mouse.move(0, height + 50);
  await page.screenshot({ path: path.join(process.env.SHOT_DIR, `${name}.png`), clip: { x: 0, y: 0, width, height } });
}

const DESKTOP = { width: 1440, height: 900 };
const HP = { width: 390, height: 844 };

const accountMenu = (page: Page) => page.locator(".menu-muncul").filter({ hasText: "Kurs saat ini" });
const chip = (page: Page) => page.locator(".kurs-chip");
const capsule = (page: Page) => page.locator(".kapsul[title]").filter({ hasText: /Rp|Kurs belum ada/ });

test.beforeEach(async () => {
  await seedAccounts();
});

test.describe("Widget kurs di header (SPEC § 6.11, § 7.1)", () => {
  test("11. tim melihat kurs dan sumbernya, tanpa form kurs manual", async ({ page }) => {
    await seedKurs({ rate: 2710.03 });
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");

    await expect(chip(page)).toContainText("¥1 = Rp 2.710,03");
    await expect(chip(page)).toContainText(/API, \d{2}\/\d{2} \d{2}:\d{2}/);
    await expect(page.getByRole("button", { name: "Ubah kurs manual" })).toHaveCount(0);
    expect(await page.content()).not.toContain("Simpan Kurs");
    await expect(page.locator("#kurs-rate-menu")).toHaveCount(0);
    await shot(page, "header-tim");
  });

  test("11. Mode Fallback: badge di chip, titik jasmine di kapsul, dan kartu sidebar", async ({ page }) => {
    await seedKurs({ rate: 2710.03, fetchedAt: new Date(Date.now() - 26 * 3600_000), fallback: true });
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");

    const badge = chip(page).getByText("Mode Fallback: Kurs Terakhir");
    await expect(badge).toBeVisible();
    await expect(badge).toHaveAttribute(
      "title",
      /^API kurs gagal diakses\. Sistem memakai kurs terakhir yang tersimpan \(API, \d{2}\/\d{2} \d{2}:\d{2}\)\.$/,
    );
    const sidebar = page.locator("aside");
    await expect(sidebar.getByText("Mode Fallback: Kurs Terakhir")).toBeVisible();
    await expect(
      sidebar.getByText("API kurs sedang gagal. Pesanan baru memakai kurs terakhir yang tersimpan."),
    ).toBeVisible();
    await shot(page, "header-fallback", 900);

    await page.setViewportSize(HP);
    await expect(capsule(page)).toHaveAttribute("title", "Mode Fallback: Kurs Terakhir");
    await expect(capsule(page)).toContainText("Rp 2.710,03");
    await shot(page, "header-fallback-hp", 160);
  });

  test("12. admin mengubah kurs manual lewat popover, toast tampil, chip langsung berubah", async ({ page }) => {
    await seedKurs({ rate: 2710.03, fallback: true });
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");
    await shot(page, "header-admin");

    await page.getByRole("button", { name: "Ubah kurs manual" }).click();
    await expect(page.getByText("Kurs Manual", { exact: true })).toBeVisible();
    await expect(page.getByText("Khusus admin")).toBeVisible();
    await expect(page.getByLabel("Rp per ¥1")).toBeFocused();
    await shot(page, "header-admin-popover", 520);

    await page.getByLabel("Rp per ¥1").fill("2750.5");
    await page.getByRole("button", { name: "Simpan Kurs" }).click();

    await expect(page.getByRole("status").getByText("Kurs manual disimpan: ¥1 = Rp 2.750,50.")).toBeVisible();
    await expect(chip(page)).toContainText("¥1 = Rp 2.750,50");
    await expect(chip(page)).toContainText(/Manual, \d{2}\/\d{2} \d{2}:\d{2}/);
    await expect(chip(page).getByText("Mode Fallback: Kurs Terakhir")).toHaveCount(0);

    const latest = await prisma.exchangeRate.findFirstOrThrow({ orderBy: { id: "desc" } });
    expect(latest).toMatchObject({ source: "manual" });
  });

  test("12. kurs manual tidak wajar ditolak dengan pesan dari server", async ({ page }) => {
    await seedKurs({ rate: 2710.03 });
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");

    await page.getByRole("button", { name: "Ubah kurs manual" }).click();
    // Lewati pembatas min/max browser supaya yang diuji pemeriksaan di server.
    await page.locator("#kurs-rate").evaluate((input) => input.closest("form")!.setAttribute("novalidate", ""));
    await page.getByLabel("Rp per ¥1").fill("5");
    await page.getByRole("button", { name: "Simpan Kurs" }).click();

    await expect(page.getByText("Kurs terlalu kecil (minimal Rp 500).")).toBeVisible();
    expect(await prisma.exchangeRate.count()).toBe(1);
  });

  test("§ 9.12: kurs API 4 desimal bisa langsung disimpan tanpa diubah (popover dan menu HP)", async ({ page }) => {
    await seedKurs({ rate: 2710.0271 });
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");

    await page.getByRole("button", { name: "Ubah kurs manual" }).click();
    await expect(page.getByLabel("Rp per ¥1")).toHaveValue("2710.0271");
    await page.getByRole("button", { name: "Simpan Kurs" }).click();
    await expect(page.getByRole("status").getByText("Kurs manual disimpan: ¥1 = Rp 2.710,03.")).toBeVisible();
    let latest = await prisma.exchangeRate.findFirstOrThrow({ orderBy: { id: "desc" } });
    expect(latest.source).toBe("manual");
    expect(latest.rate.toFixed(4)).toBe("2710.0271");

    await page.setViewportSize(HP);
    await page.getByRole("button", { name: "Menu akun" }).click();
    await expect(page.getByLabel("Kurs manual, Rp per ¥1")).toHaveValue("2710.0271");
    await page.getByRole("button", { name: "Ubah", exact: true }).click();
    await expect(page.getByRole("status").getByText("Kurs manual disimpan: ¥1 = Rp 2.710,03.")).toBeVisible();
    await expect.poll(() => prisma.exchangeRate.count()).toBe(3);
    latest = await prisma.exchangeRate.findFirstOrThrow({ orderBy: { id: "desc" } });
    expect(latest.rate.toFixed(4)).toBe("2710.0271");
  });

  test("HP: kapsul ringkas, detail dan kurs manual admin ada di menu akun", async ({ page }) => {
    await seedKurs({ rate: 2710.03 });
    await page.setViewportSize(HP);
    await loginAs(page, "admin@jastip.test");

    await expect(capsule(page)).toBeVisible();
    await expect(capsule(page)).toContainText("Rp 2.710,03");
    await expect(chip(page)).toBeHidden();
    const avatar = await page.getByRole("button", { name: "Menu akun" }).boundingBox();
    expect(avatar!.x + avatar!.width).toBeLessThanOrEqual(HP.width);
    await shot(page, "header-hp", 160);

    await page.getByRole("button", { name: "Menu akun" }).click();
    await expect(page.getByText("Kurs saat ini", { exact: true })).toBeVisible();
    await expect(accountMenu(page).getByText("¥1 = Rp 2.710,03")).toBeVisible();
    await shot(page, "header-hp-menu-admin", 520);

    await page.getByLabel("Kurs manual, Rp per ¥1").fill("2722");
    await page.getByRole("button", { name: "Ubah", exact: true }).click();
    await expect(page.getByRole("status").getByText("Kurs manual disimpan: ¥1 = Rp 2.722,00.")).toBeVisible();
    await expect(capsule(page)).toContainText("Rp 2.722,00");
  });

  test("HP tim: menu akun menampilkan kurs tanpa form", async ({ page }) => {
    await seedKurs({ rate: 2710.03, fallback: true });
    await page.setViewportSize(HP);
    await loginAs(page, "tim@jastip.test");

    await page.getByRole("button", { name: "Menu akun" }).click();
    await expect(accountMenu(page).getByText("¥1 = Rp 2.710,03")).toBeVisible();
    await expect(page.locator("#kurs-rate-menu")).toHaveCount(0);
    await shot(page, "header-hp-menu-tim", 520);
  });

  test("belum ada kurs sama sekali: keterangan tampil di semua ukuran", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await expect(chip(page)).toContainText("Kurs belum tersedia");

    await page.setViewportSize(HP);
    await expect(capsule(page)).toContainText("Kurs belum ada");
    const avatar = await page.getByRole("button", { name: "Menu akun" }).boundingBox();
    expect(avatar!.x + avatar!.width).toBeLessThanOrEqual(HP.width);
  });

  test("widget kurs tampil di semua halaman login", async ({ page }) => {
    await seedKurs({ rate: 2710.03 });
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "admin@jastip.test");

    for (const url of ["/dashboard", "/profile", "/users", "/users/create"]) {
      await page.goto(url);
      await expect(chip(page), url).toContainText("¥1 = Rp 2.710,03");
    }
  });
});
