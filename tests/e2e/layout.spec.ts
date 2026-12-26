import { expect, test } from "@playwright/test";
import { loginAs, seedAccounts } from "./helpers";

test.beforeEach(async () => {
  await seedAccounts();
});

for (const width of [360, 375, 390, 768, 1024, 1440]) {
  test(`kerangka tampil tanpa scroll samping di lebar ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await loginAs(page, "admin@jastip.test");

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    // html memakai overflow-x: clip, jadi elemen yang terpotong tidak terdeteksi oleh scrollWidth.
    const accountMenu = await page.getByRole("button", { name: "Menu akun" }).boundingBox();
    expect(accountMenu!.x + accountMenu!.width).toBeLessThanOrEqual(width);
  });
}

test("judul tab, bahasa halaman, dan role di bawah judul", async ({ page }) => {
  await loginAs(page, "admin@jastip.test");

  await expect(page).toHaveTitle("Dashboard, BYROSECARRY");
  await expect(page.locator("html")).toHaveAttribute("lang", "id");
  await expect(page.getByText("Masuk sebagai Admin")).toBeAttached();
});

test("laci HP terbuka, tertutup dengan Escape, dan fokus kembali ke tombol menu", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await loginAs(page, "admin@jastip.test");

  const openButton = page.getByRole("button", { name: "Buka menu" });
  await openButton.click();
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden();
  await expect(openButton).toBeFocused();
});
