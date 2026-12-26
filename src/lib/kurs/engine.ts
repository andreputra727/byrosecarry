// Mesin kurs CNY → IDR (SPEC § 7.1), padanan ExchangeRateService di Laravel.
//
// - fetchKurs(): ambil dari API, dicoba berurutan. Berhasil: simpan baris baru.
//   Semua gagal: tandai Mode Fallback, kurs terakhir di database tetap dipakai.
// - currentKurs(): kurs yang berlaku dan status fallback. Bila kurs sudah basi, coba ambil ulang
//   (paling sering sekali per KURS_RETRY_MINUTES), jadi tetap jalan walau scheduler mati.
// - setManualKurs(): admin mengisi kurs manual. Pemeriksaan role ada di server action.
//
// Tidak memakai "server-only" karena juga dijalankan skrip kurs:fetch dan scheduler.
import Decimal from "decimal.js";
import { cacheForever, cacheForget, cacheHas, cachePut } from "@/lib/cache-store";
import { prisma } from "@/lib/db";
import { isNumeric } from "@/lib/validation/kurs";
import { KURS_MAX, KURS_MIN, KURS_PROVIDERS, KURS_TIMEOUT_MS, type KursSource, type KursView } from "./config";

export const FALLBACK_KEY = "kurs:fallback";
export const ATTEMPT_LOCK_KEY = "kurs:attempt-lock";

const minutesFromEnv = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};
const staleMinutes = () => minutesFromEnv("KURS_STALE_MINUTES", 60);
const retryMinutes = () => minutesFromEnv("KURS_RETRY_MINUTES", 10);

export type KursRow = {
  id: bigint;
  rate: Decimal;
  source: KursSource;
  provider: string | null;
  fetchedAt: Date;
};

export type KursState = {
  rate: Decimal | null;
  source: KursSource | null;
  provider: string | null;
  fetchedAt: Date | null;
  fallback: boolean;
};

export const isSane = (rate: Decimal.Value) => new Decimal(rate).gte(KURS_MIN) && new Decimal(rate).lte(KURS_MAX);

/** Kurs yang berlaku = baris dengan fetched_at paling baru, lalu id paling baru. */
async function latestRate(): Promise<KursRow | null> {
  const row = await prisma.exchangeRate.findFirst({
    orderBy: [{ fetchedAt: "desc" }, { id: "desc" }],
    select: { id: true, rate: true, source: true, provider: true, fetchedAt: true },
  });
  return row ? { ...row, rate: new Decimal(row.rate.toString()) } : null;
}

const isStale = (latest: KursRow | null) =>
  latest === null || latest.fetchedAt.getTime() < Date.now() - staleMinutes() * 60_000;

async function fetchFrom(provider: (typeof KURS_PROVIDERS)[number]): Promise<Decimal | null> {
  const response = await fetch(provider.url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(KURS_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const json = (await response.json()) as Record<string, unknown> | null;

  let value: unknown = null;
  if (provider.name === "open.er-api.com") {
    value = json?.result === "success" ? (json.rates as Record<string, unknown> | undefined)?.IDR : null;
  } else if (provider.name === "currency-api") {
    value = (json?.cny as Record<string, unknown> | undefined)?.idr;
  }

  return isNumeric(value) ? new Decimal(String(value).trim()).toDecimalPlaces(4, Decimal.ROUND_HALF_UP) : null;
}

/** @returns baris baru bila berhasil, null bila semua API gagal. */
export async function fetchKurs(): Promise<KursRow | null> {
  await cachePut(ATTEMPT_LOCK_KEY, "1", retryMinutes() * 60);

  for (const provider of KURS_PROVIDERS) {
    let rate: Decimal | null;
    try {
      rate = await fetchFrom(provider);
    } catch (error) {
      console.warn(`Kurs: gagal mengambil dari ${provider.name}: ${error instanceof Error ? error.message : error}`);
      continue;
    }

    if (rate === null || !isSane(rate)) {
      console.warn(`Kurs: data tidak valid dari ${provider.name}`, { rate: rate?.toString() ?? null });
      continue;
    }

    await cacheForget(FALLBACK_KEY);
    const row = await prisma.exchangeRate.create({
      data: { rate: rate.toFixed(4), source: "api", provider: provider.name, fetchedAt: new Date() },
      select: { id: true, rate: true, source: true, provider: true, fetchedAt: true },
    });
    return { ...row, rate: new Decimal(row.rate.toString()) };
  }

  await cacheForever(FALLBACK_KEY, "1");
  return null;
}

export async function currentKurs({ refreshIfStale = true } = {}): Promise<KursState> {
  let latest = await latestRate();

  if (refreshIfStale && isStale(latest) && !(await cacheHas(ATTEMPT_LOCK_KEY))) {
    latest = (await fetchKurs()) ?? latest;
  }

  return {
    rate: latest?.rate ?? null,
    source: latest?.source ?? null,
    provider: latest?.provider ?? null,
    fetchedAt: latest?.fetchedAt ?? null,
    fallback: await cacheHas(FALLBACK_KEY),
  };
}

export async function setManualKurs(rate: Decimal.Value, adminId: number) {
  await cacheForget(FALLBACK_KEY);
  return prisma.exchangeRate.create({
    data: {
      rate: new Decimal(rate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4),
      source: "manual",
      provider: null,
      createdBy: adminId,
      fetchedAt: new Date(),
    },
  });
}

const WIB = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jakarta",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Waktu WIB "d/m H:i" seperti Laravel: 11/11 14:05 */
export function formatKursTime(date: Date) {
  const part = Object.fromEntries(WIB.formatToParts(date).map((item) => [item.type, item.value]));
  return `${part.day}/${part.month} ${part.hour}:${part.minute}`;
}

export function toKursView(state: KursState): KursView {
  return {
    rate: state.rate?.toFixed(4) ?? null,
    source: state.source,
    asal: state.fetchedAt ? `${state.source === "manual" ? "Manual" : "API"}, ${formatKursTime(state.fetchedAt)}` : null,
    fallback: state.fallback,
  };
}
