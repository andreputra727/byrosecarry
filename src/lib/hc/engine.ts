import "server-only";
import Decimal from "decimal.js";
import { prisma } from "@/lib/db";
import { ymd } from "@/lib/format";
import { DEFAULT_HC_RATE, type HcRateEntry, type HcRateView } from "./config";

/** Daftar riwayat tarif HC untuk kerangka aplikasi (header + modal buat pesanan). */
export async function getHcRateView(): Promise<HcRateView> {
  const rows = await prisma.hcRate.findMany({
    orderBy: [{ effectiveFrom: "desc" }, { id: "desc" }],
    take: 50,
    select: { id: true, ratePerKg: true, effectiveFrom: true },
  });

  if (rows.length === 0) {
    return { currentRate: DEFAULT_HC_RATE, effectiveFrom: null, history: [] };
  }

  const history: HcRateEntry[] = rows.map((row) => ({
    id: String(row.id),
    ratePerKg: new Decimal(String(row.ratePerKg)).toFixed(),
    effectiveFrom: ymd(row.effectiveFrom),
  }));

  // Tarif aktif saat ini = tarif terbaru yang effectiveFrom <= hari ini (WIB), atau entri terbaru.
  const nowWib = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const active = history.find((entry) => entry.effectiveFrom <= nowWib) ?? history[0];

  return {
    currentRate: active.ratePerKg,
    effectiveFrom: active.effectiveFrom,
    history,
  };
}

/** Tarif HC (Rp/kg) yang berlaku pada tanggal pesanan tertentu di server. */
export async function hcRateForDate(tanggal: string): Promise<Decimal> {
  const date = new Date(`${tanggal}T00:00:00Z`);
  const match = await prisma.hcRate.findFirst({
    where: { effectiveFrom: { lte: date } },
    orderBy: [{ effectiveFrom: "desc" }, { id: "desc" }],
    select: { ratePerKg: true },
  });
  if (match) return new Decimal(String(match.ratePerKg));

  const earliest = await prisma.hcRate.findFirst({
    orderBy: [{ effectiveFrom: "asc" }, { id: "asc" }],
    select: { ratePerKg: true },
  });
  return new Decimal(earliest ? String(earliest.ratePerKg) : DEFAULT_HC_RATE);
}

/** Simpan tarif HC baru mulai tanggal tertentu (khusus admin). Pesanan lama tidak diubah. */
export async function saveHcRate(ratePerKg: string, effectiveFrom: string, userId: number) {
  return prisma.hcRate.create({
    data: {
      ratePerKg: new Decimal(ratePerKg).toFixed(2),
      effectiveFrom: new Date(`${effectiveFrom}T00:00:00Z`),
      createdBy: userId,
    },
    select: { id: true, ratePerKg: true, effectiveFrom: true },
  });
}
