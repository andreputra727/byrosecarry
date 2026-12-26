import "server-only";
import { cache } from "react";
import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { BULAN_PENDEK, ymd } from "@/lib/format";
import { NOT_DELETED, ORDER_ROW_SELECT } from "@/lib/order/queries";
import { currentMonth } from "@/lib/order/stats";
import { STATUS_BAYAR_AKTIF, STATUS_BAYAR_KODE, type StatusBayar } from "@/lib/order/status";

// Angka Dashboard dan Rekap Keuangan (SPEC § 2.3). Dihitung di kode aplikasi, bukan fungsi tanggal SQL.
// "Pesanan aktif" di sini = BELUM_LUNAS, DP, LUNAS (dasar Omset dan Profit). Kartu "Pesanan Aktif" hanya
// LUNAS + DP (§ 0.2 no. 11), jadi namanya dibedakan: `jumlahLunasDp`.

/** Keterangan kartu Total Profit Jastip (§ 8.3). */
export const KET_PROFIT = "Dari semua pesanan aktif, termasuk yang belum lunas";

/** Keterangan di bawah tabel Rekap Keuangan (§ 8.3). */
export const KET_OMSET_PROFIT =
  "Omset (nilai pesanan) & Profit (estimasi) dihitung dari semua pesanan aktif " +
  "(Belum Lunas, DP, Lunas), termasuk yang belum lunas. Dibatalkan & Refunded tidak dihitung. " +
  "Ini berbeda dengan Total Pendapatan di dashboard (uang masuk: Lunas penuh + nominal DP).";

/** "2026-11" → "Nov 2026" (§ 0.3 locale id). */
export const monthLabelShort = (bulan: string) => {
  const [year, month] = bulan.split("-").map(Number);
  return `${BULAN_PENDEK[month - 1]} ${year}`;
};

const pad = (n: number) => String(n).padStart(2, "0");
const dec = (value: unknown) => new Decimal(value === null || value === undefined ? 0 : String(value));

/**
 * Pesanan aktif dikelompokkan per tanggal dan status bayar, dijumlah oleh MySQL (desimal persis, bukan float).
 * Dengan 50.000 pesanan ini ±10× lebih cepat daripada memuat setiap pesanan (SPEC § 11.6). Pengelompokan
 * per bulan tetap di kode aplikasi dari kolom DATE apa adanya, tanpa fungsi tanggal SQL.
 */
type ActiveGroup = {
  tanggal: string;
  statusBayar: StatusBayar;
  jumlah: number;
  totalTagihan: Decimal;
  nominalDp: Decimal;
  totalModalYuan: Decimal;
};

/** Ditambah modal Rupiah, ongkir, dan profit (Σ profit per pesanan yang sudah dibulatkan 2 desimal). Khusus admin. */
type ActiveGroupWithCost = ActiveGroup & { modalIdr: Decimal; totalOngkir: Decimal; profit: Decimal };

type RawGroup = {
  tanggal: Date | string;
  status_bayar: StatusBayar;
  jumlah: bigint;
  tagihan: unknown;
  dp: unknown;
  modal_yuan: unknown;
  modal_idr?: unknown;
  ongkir?: unknown;
  profit?: unknown;
};

const aktif = Prisma.join(STATUS_BAYAR_AKTIF);

const toGroup = (row: RawGroup): ActiveGroup => ({
  tanggal: ymd(row.tanggal),
  statusBayar: row.status_bayar,
  jumlah: Number(row.jumlah),
  totalTagihan: dec(row.tagihan),
  nominalDp: dec(row.dp),
  totalModalYuan: dec(row.modal_yuan),
});

/** Pesanan aktif tanpa ongkir dan kurs: cukup untuk kartu yang boleh dilihat tim. */
async function activeGroups(): Promise<ActiveGroup[]> {
  const rows = await prisma.$queryRaw<RawGroup[]>`
    SELECT o.tanggal, o.status_bayar, COUNT(*) AS jumlah, SUM(o.total_tagihan) AS tagihan,
      SUM(COALESCE(o.nominal_dp, 0)) AS dp, SUM(o.total_modal_yuan) AS modal_yuan
    FROM orders o
    WHERE o.deleted_at IS NULL AND o.status_bayar IN (${aktif})
    GROUP BY o.tanggal, o.status_bayar`;
  return rows.map(toGroup);
}

