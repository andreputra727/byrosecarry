import { describe, expect, it } from "vitest";
import { pageWindow } from "@/components/ui/pagination";
import { formatPersen, formatTanggal, formatTanggalPanjang, formatTanggalPendek } from "@/lib/format";
import { bayarBadge, kirimBadge, sisaTagihan } from "@/lib/order/status";
import { validatePayment, validateShipping } from "@/lib/validation/order-status";

describe("Status dan badge (SPEC § 2.4, § 2.7)", () => {
  it("badge status bayar: DP menampilkan nominal, warna sesuai tabel", () => {
    expect(bayarBadge("DP", "100000.00")).toEqual({ label: "DP Rp 100.000", variant: "caramel" });
    expect(bayarBadge("DP", null)).toEqual({ label: "DP", variant: "caramel" });
    expect(bayarBadge("BELUM_LUNAS", null)).toEqual({ label: "Belum Lunas", variant: "jasmine" });
    expect(bayarBadge("LUNAS", null).variant).toBe("success");
    expect(bayarBadge("DIBATALKAN", null).variant).toBe("neutral");
    expect(bayarBadge("REFUNDED", null)).toEqual({ label: "Refunded", variant: "dark" });
  });

  it("badge status kirim", () => {
    expect(kirimBadge("PENDING_SOURCING")).toEqual({ label: "Menunggu Pembelian", variant: "neutral" });
    expect(kirimBadge("MASUK_KOPER")).toEqual({ label: "Masuk Koper", variant: "berry" });
    expect(kirimBadge("SELESAI")).toEqual({ label: "Selesai", variant: "success" });
  });

  it("sisa tagihan", () => {
    expect(sisaTagihan("DP", "556000", "200000").toFixed(0)).toBe("356000");
    expect(sisaTagihan("DP", "556000", "600000").toFixed(0)).toBe("0");
    expect(sisaTagihan("BELUM_LUNAS", "556000", null).toFixed(0)).toBe("556000");
    for (const s of ["LUNAS", "DIBATALKAN", "REFUNDED"] as const)
      expect(sisaTagihan(s, "556000", null).toFixed(0)).toBe("0");
  });
});

describe("Format tanggal dan fee (SPEC § 2.5)", () => {
  it("tanggal DATE tidak digeser zona waktu", () => {
    const d = new Date("2026-11-07T00:00:00Z");
    expect(formatTanggal(d)).toBe("07/11/2026");
    expect(formatTanggalPendek(d)).toBe("07 Nov 2026");
    expect(formatTanggalPanjang("2026-08-01")).toBe("01 Agustus 2026");
    expect(formatTanggalPendek("2026-05-31")).toBe("31 Mei 2026");
  });

  it("fee tanpa nol di belakang", () => {
    expect(formatPersen("10.00")).toBe("10%");
    expect(formatPersen("7.50")).toBe("7,5%");
    expect(formatPersen("0.00")).toBe("0%");
    expect(formatPersen("100.00")).toBe("100%");
    expect(formatPersen("12.13")).toBe("12,13%");
  });
});

describe("Paginasi seperti Laravel (3 halaman di kiri-kanan)", () => {
  it("sedikit halaman: semua ditampilkan", () => {
    expect(pageWindow(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageWindow(7, 13)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  });

  it("banyak halaman: pemisah ...", () => {
    expect(pageWindow(1, 20)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, "...", 19, 20]);
    expect(pageWindow(10, 20)).toEqual([1, 2, "...", 7, 8, 9, 10, 11, 12, 13, "...", 19, 20]);
    expect(pageWindow(20, 20)).toEqual([1, 2, "...", 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  });
});

describe("Validasi popup (SPEC § 3.6)", () => {
  const order = { totalTagihan: "556000", statusKirim: "PENDING_SOURCING" as const };

  it("nominal DP: trim, angka seperti is_numeric PHP, dibulatkan 2 desimal", () => {
    const ok = validatePayment({ status_bayar: " DP ", nominal_dp: " 1000.555 " }, order);
    expect(ok.ok && ok.data.nominal_dp?.toFixed(2)).toBe("1000.56");
    expect(validatePayment({ status_bayar: "DP", nominal_dp: "1e3" }, order).ok).toBe(true);
    expect(validatePayment({ status_bayar: "DP", nominal_dp: "1.000" }, order).ok).toBe(true);
    expect(validatePayment({ status_bayar: "DP", nominal_dp: "25.000,00" }, order)).toMatchObject({
      ok: false,
      errors: { nominal_dp: ["Nominal DP harus berupa angka."] },
    });
    expect(validatePayment({ status_bayar: "DP", nominal_dp: "-5" }, order)).toMatchObject({
      errors: { nominal_dp: ["Nominal DP harus lebih dari 0."] },
    });
  });

  it("status selain DP mengosongkan nominal", () => {
    const result = validatePayment({ status_bayar: "LUNAS" }, order);
    expect(result).toEqual({ ok: true, data: { status_bayar: "LUNAS", nominal_dp: null } });
  });

  it("status kirim kosong ditolak; resi kosong menjadi null", () => {
    expect(validateShipping({ status_kirim: "" }, { statusBayar: "LUNAS" })).toMatchObject({
      errors: { status_kirim: ["Status kirim wajib diisi."] },
    });
    expect(validateShipping({ status_kirim: "MASUK_KOPER", resi_lokal: "  " }, { statusBayar: "BELUM_LUNAS" })).toEqual(
      {
        ok: true,
        data: { status_kirim: "MASUK_KOPER", resi_lokal: null },
      },
    );
  });
});
