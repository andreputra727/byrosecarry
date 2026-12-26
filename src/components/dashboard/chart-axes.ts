// Sumbu grafik Omset & Profit (SPEC § 11.14). Modul murni (tanpa DOM/Chart.js) supaya bisa diuji langsung.
//
// SATU sumbu Rupiah untuk kedua seri: Profit adalah bagian dari Omset, jadi keduanya dibaca dengan skala yang
// sama (dua sumbu berbeda skala membuat profit tampak menyalip omset). Langkahnya angka bulat
// (1, 2, 2,5, 5 × 10ⁿ) dan sedikit: 3–4 angka dari 0 ke atas (0, 1 jt, 2 jt, 3 jt).

export type AxisRange = { min: number; max: number; stepSize: number };

/** Langkah di atas nol: 3 → 3–4 angka (0 + 2 atau 3 langkah). */
export const LANGKAH_SUMBU = 3;

/** Langkah "bulat" terkecil yang ≥ `raw`: 1, 2, 2,5, 5, atau 10 × 10ⁿ. Minimal 1. */
export function niceStep(raw: number) {
  if (!(raw > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const factor = [1, 2, 2.5, 5, 10].find((f) => raw / power <= f + 1e-9) ?? 10;
  return Math.max(1, factor * power);
}

/**
 * Rentang satu sumbu Rupiah. Atasnya kelipatan langkah. Tanpa nilai negatif mulai dari 0; dengan profit negatif,
 * sumbu turun secukupnya (25% lebih dari nilai terendah, minimal ¼ langkah), bukan satu langkah penuh, supaya
 * tidak ada ruang kosong besar di bawah nol. Angka sumbu hanya di kelipatan langkah (lihat `angkaSumbu`).
 */
export function sumbuRupiah(values: number[], steps = LANGKAH_SUMBU): AxisRange {
  const step = niceStep(Math.max(0, ...values.map(Math.abs)) / steps);
  const max = Math.max(1, Math.ceil(Math.max(0, ...values) / step - 1e-9)) * step;
  const terendah = Math.min(0, ...values);
  const min = terendah < 0 ? -Math.max(step / 4, -terendah * 1.25) : 0;
  return { min, max, stepSize: step };
}

/** Angka & garis kisi sumbu: hanya kelipatan langkah di dalam rentang (batas bawah yang tidak bulat tanpa label). */
export function angkaSumbu({ min, max, stepSize }: AxisRange) {
  const out: number[] = [];
  for (let k = Math.ceil(min / stepSize - 1e-9); k * stepSize <= max + 1e-9; k++) out.push(k * stepSize || 0);
  return out;
}

/** Belum ada data sama sekali (semua 0): grafik diganti keadaan kosong, bukan sumbu 0–1. */
export const isEmptySeries = (points: { omset: number; profit: number }[]) =>
  points.every((p) => p.omset === 0 && p.profit === 0);

/** Label sumbu ringkas (§ 2.5), format Indonesia: 1.500.000 → "1,5 jt", 25.000 → "25 rb", 0,5 → "0,5". */
export function singkat(value: number | string) {
  const v = Number(value);
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toLocaleString("id-ID")} jt`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toLocaleString("id-ID")} rb`;
  return v.toLocaleString("id-ID", { maximumFractionDigits: 2 });
}

const SATUAN = [
  [1e9, "M"],
  [1e6, "jt"],
  [1e3, "rb"],
] as const;

/**
 * Rupiah ringkas (legenda/keterangan): 2.812.000 → "Rp 2,8 jt", 610.000 → "Rp 610 rb", 500 → "Rp 500".
 * Paling banyak satu desimal; 999.950 menjadi "Rp 1 jt", bukan "Rp 1.000 rb".
 */
export function ringkasRp(value: number) {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  for (const [size, unit] of SATUAN) {
    const scaled = abs / size;
    const digits = scaled >= 100 ? 0 : 1;
    const rounded = Number(scaled.toFixed(digits));
    if (rounded >= 1) return `${sign}Rp ${rounded.toLocaleString("id-ID", { maximumFractionDigits: digits })} ${unit}`;
  }
  return `${sign}Rp ${Math.round(abs).toLocaleString("id-ID")}`;
}

/** Rupiah penuh untuk tooltip: "Rp 1.234.567". */
export const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString("id-ID")}`;
