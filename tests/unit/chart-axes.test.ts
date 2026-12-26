import { describe, expect, it } from "vitest";
import {
  angkaSumbu,
  isEmptySeries,
  niceStep,
  ringkasRp,
  rupiah,
  singkat,
  sumbuRupiah,
} from "@/components/dashboard/chart-axes";

// Sumbu dan label grafik Omset & Profit (SPEC § 11.14): satu sumbu Rupiah untuk kedua seri.

const labelSumbu = angkaSumbu;

describe("sumbu grafik Dashboard", () => {
  it("langkah bagus 1/2/2,5/5 × 10^n, minimal 1", () => {
    expect(niceStep(540_000)).toBe(1_000_000);
    expect(niceStep(140_000)).toBe(200_000);
    expect(niceStep(230_000)).toBe(250_000);
    expect(niceStep(0.3)).toBe(1);
    expect(niceStep(0)).toBe(1);
  });

  it("omset dan profit pada SATU skala: profit tidak pernah tampak lebih tinggi dari omsetnya", () => {
    const r = sumbuRupiah([1_000_000, 1_400_000, 2_812_000, 350_000, 750_000, 610_000]);
    expect([r.min, r.max, r.stepSize]).toEqual([0, 3_000_000, 1_000_000]);
  });

  it("cukup 3–4 angka bulat dari 0 (0, 1 jt, 2 jt, 3 jt), berapa pun besar datanya", () => {
    for (const max of [37, 950, 12_345, 99_999, 100_000, 656_000, 1_112_000, 4_936_000, 27_500_000, 9e9]) {
      const r = sumbuRupiah([max, max / 3, max / 7]);
      expect(r.min).toBe(0);
      expect(labelSumbu(r).length, `maks ${max}`).toBeGreaterThanOrEqual(3);
      expect(labelSumbu(r).length, `maks ${max}`).toBeLessThanOrEqual(4);
      expect(r.max).toBeGreaterThanOrEqual(max);
    }
  });

  it("profit negatif: sumbu turun secukupnya di bawah 0, bukan satu langkah penuh", () => {
    const r = sumbuRupiah([2_700_000, 400_000, 1_400_000, 700_000, -60_000, 300_000]);
    expect(r.stepSize).toBe(1_000_000);
    expect(r.min).toBeLessThanOrEqual(-60_000);
    expect(r.min).toBeGreaterThan(-r.stepSize);
    // Batas bawah yang tidak bulat tidak diberi angka: label tetap 0, 1 jt, 2 jt, 3 jt.
    expect(labelSumbu(r)).toEqual([0, 1_000_000, 2_000_000, 3_000_000]);
    // Rugi besar: angka negatif bulat ikut tampil.
    const besar = sumbuRupiah([1_000_000, -900_000]);
    expect(labelSumbu(besar)[0]).toBeLessThan(0);
  });

  it("semua 0: grafik kosong (keadaan kosong, bukan sumbu 0–1)", () => {
    expect(isEmptySeries([{ omset: 0, profit: 0 }, { omset: 0, profit: 0 }])).toBe(true);
    expect(isEmptySeries([{ omset: 0, profit: 0 }, { omset: 0, profit: -5 }])).toBe(false);
  });

  it("label sumbu format Indonesia (koma desimal, rb/jt)", () => {
    expect(singkat(2_500_000)).toBe("2,5 jt");
    expect(singkat(250_000)).toBe("250 rb");
    expect(singkat(-100_000)).toBe("-100 rb");
    expect(singkat(0.5)).toBe("0,5");
    expect(singkat(0)).toBe("0");
  });

  it("Rupiah ringkas paling banyak satu desimal; tooltip Rupiah penuh", () => {
    expect(ringkasRp(2_812_000)).toBe("Rp 2,8 jt");
    expect(ringkasRp(610_000)).toBe("Rp 610 rb");
    expect(ringkasRp(12_345)).toBe("Rp 12,3 rb");
    expect(ringkasRp(999_950)).toBe("Rp 1 jt"); // bukan "Rp 1.000 rb"
    expect(ringkasRp(1_250_000_000)).toBe("Rp 1,3 M");
    expect(ringkasRp(500)).toBe("Rp 500");
    expect(ringkasRp(0)).toBe("Rp 0");
    expect(ringkasRp(-30_000)).toBe("-Rp 30 rb");
    expect(rupiah(1_234_567.4)).toBe("Rp 1.234.567");
  });
});
