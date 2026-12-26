import { describe, expect, it } from "vitest";
import { formatIdr, formatKurs, formatYuan, numberFormat } from "@/lib/format";
import { isNumeric } from "@/lib/validation/kurs";

describe("Format angka seperti number_format PHP (SPEC § 2.5)", () => {
  it.each([
    [2710.0271, "Rp 2.710,03"],
    ["2750.5", "Rp 2.750,50"],
    [2700, "Rp 2.700,00"],
    ["2710.005", "Rp 2.710,01"], // setengah dibulatkan menjauhi nol
    [null, "Rp 0,00"],
  ])("kurs %s → %s", (value, expected) => {
    expect(formatKurs(value)).toBe(expected);
  });

  it("Rupiah tanpa desimal dan Yuan dua desimal", () => {
    expect(formatIdr(1234567)).toBe("Rp 1.234.567");
    expect(formatIdr("1234567.5")).toBe("Rp 1.234.568");
    expect(formatYuan(1234)).toBe("¥ 1.234,00");
  });

  it("angka negatif dan nol", () => {
    expect(numberFormat(-1234.5, 2)).toBe("-1.234,50");
    expect(numberFormat(-0.001, 2)).toBe("0,00");
  });
});

describe("isNumeric seperti is_numeric PHP", () => {
  it.each([2700, "2750", "2750.5", " 2750 ", "2.75e3", ".5"])("%s angka", (value) => {
    expect(isNumeric(value)).toBe(true);
  });

  it.each(["", "abc", "2.750,5", "1e", null, undefined, true, Number.NaN, Number.POSITIVE_INFINITY])(
    "%s bukan angka",
    (value) => {
      expect(isNumeric(value)).toBe(false);
    },
  );
});