/**
 * Lengkap dengan modal Rupiah, Σ ongkir, dan profit. Hanya dipanggil untuk perhitungan profit (admin).
 * profit per pesanan = ROUND(tagihan − modal × kurs − ongkir, 2): ROUND MySQL untuk DECIMAL membulatkan
 * setengah menjauhi nol, sama dengan orderProfit() (Decimal.ROUND_HALF_UP).
 */
// cache(): Dashboard memakai hasil yang sama untuk kartu dan grafik dalam satu permintaan, jadi query hanya sekali.
const activeGroupsWithCost = cache(async (): Promise<ActiveGroupWithCost[]> => {
  const rows = await prisma.$queryRaw<RawGroup[]>`
    SELECT o.tanggal, o.status_bayar, COUNT(*) AS jumlah, SUM(o.total_tagihan) AS tagihan,
      SUM(COALESCE(o.nominal_dp, 0)) AS dp, SUM(o.total_modal_yuan) AS modal_yuan,
      SUM(o.total_modal_yuan * o.kurs_snapshot) AS modal_idr,
      SUM(COALESCE(i.ongkir, 0)) AS ongkir,
      SUM(ROUND(o.total_tagihan - o.total_modal_yuan * o.kurs_snapshot - COALESCE(i.ongkir, 0), 2)) AS profit
    FROM orders o
    LEFT JOIN (SELECT order_id, SUM(ongkir_idr) AS ongkir FROM order_items GROUP BY order_id) i ON i.order_id = o.id
    WHERE o.deleted_at IS NULL AND o.status_bayar IN (${aktif})
    GROUP BY o.tanggal, o.status_bayar`;
  return rows.map((row) => ({
    ...toGroup(row),
    modalIdr: dec(row.modal_idr),
    totalOngkir: dec(row.ongkir),
    profit: dec(row.profit),
  }));
});

/** Uang masuk satu kelompok: LUNAS = tagihan penuh, DP = nominal DP saja, BELUM_LUNAS = 0. */
const uangMasuk = (g: ActiveGroup) =>
  g.statusBayar === "LUNAS" ? g.totalTagihan : g.statusBayar === "DP" ? g.nominalDp : new Decimal(0);

const round2 = (value: Decimal) => value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const sumOf = <T>(rows: T[], pick: (row: T) => Decimal) => rows.reduce((t, row) => t.plus(pick(row)), new Decimal(0));

export type SummaryTim = {
  pendapatan: Decimal;
  perputaranYuan: Decimal;
  lunas: number;
  dp: number;
  jumlahLunasDp: number;
  pelanggan: number;
};
export type SummaryAdmin = SummaryTim & { profit: Decimal };

/**
 * Kartu Dashboard. Profit hanya dihitung bila `withProfit` (admin). Untuk tim kuncinya tidak ada sama sekali,
 * dan ongkir serta kurs pesanan tidak ikut dibaca.
 */
export async function dashboardSummary(withProfit: true): Promise<SummaryAdmin>;
export async function dashboardSummary(withProfit: false): Promise<SummaryTim>;
export async function dashboardSummary(withProfit: boolean): Promise<SummaryTim | SummaryAdmin> {
  const [groups, pelanggan] = await Promise.all([
    withProfit ? activeGroupsWithCost() : activeGroups(),
    prisma.customer.count(),
  ]);

  const count = (status: StatusBayar) => groups.filter((g) => g.statusBayar === status).reduce((n, g) => n + g.jumlah, 0);
  const lunas = count("LUNAS");
  const dp = count("DP");
  const summary: SummaryTim = {
    pendapatan: sumOf(groups, uangMasuk),
    perputaranYuan: round2(sumOf(groups, (g) => g.totalModalYuan)),
    lunas,
    dp,
    jumlahLunasDp: lunas + dp,
    pelanggan,
  };
  if (!withProfit) return summary;

  return { ...summary, profit: round2(sumOf(groups as ActiveGroupWithCost[], (g) => g.profit)) };
}

export type MonthlyRow = {
  bulan: string;
  label: string;
  jumlah: number;
  omset: Decimal;
  modalYuan: Decimal;
  modalIdr: Decimal;
  ongkir: Decimal;
  profit: Decimal;
};

