import Decimal from "decimal.js";
import ExcelJS from "exceljs";
import { isValidElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DashboardPage from "@/app/(app)/dashboard/page";
import { GET as exportVisitsRoute } from "@/app/(app)/export/kunjungan-pabrik/route";
import { GET as exportCustomersRoute } from "@/app/(app)/export/pelanggan/route";
import { GET as exportOrdersRoute } from "@/app/(app)/export/pesanan/route";
import { GET as exportRekapRoute } from "@/app/(app)/export/rekap-keuangan/route";
import { updatePayment } from "@/app/(app)/orders/actions";
import {
  KET_OMSET_PROFIT,
  dashboardSummary,
  lastMonths,
  latestOrders,
  monthlyPendapatan,
  monthlyRecap,
  pelangganBaruBulanIni,
  statusBayarCounts,
  statusBayarRingkasan,
} from "@/lib/dashboard";
import { prisma } from "@/lib/db";
import JSZip from "jszip";
import { orderProfit } from "@/lib/order/profit";
import { createUser, makeOrder } from "../helpers/factories";
import { actingAs, asGuest, navigationOf } from "../helpers/session";

// SPEC § 6.10 (Dashboard), § 6.12 no. 5–7 (Rekap Keuangan), § 4.1 (profit tidak bocor ke tim),
// dan perlindungan Excel/CSV injection di semua file ekspor.

// Hari uji sama dengan tes Laravel: Sabtu 7 November 2026 10.00 WIB.
const NOW = new Date("2026-11-07T03:00:00Z");

let admin: Awaited<ReturnType<typeof createUser>>;
let tim: Awaited<ReturnType<typeof createUser>>;

/**
 * Data contoh tes Laravel DashboardTest: empat pesanan contoh SPEC § 2.1 (tagihan Rp 556.000, modal ¥ 250,50,
 * kurs 2000, ongkir Rp 15.000 → profit Rp 40.000 per pesanan), masing-masing pelanggan berbeda.
 */
async function seedDashboard() {
  await makeOrder({ tanggal: "2026-11-02", statusBayar: "LUNAS" }, { nama: "Pelanggan 1", whatsapp: "6281200000001" });
  await makeOrder(
    { tanggal: "2026-11-05", statusBayar: "DP", nominalDp: 100000 },
    { nama: "Pelanggan 2", whatsapp: "6281200000002" },
  );
  await makeOrder(
    { tanggal: "2026-10-15", statusBayar: "BELUM_LUNAS" },
    { nama: "Pelanggan 3", whatsapp: "6281200000003" },
  );
  // Dibatalkan: tidak dihitung ke pendapatan, omset, profit, maupun perputaran Yuan.
  await makeOrder({ tanggal: "2026-10-20", statusBayar: "DIBATALKAN" }, { nama: "Pelanggan 4", whatsapp: "6281200000004" });
}

/** Semua teks dan nama properti di pohon elemen React (props yang akan dikirim ke browser sebagai payload RSC). */
function payloadText(node: unknown, seen = new WeakSet<object>()): string {
  if (node === null || node === undefined || typeof node === "boolean" || typeof node === "function") return "";
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") return String(node);
  if (Decimal.isDecimal(node)) return node.toString();
  if (node instanceof Date) return node.toISOString();
  if (typeof node !== "object") return "";
  if (seen.has(node)) return "";
  seen.add(node);
  if (isValidElement(node)) return payloadText(node.props, seen);
  if (Array.isArray(node)) return node.map((item) => payloadText(item, seen)).join(" ");
  return Object.entries(node)
    .map(([key, value]) => `${key} ${payloadText(value, seen)}`)
    .join(" ");
}

beforeEach(async () => {
  await prisma.cacheEntry.create({ data: { key: "kurs:attempt-lock", value: "1", expiration: 2_000_000_000 } });
  await prisma.exchangeRate.create({ data: { rate: 2000, source: "manual", fetchedAt: new Date() } });
  admin = await createUser({ role: "admin", name: "Andre" });
  tim = await createUser({ role: "tim", name: "Rina" });
});

afterEach(() => vi.restoreAllMocks());

describe("Dashboard (SPEC § 6.10)", () => {
  beforeEach(seedDashboard);

  it("1. profit per pesanan sesuai rumus", async () => {
    const order = await prisma.order.findFirstOrThrow({ include: { items: true } });
    const ongkir = order.items.reduce((sum, item) => sum.plus(String(item.ongkirIdr)), new Decimal(0));
    expect(ongkir.toNumber()).toBe(15000);
    expect(orderProfit(String(order.totalTagihan), String(order.totalModalYuan), String(order.kursSnapshot), ongkir).toNumber()).toBe(
      40000,
    );
  });

  it("2. ringkasan admin benar (data contoh)", async () => {
    const s = await dashboardSummary(true);
    expect(s.pendapatan.toNumber()).toBe(656000); // Lunas 556.000 + DP 100.000; Belum Lunas dan Dibatalkan tidak
    expect(s.profit.toNumber()).toBe(120000); // 3 pesanan aktif × 40.000
    expect(s.perputaranYuan.toNumber()).toBe(751.5); // 3 × 250,5
    expect(s.jumlahLunasDp).toBe(2);
    expect(s.lunas).toBe(1);
    expect(s.dp).toBe(1);
    expect(s.pelanggan).toBe(4);
  });

  it("3. ringkasan tim tidak menghitung profit: kuncinya tidak ada, ongkir dan kurs tidak dibaca", async () => {
    const findMany = vi.spyOn(prisma.order, "findMany");
    const s = await dashboardSummary(false);
    expect(s).not.toHaveProperty("profit");
    expect(s.pendapatan.toNumber()).toBe(656000);
    for (const [args] of findMany.mock.calls) {
      expect(args?.select).not.toHaveProperty("kursSnapshot");
      expect(args?.select).not.toHaveProperty("items");
    }
  });

  it("4. rekap bulanan benar: 12 bulan berturut-turut, dibatalkan tidak ikut, bulan kosong 0", async () => {
    const rows = await monthlyRecap(12, NOW);
    const byMonth = Object.fromEntries(rows.map((r) => [r.bulan, r]));
    expect(rows).toHaveLength(12);
    expect([rows[0].bulan, rows[11].bulan]).toEqual(["2025-12", "2026-11"]);
    expect(byMonth["2026-11"]).toMatchObject({ label: "Nov 2026", jumlah: 2 });
    expect(byMonth["2026-11"].omset.toNumber()).toBe(1112000);
    expect(byMonth["2026-11"].profit.toNumber()).toBe(80000);
    expect(byMonth["2026-10"].jumlah).toBe(1);
    expect(byMonth["2026-01"].omset.toNumber()).toBe(0);
  });

  it("grafik: 6 bulan terakhir per bulan WIB dengan label Indonesia; pergantian bulan mengikuti WIB", async () => {
    const rows = await monthlyRecap(6, NOW);
    expect(rows.map((r) => r.label)).toEqual(["Jun 2026", "Jul 2026", "Agu 2026", "Sep 2026", "Okt 2026", "Nov 2026"]);
    // 30 November 17.30 UTC sudah 1 Desember 00.30 WIB.
    expect(lastMonths(2, new Date("2026-11-30T17:30:00Z"))).toEqual(["2026-11", "2026-12"]);
    expect(lastMonths(3, new Date("2026-01-15T00:00:00Z"))).toEqual(["2025-11", "2025-12", "2026-01"]);
  });

  it("§ 11.14 panel ringkasan: uang masuk per bulan (Lunas penuh + DP) untuk sparkline", async () => {
    const rows = await monthlyPendapatan(6, NOW);
    expect(rows.map((r) => r.label)).toEqual(["Jun 2026", "Jul 2026", "Agu 2026", "Sep 2026", "Okt 2026", "Nov 2026"]);
    expect(rows.map((r) => r.pendapatan.toNumber())).toEqual([0, 0, 0, 0, 0, 656000]); // Okt: Belum Lunas & Dibatalkan = 0
    // Jumlahnya sama dengan Uang masuk di panel bila semua pesanan dalam 6 bulan.
    expect(rows.reduce((s, r) => s + r.pendapatan.toNumber(), 0)).toBe((await dashboardSummary(false)).pendapatan.toNumber());
  });

  it("§ 11.14 panel ringkasan: pelanggan baru dihitung per bulan WIB dari tanggal dibuat", async () => {
    const ids = (await prisma.customer.findMany({ select: { id: true }, orderBy: { id: "asc" } })).map((c) => c.id);
    // 31 Okt 17.30 UTC = 1 Nov 00.30 WIB (bulan ini); 31 Okt 16.59 UTC = 31 Okt 23.59 WIB (bulan lalu).
    await prisma.customer.update({ where: { id: ids[0] }, data: { createdAt: new Date("2026-10-31T17:30:00Z") } });
    await prisma.customer.update({ where: { id: ids[1] }, data: { createdAt: new Date("2026-10-31T16:59:00Z") } });
    await prisma.customer.update({ where: { id: ids[2] }, data: { createdAt: new Date("2026-12-01T00:00:00Z") } });
    await prisma.customer.update({ where: { id: ids[3] }, data: { createdAt: new Date("2026-11-07T02:00:00Z") } });
    expect(await pelangganBaruBulanIni(NOW)).toBe(2);
  });

  it("5. jumlah status bayar benar", async () => {
    expect(await statusBayarCounts()).toEqual({ BELUM_LUNAS: 1, DP: 1, LUNAS: 1, DIBATALKAN: 1, REFUNDED: 0 });
  });

  it("§ 11.14 Status Pembayaran: jumlah dan total tagihan per status, urut tetap, pesanan terhapus tidak dihitung", async () => {
    const rows = await statusBayarRingkasan();
    expect(rows.map((r) => [r.kode, r.jumlah, r.tagihan.toNumber()])).toEqual([
      ["BELUM_LUNAS", 1, 556000],
      ["DP", 1, 556000],
      ["LUNAS", 1, 556000],
      ["DIBATALKAN", 1, 556000],
      ["REFUNDED", 0, 0],
    ]);
    // Total tagihan = nilai pesanan penuh (bukan uang masuk dan bukan profit).
    await prisma.order.updateMany({ where: { statusBayar: "LUNAS" }, data: { totalTagihan: 1234567 } });
    await prisma.order.updateMany({ where: { statusBayar: "DP" }, data: { deletedAt: new Date() } });
    const after = await statusBayarRingkasan();
    expect(after.find((r) => r.kode === "LUNAS")).toMatchObject({ jumlah: 1 });
    expect(after.find((r) => r.kode === "LUNAS")!.tagihan.toNumber()).toBe(1234567);
    expect(after.find((r) => r.kode === "DP")).toMatchObject({ jumlah: 0 });
    expect(after.find((r) => r.kode === "DP")!.tagihan.toNumber()).toBe(0);
  });

  it("6. dashboard admin menerima profit, data grafik, dan tombol ekspor", async () => {
    await actingAs(admin);
    const text = payloadText(await DashboardPage());
    // Teks kartu dirender komponen server (diuji di HTML oleh e2e); di sini cukup datanya.
    expect(text).toMatch(/profit 120000/);
    // Panel ringkasan admin: sparkline profit 6 bulan (bulan ini 80.000) dan uang masuk.
    expect(text).toMatch(/profitSeries/);
    expect(text).toMatch(/incomeSeries/);
    for (const expected of [
      "Omset vs Profit per Bulan",
      "dan profit (estimasi) per bulan, satu sumbu Rupiah",
      "/export/rekap-keuangan",
      "Ekspor Rekap Keuangan",
      "Status Pembayaran",
      "Pesanan Terbaru",
    ]) {
      expect(text).toContain(expected);
    }
  });

  it("7. § 4.1: payload dashboard tim tidak memuat profit, laba, data grafik bulanan, maupun tautan rekap", async () => {
    await actingAs(tim);
    const text = payloadText(await DashboardPage());
    expect(text.toLowerCase()).not.toMatch(/profit|laba|rekap/);
    expect(text).not.toMatch(/(?<!\d)120000(?!\d)/); // total profit admin
    expect(text).not.toMatch(/(?<!\d)40000(?!\d)/); // profit per pesanan dan per bulan
    expect(text).not.toContain("Omset");
    expect(text).not.toContain("/export/");
    // Yang boleh dilihat tim tetap ada.
    for (const expected of [
      "pendapatan 656000",
      "perputaranYuan 751.5",
      "jumlahLunasDp 2",
      "Status Pembayaran",
      "incomeSeries",
      "newCustomers 4",
      // Bar bertumpuk Status Pembayaran: jumlah dan total tagihan per status (bukan profit).
      "kode DIBATALKAN jumlah 1",
      "total 4",
    ]) {
      expect(text).toContain(expected);
    }
  });

  it("8. tabel terbaru maksimal 5 baris berdasarkan id terbaru", async () => {
    for (let i = 0; i < 4; i++) await makeOrder({ tanggal: "2026-11-06" });
    const rows = await latestOrders(5);
    expect(rows).toHaveLength(5);
    const max = await prisma.order.aggregate({ _max: { id: true } });
    expect(rows[0].id).toBe(max._max.id);
    expect(rows.map((r) => r.kode)).toEqual(["JST-CN-0008", "JST-CN-0007", "JST-CN-0006", "JST-CN-0005", "JST-CN-0004"]);
  });

  it("9. Bayar dari Dashboard: tersimpan dan halaman tetap (tanpa redirect)", async () => {
    await actingAs(tim);
    const order = await prisma.order.findFirstOrThrow({ where: { statusBayar: "BELUM_LUNAS" } });
    const result = await updatePayment(String(order.id), { status_bayar: "LUNAS" });
    expect(result.status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).statusBayar).toBe("LUNAS");
  });
});

