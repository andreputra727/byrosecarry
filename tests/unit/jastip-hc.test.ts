import { describe, expect, it } from "vitest";
import { formatBerat } from "@/lib/format";
import { type HcRateEntry, resolveHcRateForDate } from "@/lib/hc/config";
import { calcJastipOrder } from "@/lib/order/calc";
import { buildPayload, emptyForm, formErrors, orderTotals, restoreDraft, serializeDraft } from "@/lib/order/form";
import { parseBeratText, parseHcRateText } from "@/lib/order/parse";
import { validateOrderPayload } from "@/lib/validation/order";
import { orderWaText } from "@/lib/whatsapp-message";

describe("Tarif Fee HC berdasarkan tanggal pesanan", () => {
  const history: HcRateEntry[] = [
    { id: "2", ratePerKg: "40000", effectiveFrom: "2027-01-01" },
    { id: "1", ratePerKg: "35000", effectiveFrom: "2026-12-01" },
  ];

  it("memakai tarif Desember (Rp 35.000) untuk tanggal Desember meski tarif Januari sudah Rp 40.000", () => {
    expect(resolveHcRateForDate(history, "2026-12-15")).toBe("35000");
    expect(resolveHcRateForDate(history, "2026-12-31")).toBe("35000");
  });

  it("memakai tarif Januari (Rp 40.000) mulai 1 Januari 2027", () => {
    expect(resolveHcRateForDate(history, "2027-01-01")).toBe("40000");
    expect(resolveHcRateForDate(history, "2027-02-10")).toBe("40000");
  });

  it("jatuh ke tarif paling lama jika tanggal lebih awal dari semua riwayat", () => {
    expect(resolveHcRateForDate(history, "2026-11-01")).toBe("35000");
  });

  it("jatuh ke bawaan Rp 35.000 bila riwayat kosong", () => {
    expect(resolveHcRateForDate([], "2026-12-26")).toBe("35000");
  });
});

describe("Perhitungan & parsing mode Rincian Jastip", () => {
  it("membaca berat dan tarif format Indonesia", () => {
    expect(parseBeratText("8,5")).toBe("8.5");
    expect(parseBeratText("8,5 kg")).toBe("8.5");
    expect(parseBeratText("10")).toBe("10");
    expect(parseHcRateText("35.000")).toBe("35000");
    expect(parseHcRateText("Rp 40.000")).toBe("40000");
    expect(formatBerat("8.50")).toBe("8,5 kg");
    expect(formatBerat("10.00")).toBe("10 kg");
  });

  it("menghitung biaya HC dan total tagihan dengan Decimal tanpa error float", () => {
    // 1.250 Yuan × Rp 2.200 = Rp 2.750.000; 8,5 kg × Rp 35.000 = Rp 297.500; Total = Rp 3.047.500
    const res = calcJastipOrder({ total_harga_yuan: "1250", berat_kg: "8.5", hc_rate_per_kg: "35000" }, "2200");
    expect(res.totalModalYuan.toFixed(2)).toBe("1250.00");
    expect(res.hargaBarangIdr.toFixed(0)).toBe("2750000");
    expect(res.biayaHcIdr.toFixed(0)).toBe("297500");
    expect(res.totalTagihan.toFixed(0)).toBe("3047500");
  });

  it("memvalidasi payload server mode JASTIP tanpa memerlukan items", () => {
    const ok = validateOrderPayload({
      tipe_pesanan: "JASTIP",
      kurs: 2200,
      tanggal: "2026-12-26",
      nama: "Siti",
      whatsapp: "081234567890",
      jastip_qty: 25,
      jastip_harga_yuan: 1250,
      jastip_berat_kg: 8.5,
      hc_rate_per_kg: 35000,
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.data.tipePesanan).toBe("JASTIP");
      expect(ok.data.jastip?.qty).toBe(25);
      expect(ok.data.jastip?.berat_kg.toString()).toBe("8.5");
      expect(ok.data.jastip?.hc_rate_per_kg?.toString()).toBe("35000");
    }

    const bad = validateOrderPayload({
      tipe_pesanan: "JASTIP",
      kurs: 2200,
      tanggal: "2026-12-26",
      nama: "Siti",
      whatsapp: "081234567890",
      jastip_qty: 0,
      jastip_harga_yuan: 0,
      jastip_berat_kg: 0,
    });
    expect(bad.ok).toBe(false);
  });

  it("form browser, total, payload, dan draf mendukung mode JASTIP", () => {
    const form = emptyForm("35000");
    form.tipePesanan = "JASTIP";
    form.customer.nama = "Budi";
    form.customer.whatsapp = "081234567890";
    form.jastip = { qty: "25", total_harga_yuan: "1.250,00", berat_kg: "8,5", hc_rate_per_kg: "35.000" };

    expect(formErrors(form, "2200")).toEqual({});
    const tot = orderTotals(form, "2200");
    expect(tot.biayaHcIdr.toFixed(0)).toBe("297500");
    expect(tot.totalTagihan.toFixed(0)).toBe("3047500");

    const payload = buildPayload(form, "2200");
    expect(payload.tipe_pesanan).toBe("JASTIP");
    expect(payload.jastip_qty).toBe(25);
    expect(payload.jastip_berat_kg).toBe(8.5);
    expect(payload.hc_rate_per_kg).toBe(35000);

    const restored = restoreDraft(serializeDraft(form));
    expect(restored?.tipePesanan).toBe("JASTIP");
    expect(restored?.jastip.qty).toBe("25");
    expect(restored?.jastip.berat_kg).toBe("8,5");
  });

  it("pesan WhatsApp menampilkan ringkasan jastip", () => {
    const text = orderWaText(
      {
        kode: "JST-CN-0001",
        tipePesanan: "JASTIP",
        jastipQty: 25,
        jastipBeratKg: "8.50",
        hcRateSnapshot: "35000.00",
        biayaHcIdr: "297500.00",
        statusBayar: "BELUM_LUNAS",
        totalTagihan: "3047500.00",
        nominalDp: null,
        customer: { nama: "Siti", whatsapp: "081234567890" },
        items: [],
      },
      "https://contoh.test/invoice/abc",
    );
    expect(text).toContain("Ringkasan Jastip:");
    expect(text).toContain("25 pcs");
    expect(text).toContain("8,5 kg");
    expect(text).toContain("Rp 35.000/kg");
    expect(text).toContain("Rp 297.500");
  });
});
