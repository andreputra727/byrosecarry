import path from "node:path";
import { type Page, expect, test } from "@playwright/test";
import { prisma } from "../../src/lib/db";
import { makeOrder } from "../helpers/factories";
import { loginAs, seedAccounts, seedKurs } from "./helpers";

// Fitur baru setelah port (SPEC § 11): edit & hapus pesanan, edit & arsip pelanggan, tab Selesai.

async function shot(page: Page, name: string, { fullPage = false } = {}) {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(process.env.SHOT_DIR, `${name}.png`), fullPage });
}

const row = (page: Page, id: bigint) => page.locator(`tr[data-order-row="${id}"]`);
const menuOf = (page: Page, kode: string) => page.getByRole("button", { name: `Aksi lain untuk ${kode}` });
const editDialog = (page: Page) => page.getByRole("dialog", { name: /^Edit Pesanan/ });

/** Pesanan contoh (pelanggan fiktif): berjalan, Lunas + Selesai, dan DP. */
async function seed() {
  const accounts = await seedAccounts();
  await seedKurs({ rate: 3000 });
  const berjalan = await makeOrder(
    { kode: "JST-CN-0001", statusBayar: "BELUM_LUNAS", catatan: "Koper biru" },
    { nama: "Siti Aminah", whatsapp: "6281234567890", alamat: "Medan" },
  );
  const selesai = await makeOrder(
    { kode: "JST-CN-0002", statusBayar: "LUNAS", statusKirim: "SELESAI", tanggal: "2026-11-05" },
    { nama: "Budi Santoso", whatsapp: "6289999999999", alamat: "Surabaya" },
  );
  const dp = await makeOrder(
    { kode: "JST-CN-0003", statusBayar: "DP", nominalDp: 500000, tanggal: "2026-11-06" },
    { nama: "Rina Wulandari", whatsapp: "6285611112222", alamat: null },
  );
  return { ...accounts, berjalan, selesai, dp };
}

