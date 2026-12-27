import path from "node:path";
import { type Page, type Route, expect, test } from "@playwright/test";
import { prisma } from "../../src/lib/db";
import { loginAs, seedAccounts, seedKurs } from "./helpers";

// Isi SHOT_DIR untuk menyimpan screenshot modal (bukan bagian dari pemeriksaan).
async function shot(page: Page, name: string) {
  if (!process.env.SHOT_DIR) return;
  const viewport = page.viewportSize()!;
  // Viewport dibuat setinggi isi modal supaya seluruh modal masuk satu gambar.
  const height = await page.locator(".modal-panel").evaluate((el) => el.getBoundingClientRect().height + 48);
  await page.setViewportSize({ width: viewport.width, height: Math.max(viewport.height, Math.ceil(height)) });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(process.env.SHOT_DIR, `${name}.png`) });
  await page.setViewportSize(viewport);
}

const DESKTOP = { width: 1440, height: 900 };
const HP = { width: 390, height: 844 };

const crmSearch = (url: URL) => url.pathname === "/customers/search";
const dialog = (page: Page) => page.getByRole("dialog", { name: "Buat Pesanan" });
const draftTab = (page: Page) => page.getByRole("region", { name: "Draf pesanan yang belum disimpan" });
const saveButton = (page: Page) => dialog(page).getByRole("button", { name: /Simpan Pesanan|Menyimpan…/ });

async function openModal(page: Page) {
  // Tombol baru berfungsi setelah React aktif; ulangi klik sampai modal terbuka.
  await expect(async () => {
    await page.getByRole("button", { name: "Buat Pesanan", exact: true }).click({ timeout: 2000 });
    await expect(dialog(page)).toBeVisible({ timeout: 1000 });
  }).toPass();
}

async function fillValid(page: Page, { nama = "Siti", wa = "081234567890" } = {}) {
  await page.locator("#om-nama").fill(nama);
  await page.locator("#om-wa").fill(wa);
  await page.locator("#om-nama-0").fill("Tas");
  await page.locator("#om-yuan-0").fill("100");
  await page.locator("#om-qty-0").fill("1");
  await page.locator("#om-fee-0").fill("10");
  await page.locator("#om-ongkir-0").fill("10.000");
}

/** Permintaan server action (POST dengan header next-action). */
const isAction = (route: Route) => route.request().method() === "POST" && !!route.request().headers()["next-action"];

let timId: number;

test.beforeEach(async () => {
  const { tim } = await seedAccounts();
  timId = tim.id;
  await seedKurs({ rate: 2710.03 });
});

