import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// Ukur waktu halaman dan ekspor dengan 50.000 pesanan dan 5.000 pelanggan (SPEC § 11.6).
// Waktu = permintaan dikirim sampai seluruh isi jawaban (HTML lengkap atau file Excel) diterima. Median dari 3 kali.

const PAGES: [string, string][] = [
  ["Dashboard (admin)", "/dashboard"],
  ["Tabel Pesanan (Belum selesai)", "/orders"],
  ["Tabel Pesanan (Semua, hal. 2000)", "/orders?status_kirim=semua&page=2000"],
  ["Cari pesanan: nama", "/orders?q=Siti&status_kirim=semua"],
  ["Cari pesanan: kode", "/orders?q=JST-CN-04321&status_kirim=semua"],
  ["Cari pesanan: nomor WA", "/orders?q=0812000012&status_kirim=semua"],
  ["Cari pesanan: nama barang", "/orders?q=Casing&status_kirim=semua"],
  ["Pesanan selesai", "/orders?status_kirim=selesai"],
  ["Daftar Pelanggan", "/customers"],
  ["Cari pelanggan", "/customers?q=Dewi"],
  ["Pencarian Pelanggan Lama (modal)", "/customers/search?q=Budi"],
  ["Detail pesanan", "/orders/25001"],
  ["Halaman Terhapus", "/orders/terhapus"],
  ["Ekspor pesanan (Semua, 50.000 baris)", "/export/pesanan?status_kirim=semua"],
  ["Ekspor pelanggan (4.500 aktif)", "/export/pelanggan"],
  ["Ekspor Rekap Keuangan", "/export/rekap-keuangan"],
];

test("waktu muat dengan 50.000 pesanan", async ({ page }) => {
  const password = process.env.PERF_PASSWORD;
  expect(password, "isi PERF_PASSWORD").toBeTruthy();
  await page.goto("/login");
  await page.getByLabel("Email").fill("admin@perf.test");
  await page.getByLabel("Password", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible({ timeout: 60_000 });

  const results: { nama: string; url: string; ms: number[]; median: number; bytes: number }[] = [];
  for (const [nama, url] of PAGES) {
    const ms: number[] = [];
    let bytes = 0;
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      const response = await page.request.get(url, { timeout: 300_000 });
      const body = await response.body();
      ms.push(Math.round(performance.now() - start));
      expect(response.status(), url).toBe(200);
      bytes = body.length;
    }
    const median = [...ms].sort((a, b) => a - b)[1];
    results.push({ nama, url, ms, median, bytes });
    console.log(`${nama.padEnd(40)} ${String(median).padStart(6)} ms   (${ms.join(", ")})`);
  }
  writeFileSync(process.env.PERF_OUT ?? "test-results/perf.json", JSON.stringify(results, null, 2));
});