test.describe("Edit pesanan (SPEC § 11.2)", () => {
  test("menu ⋯ berisi Edit untuk semua; Hapus hanya untuk admin", async ({ page }) => {
    await seed();
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders");
    await menuOf(page, "JST-CN-0001").click();
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Status Kirim" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Hapus", exact: true })).toHaveCount(0);

    await page.context().clearCookies();
    await loginAs(page, "admin@jastip.test");
    await page.goto("/orders");
    await menuOf(page, "JST-CN-0001").click();
    await expect(page.getByRole("button", { name: "Hapus", exact: true })).toBeVisible();
    await shot(page, "01-menu-titik-tiga", { fullPage: true });
  });

  test("edit lewat modal yang sama: kurs pesanan dipakai, total dihitung ulang, draf Buat Pesanan tidak tertimpa", async ({
    page,
  }) => {
    const { berjalan } = await seed();
    await loginAs(page, "tim@jastip.test");
    // Draf Buat Pesanan yang belum disimpan.
    await page.getByRole("button", { name: "Buat Pesanan" }).first().click();
    await page.locator("#om-nama").fill("Draf Pelanggan");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: "Draf pesanan yang belum disimpan" })).toBeVisible();

    await page.goto("/orders");
    await menuOf(page, "JST-CN-0001").click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const dialog = editDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Edit Pesanan JST-CN-0001" })).toBeVisible();
    await expect(dialog.getByText("Kurs pesanan: ¥1 = Rp 2.000,00")).toBeVisible();
    await expect(dialog.getByText("Siti Aminah")).toBeVisible();
    await expect(dialog.locator("#om-nama-0")).toHaveValue("Tas Kulit");
    await expect(dialog.getByTestId("om-total-tagihan")).toHaveText("Rp 556.000");

    await dialog.locator("#om-qty-0").fill("3");
    // 100 × 2000 × 1,1 = 220.000 × 3 = 660.000 + ongkir 15.000 + Sepatu 101.000
    await expect(dialog.getByTestId("om-total-tagihan")).toHaveText("Rp 776.000");
    await dialog.locator("#om-catatan").fill("Koper biru, qty jadi 3");
    await shot(page, "02-modal-edit");
    await dialog.getByRole("button", { name: "Simpan Perubahan" }).click();

    await expect(page.getByText("Pesanan JST-CN-0001 diperbarui.")).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(row(page, berjalan.id)).toContainText("Rp 776.000");
    const saved = await prisma.order.findUniqueOrThrow({ where: { id: berjalan.id } });
    expect(saved.kursSnapshot.toString()).toBe("2000");
    expect(saved.kode).toBe("JST-CN-0001");

    // Draf Buat Pesanan masih utuh.
    await page.getByRole("button", { name: /^Lanjutkan draf pesanan/ }).click();
    await expect(page.locator("#om-nama")).toHaveValue("Draf Pelanggan");
  });

  test("Lunas: barang terkunci dengan keterangan; DP: total di bawah DP ditolak", async ({ page }) => {
    const { dp } = await seed();
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders?status_kirim=selesai");
    await menuOf(page, "JST-CN-0002").click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const dialog = editDialog(page);
    await expect(dialog.getByTestId("om-terkunci")).toHaveText(/terkunci karena status bayar Lunas/);
    await expect(dialog.locator("#om-yuan-0")).toHaveAttribute("readonly", "");
    await expect(dialog.getByRole("button", { name: "Tambah Barang" })).toBeHidden();
    await shot(page, "03-modal-edit-terkunci");
    await page.keyboard.press("Escape");

    await page.goto(`/orders/${dp.id}`);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await editDialog(page).locator("#om-qty-0").fill("1");
    await editDialog(page).getByRole("button", { name: /Hapus barang 2/ }).click();
    // 220.000 + 15.000 = 235.000 < DP 500.000
    await expect(editDialog(page).getByTestId("om-dp-error")).toHaveText(
      "Total harus lebih besar dari DP yang sudah dibayar (Rp 500.000).",
    );
    await expect(editDialog(page).getByRole("button", { name: "Simpan Perubahan" })).toBeDisabled();
  });

  test("tabrakan: pesanan diubah orang lain sejak modal dibuka", async ({ page }) => {
    const { berjalan } = await seed();
    await loginAs(page, "tim@jastip.test");
    await page.goto(`/orders/${berjalan.id}`);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(editDialog(page)).toBeVisible();
    // Orang lain menyimpan di tab lain.
    await prisma.order.update({ where: { id: berjalan.id }, data: { version: { increment: 1 }, catatan: "diubah admin" } });
    await editDialog(page).locator("#om-catatan").fill("versi saya");
    await editDialog(page).getByRole("button", { name: "Simpan Perubahan" }).click();
    await expect(editDialog(page).getByRole("alert")).toHaveText("Pesanan ini baru saja diubah, muat ulang dulu.");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: berjalan.id } })).catatan).toBe("diubah admin");
  });

  test("§ 11.11: Edit diminimalkan menyimpan perubahan sementara; X dengan perubahan minta konfirmasi lalu membatalkan", async ({
    page,
  }) => {
    const { berjalan } = await seed();
    await loginAs(page, "tim@jastip.test");
    await page.goto(`/orders/${berjalan.id}`);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    const dialog = editDialog(page);
    await dialog.locator("#om-catatan").fill("catatan sementara");

    // Esc = minimalkan: tombol melayang muncul, perubahan tetap ada saat dilanjutkan.
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    const lanjut = page.getByRole("region", { name: "Perubahan pesanan yang belum disimpan" });
    await lanjut.getByRole("button", { name: /^Lanjutkan edit JST-CN-0001/ }).click();
    await expect(dialog.locator("#om-catatan")).toHaveValue("catatan sementara");

    // Membuka Edit lagi untuk pesanan yang sama juga melanjutkan, tidak membuang perubahan.
    await dialog.getByRole("button", { name: "Minimalkan (draf disimpan)" }).click();
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(dialog.locator("#om-catatan")).toHaveValue("catatan sementara");

    // X dengan perubahan: konfirmasi "Batalkan perubahan?".
    await dialog.getByRole("button", { name: "Tutup dan buang" }).click();
    const konfirmasi = page.getByRole("alertdialog", { name: "Batalkan perubahan?" });
    await expect(konfirmasi).toContainText("Perubahan yang belum disimpan akan hilang.");
    await konfirmasi.getByRole("button", { name: "Buang perubahan" }).click();
    await expect(dialog).toBeHidden();
    await expect(lanjut).toHaveCount(0);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: berjalan.id } })).catatan).toBe("Koper biru");

    // Dibuka lagi: data asli; X tanpa perubahan langsung menutup.
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(dialog.locator("#om-catatan")).toHaveValue("Koper biru");
    await dialog.getByRole("button", { name: "Tutup dan buang" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);

    // Simpan setelah dilanjutkan dari minimal: tersimpan, tombol melayang hilang.
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await dialog.locator("#om-catatan").fill("catatan akhir");
    await page.mouse.click(8, 450);
    await lanjut.getByRole("button", { name: /^Lanjutkan edit/ }).click();
    await dialog.getByRole("button", { name: "Simpan Perubahan" }).click();
    await expect(page.getByText("Pesanan JST-CN-0001 diperbarui.")).toBeVisible();
    await expect(lanjut).toHaveCount(0);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: berjalan.id } })).catatan).toBe("catatan akhir");
  });

  test("detail: Terakhir diubah oleh; edit pelanggan dari detail pesanan", async ({ page }) => {
    const { berjalan } = await seed();
    await loginAs(page, "tim@jastip.test");
    await page.goto(`/orders/${berjalan.id}`);
    await page.getByRole("button", { name: "Edit pelanggan" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Pelanggan" });
    await dialog.getByLabel("Nama").fill("Siti Aminah Lubis");
    await dialog.getByLabel("No. WhatsApp").fill("0812-3456-7890");
    await dialog.getByRole("button", { name: "Simpan" }).click();
    await expect(page.getByText("Data pelanggan Siti Aminah Lubis diperbarui.")).toBeVisible();
    await expect(page.getByText("Siti Aminah Lubis").first()).toBeVisible();

    await page.getByRole("button", { name: "Status Kirim" }).click();
    await page.getByRole("dialog", { name: "Update Pengiriman" }).getByRole("button", { name: "Simpan" }).click();
    await expect(page.getByText(/Terakhir diubah/)).toBeVisible();
    await expect(page.getByText(/oleh Tim Jastip, \d{2} \w{3} \d{4}, \d{2}\.\d{2} WIB/)).toBeVisible();
  });
});