test.describe("Modal Buat Pesanan (SPEC § 6.4, § 6.5, § 3.3–3.5)", () => {
  test("12. tombol Buat Pesanan membuka modal; fokus di kolom pertama dan terkunci di modal", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);

    await expect(dialog(page).getByRole("heading", { name: "Rincian Barang" })).toBeVisible();
    await expect(dialog(page).getByText("Kurs dipakai: ¥1 = Rp 2.710,03")).toBeVisible();
    await expect(page.locator("#om-nama")).toBeFocused();
    await expect(page.locator("[data-app-root]")).toHaveAttribute("inert", "");

    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), `Tab ke-${i + 1}`).toBe(
        true,
      );
    }
  });

  test("kasus ¥100, qty 1, fee 10%, ongkir 10.000, kurs 2.710,03 → Rp 308.103 tersimpan dengan kurs_snapshot", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);
    await fillValid(page);

    await expect(dialog(page).getByText("= Rp 10.000")).toBeVisible();
    await expect(page.getByTestId("om-satuan-0")).toHaveText("Rp 298.103 /pcs");
    await expect(page.getByTestId("om-subtotal-0")).toHaveText("Rp 308.103");
    await expect(page.getByTestId("om-total-tagihan")).toHaveText("Rp 308.103");
    await expect(page.getByTestId("om-total-yuan")).toHaveText("¥ 100,00");
    await expect(saveButton(page)).toBeEnabled();
    await shot(page, "modal-desktop-valid");

    await saveButton(page).click();
    await expect(dialog(page).getByRole("status").getByText("Pesanan JST-CN-0001 tersimpan.")).toBeVisible();
    await expect(dialog(page).getByText("Pelanggan baru tersimpan di Daftar Pelanggan")).toBeVisible();
    await expect(dialog(page).getByText("Rp 308.103")).toBeVisible();
    await expect(dialog(page).getByRole("button", { name: "Buat Pesanan Lain" })).toBeFocused();

    const order = await prisma.order.findFirstOrThrow({ include: { customer: true } });
    expect(order.totalTagihan.toNumber()).toBe(308103);
    expect(order.kursSnapshot.toFixed(4)).toBe("2710.0300");
    expect(order.customer.whatsapp).toBe("6281234567890");

    // Toast baru muncul saat modal ditutup; isian kosong dan tidak ada draf.
    // Tombol Tutup di panel sukses (tombol ✕ di kepala modal juga bernama Tutup).
    await dialog(page).getByRole("button", { name: "Tutup", exact: true }).last().click();
    await expect(page.locator(".toast-masuk").getByText("Pesanan JST-CN-0001 tersimpan.")).toBeVisible();
    await expect(draftTab(page)).toHaveCount(0);
    await openModal(page);
    await expect(page.locator("#om-nama")).toHaveValue("");
  });

  test("Rincian Jastip: ¥1.250, 8,5 kg × Rp 35.000 tersimpan, dan invoice menampilkan ringkasannya", async ({ page }) => {
    await page.setViewportSize(HP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);
    await page.locator("#om-nama").fill("Siti");
    await page.locator("#om-wa").fill("081234567890");
    await page.getByLabel("Jenis rincian").selectOption("JASTIP");
    await page.locator("#om-jastip-qty").fill("25");
    await page.locator("#om-jastip-yuan").fill("1.250");
    await page.locator("#om-jastip-berat").fill("8,5");
    await page.locator("#om-jastip-rate").fill("35.000");
    await expect(page.getByTestId("om-biaya-hc")).toHaveText("Rp 297.500");
    // 1.250 × 2.710,03 = 3.387.537,5 → 3.387.538
    await expect(page.getByTestId("om-total-tagihan")).toHaveText("Rp 3.685.038");
    await shot(page, "modal-hp-jastip");
    await saveButton(page).click();
    await expect(dialog(page).getByRole("status").getByText("Pesanan JST-CN-0001 tersimpan.")).toBeVisible();

    const order = await prisma.order.findFirstOrThrow();
    expect(order.totalTagihan.toNumber()).toBe(3685038);
    await page.goto(`/invoice/${order.invoiceToken}`);
    await expect(page.getByText("Biaya Hand Carry (Fee HC)")).toBeVisible();
    await expect(page.getByText("Rp 3.685.038").first()).toBeVisible();
    expect((await page.content()).toLowerCase()).not.toMatch(/profit|laba/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("belum lengkap: Simpan terkunci, pesan tampil setelah Lihat yang belum lengkap", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);

    await page.locator("#om-nama").fill("Siti");
    await page.locator("#om-wa").fill("0812");
    await page.locator("#om-yuan-0").fill("1.2345");
    await expect(saveButton(page)).toBeDisabled();
    await expect(dialog(page).getByText("Lengkapi data dengan benar untuk menyimpan.")).toBeVisible();
    await expect(dialog(page).getByText("Wajib diisi", { exact: true })).toHaveCount(0);

    await dialog(page).getByRole("button", { name: "Lihat yang belum lengkap" }).click();
    await expect(dialog(page).getByText("Format nomor WhatsApp salah. Contoh: 081234567890")).toBeVisible();
    await expect(dialog(page).getByText("Wajib diisi", { exact: true })).toBeVisible();
    await expect(dialog(page).getByText("Format harga salah, mis. 1.234 atau 12,5")).toBeVisible();
    await expect(dialog(page).getByText("Wajib (0 bila tanpa fee)")).toBeVisible();
    await expect(page.locator("#om-yuan-0")).toHaveAttribute("aria-invalid", "true");
    await shot(page, "modal-desktop-belum-lengkap");
    expect(await prisma.order.count()).toBe(0);
  });

  test("HP: modal valid dan belum lengkap muat tanpa scroll samping", async ({ page }) => {
    await page.setViewportSize(HP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);

    await page.locator("#om-nama").fill("Siti");
    await dialog(page).getByRole("button", { name: "Lihat yang belum lengkap" }).click();
    await expect(dialog(page).getByText("Nomor WhatsApp wajib diisi")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(HP.width);
    await shot(page, "modal-hp-belum-lengkap");

    await fillValid(page);
    await expect(page.getByTestId("om-total-tagihan")).toHaveText("Rp 308.103");
    await expect(saveButton(page)).toBeEnabled();
    const box = await saveButton(page).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await shot(page, "modal-hp-valid");
  });

  test("format angka Indonesia dan harga tempelan Taobao terbaca benar; huruf ditolak saat diketik", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);
    const yuan = page.locator("#om-yuan-0");

    for (const [input, bacaan] of [
      ["1.234", "= ¥ 1.234,00"],
      ["12.5", "= ¥ 12,50"],
      ["12.50", "= ¥ 12,50"],
      ["12,5", "= ¥ 12,50"],
    ]) {
      await yuan.fill(input);
      await expect(dialog(page).getByText(bacaan, { exact: true })).toBeVisible();
    }

    await yuan.fill("");
    await yuan.pressSequentially("12a");
    await expect(yuan).toHaveValue("12");
    await expect(dialog(page).getByText("Hanya angka, titik, dan koma.")).toBeVisible();

    await page.locator("#om-ongkir-0").fill("Rp 25.000");
    await expect(page.locator("#om-ongkir-0")).toHaveValue("25.000");
    await expect(dialog(page).getByText("= Rp 25.000", { exact: true })).toBeVisible();

    await page.locator("#om-wa").pressSequentially("0812x");
    await expect(page.locator("#om-wa")).toHaveValue("0812");
    await expect(dialog(page).getByText("Hanya angka, +, -, spasi, dan kurung.")).toBeVisible();

    await page.locator("#om-qty-0").fill("");
    await page.locator("#om-qty-0").pressSequentially("2e");
    await expect(page.locator("#om-qty-0")).toHaveValue("2");

    // Batas panjang sama dengan server.
    await expect(yuan).toHaveAttribute("maxlength", "15");
    await expect(page.locator("#om-ongkir-0")).toHaveAttribute("maxlength", "20");
    await expect(page.locator("#om-nama")).toHaveAttribute("maxlength", "255");
    await expect(yuan).toHaveAttribute("type", "text");
    await expect(page.locator("#om-ongkir-0")).toHaveAttribute("type", "text");
  });

  test("barang dinamis: Tambah Barang sampai 50 lalu nonaktif, barang terakhir tidak bisa dihapus", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);

    await expect(dialog(page).getByRole("button", { name: "Hapus barang 1" })).toHaveCount(0);
    const tambah = dialog(page).getByRole("button", { name: "Tambah Barang" });
    await tambah.click();
    await expect(page.locator("#om-nama-1")).toBeFocused();
    await dialog(page).getByRole("button", { name: "Hapus barang 2" }).click();
    await expect(page.locator("#om-nama-1")).toHaveCount(0);

    for (let i = 1; i < 50; i++) await tambah.click();
    await expect(page.locator('input[id^="om-nama-"]')).toHaveCount(50);
    await expect(tambah).toBeDisabled();
    await expect(
      dialog(page).getByText("Maksimal 50 barang per pesanan. Buat pesanan baru untuk barang berikutnya."),
    ).toBeVisible();
  });

  test("cegah klik ganda: hanya 1 pesanan tersimpan", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);
    await fillValid(page);

    // Server dibuat lambat supaya klik kedua terjadi saat simpan pertama masih berjalan.
    await page.route("**/*", async (route) => {
      if (isAction(route)) await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.fallback();
    });
    await saveButton(page).dblclick();
    await page.locator("#om-catatan").evaluate((el) => {
      const form = el.closest("form")!;
      form.requestSubmit();
      form.requestSubmit();
    });
    await expect(saveButton(page)).toHaveText("Menyimpan…");
    await expect(dialog(page).getByText("Pesanan JST-CN-0001 tersimpan.")).toBeVisible();
    await page.waitForTimeout(2000);
    expect(await prisma.order.count()).toBe(1);
  });

  test("tidak ada jawaban 20 detik: pesan timeout, isian tetap ada", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);
    await fillValid(page);

    const hung: Route[] = [];
    await page.route("**/*", async (route) => {
      if (isAction(route)) hung.push(route);
      else await route.fallback();
    });
    await saveButton(page).click();
    await expect(saveButton(page)).toHaveText("Menyimpan…");
    await expect(dialog(page).getByRole("alert")).toHaveText(
      "Server tidak menjawab dalam 20 detik. Pesanan mungkin sudah atau belum tersimpan: cek tabel Pesanan dulu sebelum menyimpan ulang agar tidak dobel.",
      { timeout: 25_000 },
    );
    await expect(dialog(page).getByRole("alert")).toBeFocused();
    await expect(saveButton(page)).toHaveText("Simpan Pesanan");
    await expect(page.locator("#om-nama")).toHaveValue("Siti");
    await expect(page.locator("#om-ongkir-0")).toHaveValue("10.000");
    await Promise.all(hung.map((route) => route.abort()));
  });

  test("offline: pesan tidak ada koneksi, isian tidak hilang", async ({ page, context }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);
    await fillValid(page);

    await context.setOffline(true);
    await saveButton(page).click();
    await expect(dialog(page).getByRole("alert")).toHaveText(
      "Tidak ada koneksi. Isian tetap di sini; sambungkan internet lalu tekan Simpan lagi.",
    );
    await expect(page.locator("#om-nama-0")).toHaveValue("Tas");
    await context.setOffline(false);
    expect(await prisma.order.count()).toBe(0);
  });

  test("9. kurs berubah sejak modal dibuka: kurs terbaru dipakai, total dihitung ulang, simpan lagi berhasil", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);
    await fillValid(page);
    await expect(page.getByTestId("om-total-tagihan")).toHaveText("Rp 308.103");

    await seedKurs({ rate: 2750 });
    await saveButton(page).click();
    await expect(dialog(page).getByRole("alert")).toHaveText(
      "Kurs baru saja diperbarui. Periksa ulang total, lalu simpan lagi.",
    );
    await expect(dialog(page).getByText("Kurs dipakai: ¥1 = Rp 2.750,00")).toBeVisible();
    // 100 × 2.750 × 1,1 = 302.500 + 10.000
    await expect(page.getByTestId("om-total-tagihan")).toHaveText("Rp 312.500");
    expect(await prisma.order.count()).toBe(0);

    await saveButton(page).click();
    await expect(dialog(page).getByText("Pesanan JST-CN-0001 tersimpan.")).toBeVisible();
    const order = await prisma.order.findFirstOrThrow();
    expect(order.kursSnapshot.toFixed(4)).toBe("2750.0000");
  });

  test("4 & 11. pilih pelanggan dari CRM; jawaban pencarian lama tidak menimpa yang baru", async ({ page }) => {
    const budi = await prisma.customer.create({ data: { nama: "Budi Santoso", whatsapp: "6281111111111" } });
    await prisma.customer.create({ data: { nama: "Bunga", whatsapp: "6282222222222" } });
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");

    // "bu" dijawab lambat (Bunga dan Budi), "budi" dijawab cepat (Budi saja).
    await page.route(
      (url) => url.pathname === "/customers/search" && url.search === "?q=bu",
      async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.fallback();
      },
    );

    await openModal(page);
    await dialog(page).getByRole("button", { name: "Pelanggan Lama" }).click();
    const cari = page.locator("#om-crm-cari");
    await expect(cari).toBeFocused();
    await expect(dialog(page).getByRole("button", { name: /Bunga/ })).toBeVisible();

    await cari.fill("bu");
    await page.waitForTimeout(400); // jeda 300 ms lewat, permintaan "bu" berjalan
    await cari.fill("budi");
    await expect(dialog(page).getByRole("button", { name: /Budi Santoso/ })).toBeVisible();
    await page.waitForTimeout(1800); // jawaban "bu" datang belakangan
    await expect(dialog(page).getByRole("button", { name: /Bunga/ })).toHaveCount(0);

    await dialog(page)
      .getByRole("button", { name: /Budi Santoso/ })
      .click();
    await expect(dialog(page).getByText("6281111111111")).toBeVisible();
    await page.locator("#om-nama-0").fill("Tas");
    await page.locator("#om-yuan-0").fill("100");
    await page.locator("#om-fee-0").fill("0");
    await saveButton(page).click();
    await expect(dialog(page).getByText("Pesanan JST-CN-0001 tersimpan.")).toBeVisible();
    await expect(dialog(page).getByText("Pelanggan baru tersimpan di Daftar Pelanggan")).toHaveCount(0);
    const order = await prisma.order.findFirstOrThrow();
    expect(order.customerId).toBe(budi.id);
  });

  test("CRM gagal dimuat: pesan dan Coba lagi", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await page.route(crmSearch, (route) => route.abort());
    await openModal(page);
    await dialog(page).getByRole("button", { name: "Pelanggan Lama" }).click();
    await expect(dialog(page).getByText("Gagal memuat daftar pelanggan. Periksa koneksi.")).toBeVisible();
    await page.unroute(crmSearch);
    await dialog(page).getByRole("button", { name: "Coba lagi" }).click();
    await expect(
      dialog(page).getByText("Tidak ada pelanggan yang cocok. Pilih “Pelanggan Baru” untuk mengisi data pelanggan baru."),
    ).toBeVisible();
  });
});

