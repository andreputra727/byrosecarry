import Decimal from "decimal.js";

// Format angka seperti number_format PHP: pembulatan setengah menjauhi nol, titik ribuan, koma desimal.
export function numberFormat(value: Decimal.Value | null | undefined, decimals: number) {
  const fixed = new Decimal(value ?? 0).toFixed(decimals, Decimal.ROUND_HALF_UP);
  const negative = fixed.startsWith("-");
  const [whole, fraction] = (negative ? fixed.slice(1) : fixed).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const text = fraction ? `${grouped},${fraction}` : grouped;
  // number_format tidak menulis "-0".
  return negative && /[1-9]/.test(text) ? `-${text}` : text;
}

/** Rp 1.234.567 */
export const formatIdr = (value: Decimal.Value | null | undefined) => `Rp ${numberFormat(value, 0)}`;

/** ¥ 1.234,00 */
export const formatYuan = (value: Decimal.Value | null | undefined) => `¥ ${numberFormat(value, 2)}`;

/** Kurs tampil 2 desimal karena selisih kecil berpengaruh ke total: Rp 2.710,03 */
export const formatKurs = (value: Decimal.Value | null | undefined) => `Rp ${numberFormat(value, 2)}`;

/** Bilangan bulat dengan titik ribuan: 1.234 */
export const formatInt = (value: Decimal.Value) => numberFormat(value, 0);

// Tanggal (SPEC § 2.5). Kolom DATE dibaca sebagai teks YYYY-MM-DD, jadi tidak digeser zona waktu.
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
export const BULAN_PENDEK = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

/** Tanggal kolom DATE sebagai teks YYYY-MM-DD. */
export const ymd = (value: Date | string) =>
  typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);

const parts = (value: Date | string) => ymd(value).split("-");

/** Waktu kolom TIMESTAMP dalam WIB: 12 Nov 2026, 16.05 WIB */
export function formatWaktu(value: Date) {
  const wib = new Date(value.getTime() + 7 * 3600_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${pad(wib.getUTCDate())} ${BULAN_PENDEK[wib.getUTCMonth()]} ${wib.getUTCFullYear()}, ` +
    `${pad(wib.getUTCHours())}.${pad(wib.getUTCMinutes())} WIB`
  );
}

/** 07/11/2026 */
export function formatTanggal(value: Date | string) {
  const [y, m, d] = parts(value);
  return `${d}/${m}/${y}`;
}

/** 07 Nov 2026 */
export function formatTanggalPendek(value: Date | string) {
  const [y, m, d] = parts(value);
  return `${d} ${BULAN_PENDEK[Number(m) - 1]} ${y}`;
}

/** 07 November 2026 */
export function formatTanggalPanjang(value: Date | string) {
  const [y, m, d] = parts(value);
  return `${d} ${BULAN[Number(m) - 1]} ${y}`;
}

/** Persen fee tanpa nol di belakang: 10%, 7,5% */
export function formatPersen(value: Decimal.Value) {
  return `${numberFormat(value, 2).replace(/0+$/, "").replace(/,$/, "")}%`;
}

/** Berat kg tanpa nol di belakang: 8,5 kg, 10 kg */
export function formatBerat(value: Decimal.Value | null | undefined) {
  return `${numberFormat(value, 2).replace(/0+$/, "").replace(/,$/, "")} kg`;
}