/** Daftar "YYYY-MM" untuk n bulan terakhir termasuk bulan berjalan (WIB). */
export function lastMonths(n: number, now = new Date()) {
  const { year, month } = currentMonth(now);
  return Array.from({ length: n }, (_, i) => {
    const index = year * 12 + (month - 1) - (n - 1 - i);
    return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
  });
}

/**
 * Rekap per bulan tanggal pesanan, KHUSUS ADMIN (memuat profit).
 * `months` angka: n bulan terakhir berturut-turut termasuk bulan kosong (grafik Dashboard).
 * `months` null: hanya bulan yang punya data, urut naik (Rekap Keuangan, § 0.2 no. 10).
 */
export async function monthlyRecap(months: number | null, now = new Date()): Promise<MonthlyRow[]> {
  const groups = await activeGroupsWithCost();
  const grouped = new Map<string, ActiveGroupWithCost[]>();
  for (const group of groups) {
    const key = group.tanggal.slice(0, 7);
    grouped.set(key, [...(grouped.get(key) ?? []), group]);
  }
  const keys = months ? lastMonths(months, now) : [...grouped.keys()].sort();

  return keys.map((bulan) => {
    const rows = grouped.get(bulan) ?? [];
    return {
      bulan,
      label: monthLabelShort(bulan),
      jumlah: rows.reduce((n, g) => n + g.jumlah, 0),
      omset: sumOf(rows, (g) => g.totalTagihan),
      modalYuan: round2(sumOf(rows, (g) => g.totalModalYuan)),
      modalIdr: round2(sumOf(rows, (g) => g.modalIdr)),
      ongkir: sumOf(rows, (g) => g.totalOngkir),
      profit: round2(sumOf(rows, (g) => g.profit)),
    };
  });
}

/**
 * Uang masuk per bulan tanggal pesanan untuk n bulan terakhir termasuk bulan kosong (sparkline panel ringkasan,
 * SPEC § 11.14). Aman untuk tim: tanpa kurs, ongkir, maupun profit.
 */
export async function monthlyPendapatan(months: number, now = new Date()) {
  const groups = await activeGroups();
  return lastMonths(months, now).map((bulan) => ({
    bulan,
    label: monthLabelShort(bulan),
    pendapatan: sumOf(
      groups.filter((g) => g.tanggal.startsWith(`${bulan}-`)),
      uangMasuk,
    ),
  }));
}

/** Pelanggan yang dibuat pada bulan berjalan WIB (panel ringkasan: "{n} baru bulan ini"). */
export function pelangganBaruBulanIni(now = new Date()) {
  const { year, month } = currentMonth(now);
  // Awal bulan WIB = 00.00 WIB = 17.00 UTC hari sebelumnya.
  const awal = new Date(Date.UTC(year, month - 1, 1) - 7 * 3600_000);
  const akhir = new Date(Date.UTC(year, month, 1) - 7 * 3600_000);
  return prisma.customer.count({ where: { createdAt: { gte: awal, lt: akhir } } });
}

/** Jumlah semua pesanan per kelima status bayar (donut). */
export async function statusBayarCounts() {
  const rows = await prisma.order.groupBy({ by: ["statusBayar"], where: NOT_DELETED, _count: { _all: true } });
  const counts = Object.fromEntries(STATUS_BAYAR_KODE.map((kode) => [kode, 0])) as Record<StatusBayar, number>;
  for (const row of rows) counts[row.statusBayar] = row._count._all;
  return counts;
}

/**
 * Jumlah dan total tagihan semua pesanan per kelima status bayar (donut Status Pembayaran, SPEC § 11.14).
 * Total tagihan bukan profit, jadi aman untuk tim.
 */
export async function statusBayarRingkasan() {
  const rows = await prisma.order.groupBy({
    by: ["statusBayar"],
    where: NOT_DELETED,
    _count: { _all: true },
    _sum: { totalTagihan: true },
  });
  return STATUS_BAYAR_KODE.map((kode) => {
    const row = rows.find((r) => r.statusBayar === kode);
    return { kode, jumlah: row?._count._all ?? 0, tagihan: dec(row?._sum.totalTagihan) };
  });
}

/** 5 pesanan terbaru berdasarkan id. Kolom aman untuk tim (tanpa profit). */
export function latestOrders(limit = 5) {
  return prisma.order.findMany({ where: NOT_DELETED, select: ORDER_ROW_SELECT, orderBy: { id: "desc" }, take: limit });
}