test.describe("Hapus pesanan (SPEC § 11.3)", () => {
  test("admin mengetik kode, pesanan hilang dari tabel, invoice 404, lalu dipulihkan dari halaman Terhapus", async ({
    page,
  }) => {
    const { berjalan } = await seed();
    await loginAs(page, "admin@jastip.test");
    await page.goto("/orders");
    await menuOf(page, "JST-CN-0001").click();
    await page.getByRole("button", { name: "Hapus", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Hapus Pesanan" });
    await expect(dialog.getByTestId("saran-dibatalkan")).toContainText("Dibatalkan");
    const confirm = dialog.getByRole("button", { name: "Hapus Pesanan" });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel(/Ketik JST-CN-0001/).fill("JST-CN-0009");
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel(/Ketik JST-CN-0001/).fill("JST-CN-0001");
    await shot(page, "04-konfirmasi-hapus");
    await confirm.click();

    await expect(page.getByText("Pesanan JST-CN-0001 dihapus. Bisa dipulihkan dari halaman Terhapus.")).toBeVisible();
    await expect(row(page, berjalan.id)).toHaveCount(0);
    const invoice = await page.request.get(`/invoice/${berjalan.invoiceToken}`);
    expect(invoice.status()).toBe(404);

    await page.getByRole("link", { name: "Terhapus" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Pesanan Terhapus" })).toBeVisible();
    await expect(page.getByText("oleh Admin Jastip")).toBeVisible();
    await shot(page, "05-halaman-terhapus");
    await page.getByRole("button", { name: "Pulihkan JST-CN-0001" }).click();
    await expect(page.getByText("Pesanan JST-CN-0001 dipulihkan.")).toBeVisible();
    await expect(page.getByText("Tidak ada pesanan yang dihapus")).toBeVisible();
    expect((await page.request.get(`/invoice/${berjalan.invoiceToken}`)).status()).toBe(200);
  });

  test("hapus dari detail pindah ke Tabel Pesanan; tim tidak melihat tombol Hapus dan halaman Terhapus 403", async ({
    page,
  }) => {
    const { dp } = await seed();
    await loginAs(page, "admin@jastip.test");
    await page.goto(`/orders/${dp.id}`);
    await page.getByRole("button", { name: "Hapus", exact: true }).click();
    await page.getByRole("dialog", { name: "Hapus Pesanan" }).getByLabel(/Ketik/).fill("JST-CN-0003");
    await page.getByRole("dialog", { name: "Hapus Pesanan" }).getByRole("button", { name: "Hapus Pesanan" }).click();
    await expect(page).toHaveURL(/\/orders$/);
    expect((await page.request.get(`/orders/${dp.id}`)).status()).toBe(404);

    await page.context().clearCookies();
    await loginAs(page, "tim@jastip.test");
    const response = await page.goto("/orders/terhapus");
    expect(response?.status()).toBe(403);
    await page.goto("/orders");
    await expect(page.getByRole("link", { name: "Terhapus" })).toHaveCount(0);
  });
});

test.describe("Pesanan selesai di dropdown status kirim (SPEC § 11.4)", () => {
  test("bawaan Belum selesai; pilihan Semua/Selesai/status kirim; teks 'disembunyikan · Tampilkan'; pencarian memberi tahu", async ({
    page,
  }) => {
    const { selesai, berjalan } = await seed();
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders");
    await expect(page.getByRole("tablist", { name: "Tampilkan pesanan" })).toHaveCount(0);
    const kirim = page.getByLabel("Status kirim");
    await expect(kirim).toHaveValue("");
    // Urutan pilihan: tiga tampilan dengan jumlahnya, lalu kelompok status kirim.
    const options = await kirim.locator("option").allTextContents();
    expect(options.slice(0, 3)).toEqual(["Belum selesai (2)", "Semua (3)", "Selesai (1)"]);
    expect(await kirim.locator("optgroup").getAttribute("label")).toBe("Status kirim");
    expect(options.slice(3)).toEqual([
      "Menunggu Pembelian",
      "Barang Diamankan",
      "Masuk Koper",
      "Tiba di Indonesia",
      "Kirim ke Kurir Lokal",
      "Selesai",
    ]);
    await expect(row(page, selesai.id)).toHaveCount(0);
    await expect(page.getByTestId("selesai-disembunyikan")).toHaveText("1 pesanan selesai disembunyikan · Tampilkan");
    await shot(page, "14-tabel-pesanan", { fullPage: true });
    // Dropdown terbuka: daftar pilihan bawaan browser tidak ikut terekam, jadi ditampilkan sebagai listbox untuk foto.
    if (process.env.SHOT_DIR) {
      await kirim.evaluate((el) => {
        const select = el as HTMLSelectElement;
        select.size = select.options.length + 1;
        select.style.position = "relative";
        select.style.zIndex = "30";
        select.style.height = "auto";
      });
      await kirim.scrollIntoViewIfNeeded();
      await shot(page, "15-dropdown-status-kirim");
      await page.reload();
    }

    // "Tampilkan" = pindah ke Semua.
    await page.getByTestId("selesai-disembunyikan").getByRole("link", { name: "Tampilkan" }).click();
    await expect(page).toHaveURL(/status_kirim=semua/);
    await expect(kirim).toHaveValue("semua");
    await expect(row(page, selesai.id)).toBeVisible();
    await expect(row(page, berjalan.id)).toBeVisible();
    await expect(page.getByTestId("selesai-disembunyikan")).toHaveCount(0);

    await kirim.selectOption("selesai");
    await expect(page).toHaveURL(/status_kirim=selesai/);
    await expect(row(page, selesai.id)).toBeVisible();
    await expect(row(page, berjalan.id)).toHaveCount(0);

    // Satu status kirim: termasuk pesanan Lunas + Selesai dengan status itu.
    await kirim.selectOption("SELESAI");
    await expect(page).toHaveURL(/status_kirim=SELESAI/);
    await expect(row(page, selesai.id)).toBeVisible();
    await kirim.selectOption("");
    // Form GET mengirim kolom kosong (?q=&status_kirim=), sama seperti filter lain: artinya Belum selesai.
    await expect(page).not.toHaveURL(/status_kirim=[^&]/);
    await expect(kirim).toHaveValue("");
    await expect(row(page, selesai.id)).toHaveCount(0);

    // Pencarian tetap memberi tahu.
    await page.goto("/orders?q=Budi");
    await expect(page.getByText("1 pesanan selesai juga cocok.")).toBeVisible();
    await page.getByRole("status").getByRole("link", { name: "Tampilkan" }).click();
    await expect(page).toHaveURL(/q=Budi/);
    await expect(row(page, selesai.id)).toBeVisible();
  });

  test("link lama dengan tab (?tampil=…) dialihkan ke filter dropdown yang setara", async ({ page }) => {
    const { selesai } = await seed();
    await loginAs(page, "tim@jastip.test");
    await page.goto("/orders?tampil=selesai&q=Budi");
    await expect(page).toHaveURL(/\/orders\?q=Budi&status_kirim=selesai$/);
    await expect(row(page, selesai.id)).toBeVisible();
    await page.goto("/orders?tampil=semua&status_bayar=LUNAS");
    await expect(page).toHaveURL(/\/orders\?status_bayar=LUNAS&status_kirim=semua$/);
    await page.goto("/orders?tampil=berjalan");
    await expect(page).toHaveURL(/\/orders$/);
  });
});

test.describe("Arsip pelanggan (SPEC § 11.5)", () => {
  test("arsipkan, lihat di filter Diarsipkan, aktifkan lagi; WA yang sudah dipakai ditolak", async ({ page }) => {
    await seed();
    await loginAs(page, "tim@jastip.test");
    await page.goto("/customers");
    await page.getByRole("button", { name: "Edit Budi Santoso" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Pelanggan" });
    await dialog.getByLabel("No. WhatsApp").fill("081234567890");
    await dialog.getByRole("button", { name: "Simpan" }).click();
    await expect(dialog.getByText("Nomor WhatsApp ini sudah dipakai pelanggan lain: Siti Aminah.")).toBeVisible();
    await dialog.getByRole("button", { name: "Batal" }).click();

    await page.getByRole("button", { name: "Arsipkan Rina Wulandari" }).click();
    await expect(page.getByText("Rina Wulandari diarsipkan.")).toBeVisible();
    await expect(page.getByRole("cell", { name: /Rina Wulandari/ })).toHaveCount(0);
    await page.getByRole("link", { name: /Diarsipkan/ }).click();
    await expect(page.getByText("Rina Wulandari").first()).toBeVisible();
    await shot(page, "07-arsip-pelanggan", { fullPage: true });

    // Tidak muncul di pencarian CRM modal Buat Pesanan.
    const search = await page.request.get("/customers/search?q=Rina");
    expect(await search.json()).toEqual([]);

    await page.getByRole("button", { name: "Aktifkan lagi Rina Wulandari" }).click();
    await expect(page.getByText("Rina Wulandari aktif lagi.")).toBeVisible();
    expect(await (await page.request.get("/customers/search?q=Rina")).json()).toHaveLength(1);
  });
});
