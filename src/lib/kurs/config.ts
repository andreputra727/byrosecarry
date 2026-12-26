// Aturan kurs CNY → IDR (SPEC § 7.1). Aman dipakai di browser: tidak ada rahasia di sini.

/** Batas wajar Rp per ¥1. Angka di luar rentang ini dianggap data rusak dan ditolak. */
export const KURS_MIN = 500;
export const KURS_MAX = 10000;

/** Batas waktu per API. */
export const KURS_TIMEOUT_MS = 5000;

/** Dicoba berurutan. Bila semua gagal: Mode Fallback, kurs terakhir di database tetap dipakai. */
export const KURS_PROVIDERS = [
  { name: "open.er-api.com", url: "https://open.er-api.com/v6/latest/CNY" },
  {
    name: "currency-api",
    url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/cny.json",
  },
] as const;

export type KursSource = "api" | "manual";

/** Kurs untuk kerangka halaman. Angka berupa teks 4 desimal agar aman dikirim ke browser. */
export type KursView = {
  rate: string | null;
  source: KursSource | null;
  /** "Manual, 11/11 14:05" atau "API, 11/11 14:00" */
  asal: string | null;
  fallback: boolean;
};
