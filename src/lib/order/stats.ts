import "server-only";
import Decimal from "decimal.js";
import { prisma } from "@/lib/db";
import { NOT_DELETED } from "./queries";
import { STATUS_BAYAR_AKTIF, sisaTagihan } from "./status";

// Ringkasan Tabel Pesanan dan Daftar Pelanggan (SPEC § 2.3). Tidak memuat profit, aman untuk tim.

const WIB_PARTS = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit" });

/** Bulan berjalan di WIB: { year, month } dengan month 1–12. */
export function currentMonth(now = new Date()) {
  const part = Object.fromEntries(WIB_PARTS.formatToParts(now).map((p) => [p.type, p.value]));
  return { year: Number(part.year), month: Number(part.month) };
}

/** Bulan sebelumnya tanpa melimpah (31 Maret ke Februari). */
export function previousMonth({ year, month }: { year: number; month: number }) {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Rentang kolom DATE (UTC tengah malam, sama seperti cara Prisma membaca kolom DATE). */
function dateRange({ year, month }: { year: number; month: number }) {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    gte: new Date(`${year}-${pad(month)}-01T00:00:00Z`),
    lte: new Date(`${year}-${pad(month)}-${pad(lastDay)}T00:00:00Z`),
  };
}

/** Rentang waktu satu bulan WIB untuk kolom TIMESTAMP. */
function instantRange({ year, month }: { year: number; month: number }) {
  const WIB = 7 * 3600_000;
  return { gte: new Date(Date.UTC(year, month - 1, 1) - WIB), lt: new Date(Date.UTC(year, month, 1) - WIB) };
}

/** Persen perubahan, 1 desimal; null bila pembanding kosong (tren tidak ditampilkan). */
export function trend(sekarang: Decimal.Value, sebelumnya: Decimal.Value) {
  const prev = new Decimal(sebelumnya);
  if (prev.lte(0)) return null;
  return new Decimal(sekarang).minus(prev).div(prev).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toNumber();
}

export async function orderPeriodStats(now = new Date()) {
  const ini = currentMonth(now);
  const lalu = previousMonth(ini);
  const periode = (bulan: typeof ini) =>
    prisma.order.aggregate({
      where: { ...NOT_DELETED, statusBayar: { in: STATUS_BAYAR_AKTIF }, tanggal: dateRange(bulan) },
      _count: { _all: true },
      _sum: { totalTagihan: true },
    });

  const [aggIni, aggLalu, dp, belum] = await Promise.all([
    periode(ini),
    periode(lalu),
    prisma.order.findMany({ where: { ...NOT_DELETED, statusBayar: "DP" }, select: { totalTagihan: true, nominalDp: true } }),
    prisma.order.aggregate({
      where: { ...NOT_DELETED, statusBayar: "BELUM_LUNAS" },
      _count: { _all: true },
      _sum: { totalTagihan: true },
    }),
  ]);

  const tagihanIni = new Decimal(String(aggIni._sum.totalTagihan ?? 0));
  const tagihanLalu = new Decimal(String(aggLalu._sum.totalTagihan ?? 0));

  return {
    bulan: ini,
    jumlahIni: aggIni._count._all,
    jumlahTrend: trend(aggIni._count._all, aggLalu._count._all),
    tagihanIni,
    tagihanTrend: trend(tagihanIni, tagihanLalu),
    dpJumlah: dp.length,
    dpSisa: dp.reduce(
      (sum, o) =>
        sum.plus(sisaTagihan("DP", String(o.totalTagihan), o.nominalDp === null ? null : String(o.nominalDp))),
      new Decimal(0),
    ),
    belumJumlah: belum._count._all,
    belumTotal: new Decimal(String(belum._sum.totalTagihan ?? 0)),
  };
}

export async function customerStats(now = new Date()) {
  const ini = currentMonth(now);
  const [total, baruIni, baruLalu, repeat] = await Promise.all([
    prisma.customer.count(),
    prisma.customer.count({ where: { createdAt: instantRange(ini) } }),
    prisma.customer.count({ where: { createdAt: instantRange(previousMonth(ini)) } }),
    prisma.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) AS n FROM customers c WHERE (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id AND o.deleted_at IS NULL) >= 2`,
  ]);
  return { bulan: ini, total, baruIni, baruTrend: trend(baruIni, baruLalu), repeat: Number(repeat[0].n) };
}

/** Badge Pesanan dan pengingat DP di sidebar serta lonceng (SPEC § 2.3). */
export async function navCounts() {
  const [berjalan, dp] = await Promise.all([
    prisma.order.count({
      where: { ...NOT_DELETED, statusBayar: { in: STATUS_BAYAR_AKTIF }, statusKirim: { not: "SELESAI" } },
    }),
    prisma.order.count({ where: { ...NOT_DELETED, statusBayar: "DP" } }),
  ]);
  return { berjalan, dp };
}

const BULAN = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

/** "November 2026" */
export const monthLabel = ({ year, month }: { year: number; month: number }) => `${BULAN[month - 1]} ${year}`;
