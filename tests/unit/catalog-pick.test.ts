import { describe, expect, it } from "vitest";
import {
  type ItemValues,
  barisBerisi,
  buildPayload,
  emptyForm,
  emptyItem,
  formErrors,
  hargaKatalogInput,
  terapkanKatalog,
  totals,
} from "@/lib/order/form";

// Pilih barang dari Katalog di modal Buat/Edit Pesanan (SPEC § 11.8).

const TAS = { judul: "Tas Kulit Wanita", harga_modal_yuan: "125.5" };
const item = (overrides: Partial<ItemValues> = {}): ItemValues => ({ ...emptyItem(), ...overrides });

describe("terapkanKatalog", () => {
  it("baris kosong: nama dan harga Yuan terisi, harga dalam format Indonesia", () => {
    const result = terapkanKatalog([item()], 0, TAS, "isi");
    expect(result).toEqual({
      ok: true,
      index: 0,
      items: [expect.objectContaining({ nama_barang: "Tas Kulit Wanita", harga_yuan: "125,5", qty: "1" })],
    });
  });

  it("timpa baris berisi: qty, fee, dan ongkir yang sudah diisi tetap", () => {
    const filled = item({ nama_barang: "Sepatu", harga_yuan: "80", qty: "3", fee_persen: "10", ongkir_idr: "25.000" });
    expect(barisBerisi(filled)).toBe(true);
    expect(barisBerisi(item())).toBe(false);
    const result = terapkanKatalog([item({ nama_barang: "A", harga_yuan: "1", fee_persen: "0" }), filled], 1, TAS, "isi");
    if (!result.ok) throw new Error(result.error);
    expect(result.items[0].nama_barang).toBe("A");
    expect(result.items[1]).toMatchObject({
      nama_barang: "Tas Kulit Wanita",
      harga_yuan: "125,5",
      qty: "3",
      fee_persen: "10",
      ongkir_idr: "25.000",
    });
  });

  it("tambah sebagai baris baru: baris lama tidak berubah, baris baru di akhir dengan qty 1", () => {
    const filled = item({ nama_barang: "Sepatu", harga_yuan: "80", fee_persen: "0" });
    const result = terapkanKatalog([filled], 0, TAS, "baru");
    if (!result.ok) throw new Error(result.error);
    expect(result.index).toBe(1);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toBe(filled);
    expect(result.items[1]).toMatchObject({ nama_barang: "Tas Kulit Wanita", harga_yuan: "125,5", qty: "1", fee_persen: "" });
  });

  it("batas 50 barang tetap berlaku untuk baris baru; mengisi baris yang ada tetap boleh", () => {
    const full = Array.from({ length: 50 }, () => item({ nama_barang: "X", harga_yuan: "1", fee_persen: "0" }));
    expect(terapkanKatalog(full, 0, TAS, "baru")).toEqual({
      ok: false,
      error: "Maksimal 50 barang per pesanan. Buat pesanan baru untuk barang berikutnya.",
    });
    expect(terapkanKatalog(full, 49, TAS, "isi").ok).toBe(true);
  });

  it("nilai disalin: mengubah objek katalog setelahnya tidak mengubah isian", () => {
    const pick = { ...TAS };
    const result = terapkanKatalog([item()], 0, pick, "isi");
    pick.judul = "Diubah di katalog";
    pick.harga_modal_yuan = "999";
    if (!result.ok) throw new Error(result.error);
    expect(result.items[0]).toMatchObject({ nama_barang: "Tas Kulit Wanita", harga_yuan: "125,5" });
  });

  it("judul dipotong 255 karakter; validasi dan hitungan modal tetap sama", () => {
    const result = terapkanKatalog([item({ fee_persen: "10" })], 0, { judul: "x".repeat(300), harga_modal_yuan: "1234.56" }, "isi");
    if (!result.ok) throw new Error(result.error);
    expect(result.items[0].nama_barang).toHaveLength(255);
    expect(result.items[0].harga_yuan).toBe("1234,56");
    const values = { ...emptyForm(), customer: { id: null, nama: "Siti", whatsapp: "081234567890", alamat: "" }, items: result.items };
    expect(formErrors(values, "2000")).toEqual({});
    // 1234,56 × 2000 × 1,1 = 2.716.032
    expect(totals(values.items, "2000").totalTagihan.toString()).toBe("2716032");
    expect(buildPayload(values, "2000").items).toEqual([
      { nama_barang: "x".repeat(255), harga_yuan: 1234.56, qty: 1, fee_persen: 10, ongkir_idr: 0 },
    ]);
  });

  it("harga katalog bulat dan desimal terbaca benar", () => {
    expect(hargaKatalogInput("1234")).toBe("1234");
    expect(hargaKatalogInput("12.5")).toBe("12,5");
    expect(hargaKatalogInput("0.75")).toBe("0,75");
  });
});