test.describe("Draf pesanan (SPEC § 3.4, § 6.5 no. 7, § 9.8)", () => {
  test("7. klik di luar, Esc, dan minimize tidak menghapus isian; draf per akun dan bertahan setelah refresh", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);
    await fillValid(page);

    // Klik di luar modal
    await page.mouse.click(8, 450);
    await expect(dialog(page)).toBeHidden();
    await expect(draftTab(page)).toContainText("Siti, 1 barang, Rp 308.103");
    await expect(page.locator("[data-app-root]")).not.toHaveAttribute("inert", "");
    await expect(page.getByRole("button", { name: "Buat Pesanan", exact: true })).toBeFocused();

    // Esc
    await draftTab(page).getByRole("button", { name: /^Lanjutkan draf pesanan/ }).click();
    await expect(page.locator("#om-nama")).toHaveValue("Siti");
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();

    // Minimize, lalu refresh
    await openModal(page);
    await dialog(page).getByRole("button", { name: "Minimalkan (draf disimpan)" }).click();
    await page.reload();
    await expect(draftTab(page)).toContainText("Siti, 1 barang");
    await draftTab(page)
      .getByRole("button", { name: /^Lanjutkan draf pesanan/ })
      .click();
    await expect(page.locator("#om-ongkir-0")).toHaveValue("10.000");
    await page.keyboard.press("Escape");

    // Akun lain di browser yang sama tidak melihat draf ini.
    await page.context().clearCookies();
    await loginAs(page, "admin@jastip.test");
    await expect(draftTab(page)).toHaveCount(0);
    expect(await page.evaluate((id) => localStorage.getItem(`jc-draf-pesanan:${id}`), timId)).toContain('"v":2');
  });

  test("§ 11.11: minimalkan menampilkan tombol melayang 'Lanjutkan draf pesanan' di kanan bawah", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);
    await expect(dialog(page).getByRole("button", { name: "Minimalkan (draf disimpan)" })).toBeVisible();
    await expect(dialog(page).getByRole("button", { name: "Tutup dan buang" })).toBeVisible();
    await fillValid(page);
    await dialog(page).getByRole("button", { name: "Minimalkan (draf disimpan)" }).click();
    await expect(dialog(page)).toBeHidden();
    const lanjutkan = draftTab(page).getByRole("button", { name: /^Lanjutkan draf pesanan/ });
    await expect(lanjutkan).toContainText("Siti, 1 barang, Rp 308.103");
    const box = (await lanjutkan.boundingBox())!;
    expect(DESKTOP.width - (box.x + box.width)).toBeLessThan(40);
    expect(DESKTOP.height - (box.y + box.height)).toBeLessThan(40);
    if (process.env.SHOT_DIR) {
      await page.waitForTimeout(500); // tunggu animasi masuk tombol melayang selesai
      await page.screenshot({ path: path.join(process.env.SHOT_DIR, "12-lanjutkan-draf.png") });
    }
    await lanjutkan.click();
    await expect(page.locator("#om-ongkir-0")).toHaveValue("10.000");
  });

  test("§ 11.11: X pada modal kosong langsung menutup tanpa konfirmasi", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);
    await dialog(page).getByRole("button", { name: "Tutup dan buang" }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(draftTab(page)).toHaveCount(0);
  });

  test("§ 11.11: X pada modal berisi minta konfirmasi; Batal dan Esc tidak membuang; Buang menghapus draf tersimpan", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);
    await fillValid(page);
    const tutup = dialog(page).getByRole("button", { name: "Tutup dan buang" });
    await tutup.click();
    const konfirmasi = page.getByRole("alertdialog", { name: "Buang pesanan ini?" });
    await expect(konfirmasi).toBeVisible();
    await expect(konfirmasi).toContainText("Data yang sudah diisi akan hilang.");
    await expect(konfirmasi.getByRole("button", { name: "Batal" })).toBeFocused();
    await shot(page, "11-konfirmasi-tutup");

    // Fokus terkunci di kotak konfirmasi.
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab");
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="alertdialog"]'))).toBe(true);
    }

    await konfirmasi.getByRole("button", { name: "Batal" }).click();
    await expect(konfirmasi).toBeHidden();
    await expect(tutup).toBeFocused();
    await expect(page.locator("#om-nama")).toHaveValue("Siti");

    // Esc saat konfirmasi terbuka = Batal; modal tetap terbuka.
    await tutup.click();
    await page.keyboard.press("Escape");
    await expect(konfirmasi).toBeHidden();
    await expect(dialog(page)).toBeVisible();
    // Klik di luar saat konfirmasi terbuka juga hanya membatalkan konfirmasi.
    await tutup.click();
    await page.mouse.click(8, 450);
    await expect(konfirmasi).toBeHidden();
    await expect(dialog(page)).toBeVisible();

    await tutup.click();
    await konfirmasi.getByRole("button", { name: "Buang", exact: true }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(page.locator(".toast-masuk").getByText("Pesanan dibuang.")).toBeVisible();
    await expect(draftTab(page)).toHaveCount(0);
    expect(await page.evaluate((id) => localStorage.getItem(`jc-draf-pesanan:${id}`), timId)).toBeNull();
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
    await expect(draftTab(page)).toHaveCount(0);
    await openModal(page);
    await expect(page.locator("#om-nama")).toHaveValue("");
  });

  test("§ 11.11: teks modal memakai bahasa sehari-hari (tanpa 'baris', 'timpa', 'item', 'CRM')", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await openModal(page);
    await expect(dialog(page).getByRole("button", { name: "Pelanggan Baru" })).toHaveAttribute("aria-pressed", "true");
    await expect(dialog(page).getByText("Pelanggan baru otomatis tersimpan di Daftar Pelanggan.")).toBeVisible();
    await shot(page, "16-modal-buat-pesanan");
    await dialog(page).getByRole("button", { name: "Pelanggan Lama" }).click();
    await expect(dialog(page).getByLabel("Cari pelanggan lama")).toBeVisible();
    expect(await dialog(page).evaluate((el) => (el as HTMLElement).innerText)).not.toMatch(/CRM|Isi Manual/);
    await dialog(page).getByRole("button", { name: "Pelanggan Baru" }).click();
    await dialog(page).getByRole("button", { name: "Katalog untuk barang 1" }).click();
    const text = await dialog(page).evaluate((el) => (el as HTMLElement).innerText);
    expect(text).toContain("Tambah Barang");
    expect(text).not.toMatch(/\b(baris|timpa|item|CRM)\b/i);
  });

  test("§ 9.8 no. 4: draf v1 dari Laravel tidak dipulihkan", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await page.evaluate((id) => {
      const draf = {
        v: 1,
        mode: "manual",
        customer: { id: null, nama: "Lama", whatsapp: "", alamat: "" },
        tanggal: "2026-11-01",
        catatan: "",
        items: [{ nama_barang: "X", harga_yuan: "1.234", qty: "1", fee_persen: "", ongkir_idr: "" }],
      };
      localStorage.setItem(`jc-draf-pesanan:${id}`, JSON.stringify(draf));
    }, timId);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
    await openModal(page); // React sudah aktif, jadi draf sudah sempat dipulihkan bila ada
    await expect(page.locator("#om-nama")).toHaveValue("");
    await page.keyboard.press("Escape");
    await expect(draftTab(page)).toHaveCount(0);
  });

  test("modal dibuka dengan nama barang dan harga Yuan terisi (untuk Hitung / Pesan di Katalog)", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await expect(page.getByRole("button", { name: "Buat Pesanan", exact: true })).toBeVisible();
    await expect(async () => {
      await page.evaluate(() =>
        window.dispatchEvent(
          new CustomEvent("open-order-modal", { detail: { nama_barang: "Tas Katalog", harga_yuan: 12.5 } }),
        ),
      );
      await expect(dialog(page)).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(page.locator("#om-nama-0")).toHaveValue("Tas Katalog");
    await expect(page.locator("#om-yuan-0")).toHaveValue("12.5");
    await expect(dialog(page).getByText("= ¥ 12,50", { exact: true })).toBeVisible();

    // § 9.8 no. 2: harga berdesimal lolos validasi dan tersimpan apa adanya.
    await page.locator("#om-nama").fill("Siti");
    await page.locator("#om-wa").fill("081234567890");
    await page.locator("#om-fee-0").fill("0");
    await saveButton(page).click();
    await expect(dialog(page).getByText("Pesanan JST-CN-0001 tersimpan.")).toBeVisible();
    const saved = await prisma.orderItem.findFirstOrThrow();
    expect(saved.hargaYuan.toFixed(2)).toBe("12.50");
    expect(saved.namaBarang).toBe("Tas Katalog");
  });

  test("§ 9.6: barang dari katalog ditambahkan ke draf; draf penuh tidak bertambah dan memberi keterangan", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await loginAs(page, "tim@jastip.test");
    await page.evaluate((id) => {
      const item = { nama_barang: "Barang", harga_yuan: "10", qty: "1", fee_persen: "0", ongkir_idr: "" };
      const draf = {
        v: 2,
        mode: "manual",
        customer: { id: null, nama: "Siti", whatsapp: "", alamat: "" },
        tanggal: "2026-11-11",
        catatan: "",
        items: Array.from({ length: 49 }, () => item),
      };
      localStorage.setItem(`jc-draf-pesanan:${id}`, JSON.stringify(draf));
    }, timId);
    await page.reload();
    await expect(draftTab(page)).toContainText("Siti, 49 barang");

    const prefill = (nama: string) =>
      page.evaluate((detail) => window.dispatchEvent(new CustomEvent("open-order-modal", { detail })), {
        nama_barang: nama,
        harga_yuan: 5,
      });

    await prefill("Topi");
    await expect(dialog(page).getByText("“Topi” ditambahkan ke draf yang sedang dibuat.")).toBeVisible();
    await expect(page.locator('input[id^="om-nama-"]')).toHaveCount(50);
    await page.keyboard.press("Escape");

    await prefill("Syal");
    await expect(dialog(page).getByText("Draf sudah berisi 50 barang. “Syal” tidak ditambahkan.")).toBeVisible();
    await expect(dialog(page).getByText("“Syal” ditambahkan ke draf yang sedang dibuat.")).toHaveCount(0);
    await expect(page.locator('input[id^="om-nama-"]')).toHaveCount(50);
  });
});
