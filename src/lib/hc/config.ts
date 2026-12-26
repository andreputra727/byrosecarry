// Konfigurasi dan helper murni Tarif Fee HC (Rp/kg), dipakai di browser dan server.

export const DEFAULT_HC_RATE = "35000";
export const HC_RATE_MIN = 0;
export const HC_RATE_MAX = 10_000_000;

export type HcRateEntry = {
  id: string;
  ratePerKg: string;
  /** Tanggal mulai berlaku dalam format YYYY-MM-DD. */
  effectiveFrom: string;
};

export type HcRateView = {
  /** Tarif HC yang berlaku saat ini (Rp/kg). */
  currentRate: string;
  /** Tanggal mulai berlaku tarif saat ini, atau null bila memakai nilai bawaan. */
  effectiveFrom: string | null;
  /** Riwayat tarif urut terbaru dulu (effectiveFrom DESC, id DESC). */
  history: HcRateEntry[];
};

/**
 * Cari tarif HC (Rp/kg) yang berlaku pada tanggal pesanan tertentu (YYYY-MM-DD).
 * - Mengambil tarif terbaru dengan effectiveFrom <= tanggal.
 * - Jika tanggal lebih awal dari semua riwayat, memakai riwayat paling lama (atau bawaan Rp 35.000).
 */
export function resolveHcRateForDate(history: HcRateEntry[], tanggal: string): string {
  if (!history.length) return DEFAULT_HC_RATE;
  const target = tanggal.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(target)) {
    const match = history.find((entry) => entry.effectiveFrom <= target);
    if (match) return match.ratePerKg;
    return history[history.length - 1].ratePerKg;
  }
  return history[0].ratePerKg;
}