// ---------------------------------------------------------------------------------------------------------------

type Book = ExcelJS.Workbook;

async function load(response: Response): Promise<Book> {
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("spreadsheetml");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await response.arrayBuffer()) as never);
  return book;
}

const rowValues = (sheet: ExcelJS.Worksheet, n: number) => (sheet.getRow(n).values as unknown[]).slice(1);
const get = (route: (r: Request) => Promise<Response>, path: string) => route(new Request(`http://localhost:3000${path}`));

describe("Ekspor Rekap Keuangan (SPEC § 6.12 no. 5–7, § 7.3)", () => {
  async function seedRekap() {
    const siti = { nama: "Siti", whatsapp: "6281234567890" };
    const budi = { nama: "Budi", whatsapp: "6289999999999" };
    await makeOrder({ tanggal: "2026-10-10", statusBayar: "LUNAS" }, siti);
    await makeOrder({ tanggal: "2026-11-03", statusBayar: "DP", nominalDp: 100000 }, budi);
    await makeOrder({ tanggal: "2026-11-04", statusBayar: "DIBATALKAN" }, budi);
  }

  it("5. admin mengekspor rekap bulanan dan profit per pesanan; angka uang berupa sel angka berformat", async () => {
    await seedRekap();
    await actingAs(admin);
    const response = await exportRekapRoute();
    expect(response.headers.get("content-disposition")).toMatch(/rekap-keuangan_\d{4}-\d{2}-\d{2}_\d{6}\.xlsx/);
    const book = await load(response);
    expect(book.worksheets.map((s) => s.name)).toEqual(["Rekap Bulanan", "Profit per Pesanan"]);

    const rekap = book.getWorksheet("Rekap Bulanan")!;
    expect(rowValues(rekap, 1)).toEqual([
      "Bulan",
      "Jumlah Pesanan",
      "Omset - nilai pesanan (Rp)",
      "Modal (¥)",
      "Modal (Rp)",
      "Ongkir (Rp)",
      "Profit - estimasi (Rp)",
    ]);
    expect(rowValues(rekap, 2)).toEqual(["Okt 2026", 1, 556000, 250.5, 501000, 15000, 40000]);
    expect(rowValues(rekap, 3)).toEqual(["Nov 2026", 1, 556000, 250.5, 501000, 15000, 40000]); // dibatalkan tidak ikut
    expect(rowValues(rekap, 4)).toEqual(["TOTAL", 2, 1112000, 501, 1002000, 30000, 80000]);
    expect(rekap.getRow(1).font?.bold).toBe(true);
    expect(rekap.getRow(4).font?.bold).toBe(true);
    expect(rekap.getRow(3).font?.bold).toBeFalsy();
    expect(rowValues(rekap, 5).filter((v) => v !== undefined && v !== null && v !== "")).toEqual([]);

    // Baris Keterangan: digabung selebar tabel, wrap, miring, tinggi 48.
    const note = rekap.getCell("A6");
    expect(note.value).toBe(`Keterangan: ${KET_OMSET_PROFIT}`);
    expect(String(note.value)).toContain("termasuk yang belum lunas");
    expect(rekap.getCell("G6").isMerged).toBe(true);
    expect(rekap.getCell("G6").master.address).toBe("A6");
    expect(note.alignment).toMatchObject({ wrapText: true, vertical: "top" });
    expect(note.font?.italic).toBe(true);
    expect(rekap.getRow(6).height).toBe(48);

    // Format angka § 7.3: Rupiah #,##0, Yuan #,##0.00. Nilai sel adalah angka, bukan teks.
    expect(rekap.getCell("C2").type).toBe(ExcelJS.ValueType.Number);
    expect(rekap.getCell("C2").numFmt).toBe("#,##0");
    expect(rekap.getCell("D2").numFmt).toBe("#,##0.00");
    expect(rekap.getCell("G4").numFmt).toBe("#,##0");

    const detail = book.getWorksheet("Profit per Pesanan")!;
    expect(rowValues(detail, 1)[9]).toBe("Profit - estimasi (Rp)");
    expect(rowValues(detail, 2)).toEqual(["JST-CN-0001", "2026-10-10", "Siti", "Lunas", 2000, 250.5, 501000, 15000, 556000, 40000]);
    expect(rowValues(detail, 3)[0]).toBe("JST-CN-0002");
    expect(detail.getCell("A4").value ?? null).toBeNull();
    expect(String(detail.getCell("A5").value)).toMatch(/^Keterangan:/);
    expect(detail.getCell("J5").master.address).toBe("A5");
    expect(detail.getCell("E2").numFmt).toBe("#,##0.00");
    expect(detail.getCell("J2").numFmt).toBe("#,##0");
    expect(detail.getCell("J2").type).toBe(ExcelJS.ValueType.Number);
  });

  it("6. tim tidak bisa mengekspor rekap keuangan (403 dengan pesan, profit tidak dihitung)", async () => {
    await seedRekap();
    await actingAs(tim);
    const findMany = vi.spyOn(prisma.order, "findMany");
    const response = await exportRekapRoute();
    expect(response.status).toBe(403);
    expect(response.headers.get("content-type")).toContain("text/html");
    const body = await response.text();
    expect(body).toContain("Anda tidak memiliki akses ke halaman ini.");
    expect(body.toLowerCase()).not.toMatch(/profit|laba/);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("7. tamu tidak bisa mengekspor apa pun, termasuk rekap", async () => {
    asGuest();
    for (const run of [
      () => exportRekapRoute(),
      () => get(exportOrdersRoute, "/export/pesanan"),
      () => get(exportCustomersRoute, "/export/pelanggan"),
      () => get(exportVisitsRoute, "/export/kunjungan-pabrik"),
    ]) {
      expect(await navigationOf(run)).toMatchObject({ kind: "redirect" });
    }
  });

  it("§ 0.2 no. 10: hanya bulan yang punya data (bulan kosong tidak jadi baris 0)", async () => {
    await makeOrder({ tanggal: "2026-06-10", statusBayar: "LUNAS" });
    await makeOrder({ tanggal: "2026-11-01", statusBayar: "LUNAS" });
    const rows = await monthlyRecap(null);
    expect(rows.map((r) => r.label)).toEqual(["Jun 2026", "Nov 2026"]);
  });

  it("§ 4.1: ekspor yang boleh untuk tim tidak memuat profit atau laba", async () => {
    await seedRekap();
    await prisma.factoryVisit.create({
      data: { namaPabrik: "Pabrik Yiwu", kategoriIndustri: "Tas", statusNegosiasi: "SURVEI", tanggalVisit: new Date("2026-11-01T00:00:00Z") },
    });
    await actingAs(tim);
    for (const [route, path] of [
      [exportOrdersRoute, "/export/pesanan"],
      [exportCustomersRoute, "/export/pelanggan"],
      [exportVisitsRoute, "/export/kunjungan-pabrik"],
    ] as const) {
      const book = await load(await get(route, path));
      const all: unknown[] = [];
      book.eachSheet((sheet) => sheet.eachRow((row) => all.push(row.values)));
      expect(JSON.stringify(all).toLowerCase(), path).not.toMatch(/profit|laba/);
    }
  });
});


describe("Perlindungan Excel injection di semua ekspor (SPEC § 9.18)", () => {
  it("isian pengguna berawalan = + - @ tab atau CR ditulis apa adanya sebagai sel TEKS, tidak ada satu pun sel rumus", async () => {
    const jahat = '=HYPERLINK("http://contoh.invalid","klik")';
    await makeOrder(
      {
        tanggal: "2026-11-02",
        statusBayar: "LUNAS",
        catatan: "@SUM(A1:A9)",
        resiLokal: "-2+3",
        // Profit negatif: angka tetap sel angka.
        totalTagihan: 400000,
        items: [
          {
            namaBarang: "+cmd|' /C calc'!A0",
            hargaYuan: 100,
            qty: 2,
            feePersen: 10,
            ongkirIdr: 15000,
            hargaSatuanIdr: 220000,
            subtotalIdr: 455000,
          },
        ],
      },
      { nama: jahat, whatsapp: "6281234567890", alamat: "\tJl. Tab" },
    );
    await prisma.customer.updateMany({ data: { catatan: "- warna merah" } });
    await prisma.factoryVisit.create({
      data: {
        namaPabrik: "=1+1",
        kategoriIndustri: "-Tas",
        statusNegosiasi: "SURVEI",
        wechat: "@wechat",
        moq: "+100",
        alamat: "\rYiwu",
        catatan: "=cmd",
        tanggalVisit: new Date("2026-11-01T00:00:00Z"),
      },
    });

    await actingAs(admin);
    const cells: ExcelJS.Cell[] = [];
    for (const response of [
      await get(exportOrdersRoute, "/export/pesanan"),
      await get(exportCustomersRoute, "/export/pelanggan"),
      await get(exportVisitsRoute, "/export/kunjungan-pabrik"),
      await exportRekapRoute(),
    ]) {
      // Isi XML mentah: tidak ada elemen rumus <f> di sheet mana pun.
      const zip = await JSZip.loadAsync(Buffer.from(await response.clone().arrayBuffer()));
      const sheetFiles = Object.keys(zip.files).filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name));
      expect(sheetFiles.length).toBeGreaterThan(0);
      for (const name of sheetFiles) expect(await zip.file(name)!.async("string")).not.toMatch(/<f[\s>/]/);

      const book = await load(response);
      book.eachSheet((sheet) => sheet.eachRow((row, n) => n > 1 && row.eachCell((cell) => cells.push(cell))));
    }

    expect(cells.filter((c) => c.type === ExcelJS.ValueType.Formula)).toEqual([]);
    const texts = cells.filter((c) => c.type === ExcelJS.ValueType.String).map((c) => String(c.value));
    // Tampil persis seperti diketik, tanpa awalan tambahan.
    for (const expected of [
      jahat,
      "@SUM(A1:A9)",
      "-2+3",
      "+cmd|' /C calc'!A0 x2",
      "\tJl. Tab",
      "- warna merah",
      "=1+1",
      "-Tas",
      "@wechat",
      "+100",
      "=cmd",
    ]) {
      expect(texts, JSON.stringify(expected)).toContain(expected);
    }
    // CR ditulis apa adanya; parser XML membacanya kembali sebagai LF.
    expect(texts.some((t) => /^[\r\n]Yiwu$/.test(t))).toBe(true);
    expect(texts.some((t) => t.startsWith("'"))).toBe(false);
    // Angka tetap sel angka, termasuk profit negatif.
    expect(cells.some((c) => c.type === ExcelJS.ValueType.Number && c.value === -116000)).toBe(true);
  });
});
