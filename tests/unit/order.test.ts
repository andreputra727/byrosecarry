import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { calcOrder, hargaSatuanIdr } from "@/lib/order/calc";
import {
  type OrderFormValues,
  addPrefill,
  bacaanOngkir,
  bacaanYuan,
  buildPayload,
  emptyForm,
  emptyItem,
  formErrors,
  pesanStatus,
  restoreDraft,
  serializeDraft,
  subtotalItem,
  totals,
} from "@/lib/order/form";
import { normalizeWhatsApp, parseFee, parseOngkir, parseYuan, saring } from "@/lib/order/parse";
import { orderProfit } from "@/lib/order/profit";
import { escapeLike, phoneDigits } from "@/lib/search";

const CONTOH = [
  { nama_barang: "Tas", harga_yuan: 100, qty: 2, fee_persen: 10, ongkir_idr: 15000 },
  { nama_barang: "Sepatu", harga_yuan: 50.5, qty: 1, fee_persen: 0, ongkir_idr: 0 },
];

describe("Rumus pesanan (SPEC § 2.1, § 6.6)", () => {
  it("1. rumus harga, total, modal, ongkir, dan profit sesuai contoh acuan", () => {
    const hasil = calcOrder(CONTOH, 2000);
    expect(hasil.rows[0].hargaSatuanIdr.toNumber()).toBe(220000);
    expect(hasil.rows[0].subtotalIdr.toNumber()).toBe(455000);
    expect(hasil.rows[1].subtotalIdr.toNumber()).toBe(101000);
    expect(hasil.totalTagihan.toNumber()).toBe(556000);
    expect(hasil.totalModalYuan.toFixed(2)).toBe("250.50");
    expect(hasil.totalOngkir.toNumber()).toBe(15000);
    expect(orderProfit(hasil.totalTagihan, hasil.totalModalYuan, 2000, hasil.totalOngkir).toNumber()).toBe(40000);
  });

  it("2. harga satuan dibulatkan ke rupiah penuh", () => {
    const hasil = calcOrder([{ harga_yuan: 12.34, qty: 3, fee_persen: 7.5, ongkir_idr: null }], 2710.0271);
    expect(hasil.rows[0].hargaSatuanIdr.toNumber()).toBe(35950); // 35.949,86… → 35.950
    expect(hasil.totalTagihan.toNumber()).toBe(107850);
  });

  it("kasus ¥100, qty 1, fee 10%, ongkir 10.000, kurs 2.710,03 → Rp 308.103", () => {
    const item = {
      ...emptyItem(),
      nama_barang: "Tas",
      harga_yuan: "100",
      qty: "1",
      fee_persen: "10",
      ongkir_idr: "10.000",
    };
    expect(subtotalItem(item, "2710.0300").toNumber()).toBe(308103);
    expect(totals([item], "2710.0300").totalTagihan.toNumber()).toBe(308103);
  });

  it("§ 9.13: dihitung dengan Decimal tepat, bukan float PHP", () => {
    // Nilai tepat 3.503.725.047,4999959… PHP membulatkan dulu ke 15 digit (…047,50000) lalu menjadi …048.
    expect(new Decimal(494698.79).times(4648.2524).times(1.5237).toFixed(10)).toBe("3503725047.4999959252");
    expect(hargaSatuanIdr(494698.79, 4648.2524, 52.37).toFixed(0)).toBe("3503725047");
    // 0,1 × 3 di float = 0,30000000000000004; di Decimal tepat
    expect(calcOrder([{ harga_yuan: 0.1, qty: 3, fee_persen: 0 }], 1000).totalModalYuan.toFixed(2)).toBe("0.30");
  });

  it("setengah rupiah dibulatkan ke atas, profit negatif menjauhi nol", () => {
    expect(hargaSatuanIdr("0.5", 1, 0).toNumber()).toBe(1);
    expect(orderProfit(0, "0.01", "0.5", 0).toNumber()).toBe(-0.01);
  });
});

describe("Normalisasi WhatsApp (SPEC § 2.8, § 6.6)", () => {
  it.each([
    ["081234567890", "6281234567890"],
    ["0812-3456 7890", "6281234567890"],
    ["+62 812 3456 7890", "6281234567890"],
    ["6281234567890", "6281234567890"],
    ["81234567890", "6281234567890"],
    ["0812345678", "62812345678"],
  ])("3. %s → %s", (input, expected) => {
    expect(normalizeWhatsApp(input)).toBe(expected);
  });

  it.each(["", "08123abc890", "0215551234", "08123", "08123456789012345", "+6591234567"])("4. %s ditolak", (input) => {
    expect(normalizeWhatsApp(input)).toBeNull();
  });
});

describe("parseYuan (SPEC § 9.3, § 9.8 no. 1)", () => {
  it.each([
    ["1.234", 1234],
    ["12.5", 12.5],
    ["12.50", 12.5],
    ["12,5", 12.5],
    ["12,50", 12.5],
    ["1234", 1234],
    ["1234,5", 1234.5],
    ["1234.5", 1234.5],
    ["0,5", 0.5],
    ["0.5", 0.5],
    ["1.234,50", 1234.5],
    ["1.234.567", 1234567],
    ["1.234.567,50", 1234567.5],
    ["¥ 12", 12],
    ["¥12.50", 12.5],
  ])("%s → %s", (input, expected) => {
    expect(parseYuan(input)).toBe(expected);
  });

  it.each(["", "1234.567", "0.500", "1.2345", "1.234.50", "1,234.50", "1,2,3", "12,345"])("%s tidak valid", (input) => {
    expect(parseYuan(input)).toBeNaN();
  });
});

describe("parseOngkir (SPEC § 9.4, § 9.8 no. 5)", () => {
  it.each([
    ["", 0],
    ["25000", 25000],
    ["25.000", 25000],
    ["Rp 25.000", 25000],
    ["Rp 25.000,00", 25000],
    ["25000,00", 25000],
    ["1.000.000", 1000000],
  ])("%s → %s", (input, expected) => {
    expect(parseOngkir(input)).toBe(expected);
  });

  it.each(["25,5", "1.50", "25000.00", "1,234", "-1"])("%s tidak valid", (input) => {
    expect(parseOngkir(input)).toBeNaN();
  });
});

describe("Kolom lain di modal", () => {
  it("§ 9.8 no. 3: Fee 12.125 dari kolom number tetap terbaca 12,125", () => {
    expect(parseFee("12.125")).toBe(12.125);
    const item = { ...emptyItem(), nama_barang: "X", harga_yuan: "100", fee_persen: "12.125" };
    expect(formErrors(withItems([item]), "2000")).toEqual({});
    expect(buildPayload(withItems([item]), "2000").items).toEqual([
      { nama_barang: "X", harga_yuan: 100, qty: 1, fee_persen: 12.125, ongkir_idr: 0 },
    ]);
  });

  it("saringan ketikan: huruf dibuang, Rp 25.000 menjadi 25.000", () => {
    expect(saring("Rp 25.000", "angka")).toBe("25.000");
    expect(saring("12a,5", "angka")).toBe("12,5");
    expect(saring("+62 (812) 34-56.78x", "wa")).toBe("+62 (812) 34-56.78");
  });

  it("bacaan di bawah kolom hanya tampil bila memakai pemisah", () => {
    expect(bacaanYuan("1.234")).toBe("1234");
    expect(bacaanYuan("1234")).toBeNull();
    expect(bacaanOngkir("10.000")).toBe("10000");
    expect(bacaanOngkir("10000")).toBeNull();
  });
});

function withItems(items: OrderFormValues["items"], customer = { nama: "Siti", whatsapp: "081234567890" }) {
  const form = emptyForm();
  return { ...form, tanggal: "2026-11-11", customer: { ...form.customer, ...customer }, items };
}

const validItem = () => ({ ...emptyItem(), nama_barang: "Tas", harga_yuan: "100", fee_persen: "10" });

describe("Kunci tombol Simpan (SPEC § 3.3)", () => {
  it("isian lengkap tidak punya error", () => {
    expect(formErrors(withItems([validItem()]), "2710.0300")).toEqual({});
  });

  it("pesan per kolom sama dengan modal Laravel", () => {
    const bad = { ...emptyItem(), harga_yuan: "1.2345", qty: "0", fee_persen: "150", ongkir_idr: "25,5" };
    expect(formErrors(withItems([bad], { nama: "", whatsapp: "0215551234" }), "2000")).toEqual({
      nama: "Nama pemesan wajib diisi",
      whatsapp: "Format nomor WhatsApp salah. Contoh: 081234567890",
      "items.0.nama_barang": "Wajib diisi",
      "items.0.harga_yuan": "Format harga salah, mis. 1.234 atau 12,5",
      "items.0.qty": "Min. 1, bulat",
      "items.0.fee_persen": "0–100",
      "items.0.ongkir_idr": "Angka saja, mis. 25.000",
    });
  });

  it("kurs kosong, tanggal kosong, dan CRM tanpa pelanggan mengunci tombol", () => {
    expect(formErrors(withItems([validItem()]), null)).toHaveProperty("kurs");
    expect(formErrors({ ...withItems([validItem()]), tanggal: "" }, "2000")).toHaveProperty(
      "tanggal",
      "Tanggal wajib diisi",
    );
    expect(formErrors({ ...withItems([validItem()]), mode: "crm" }, "2000")).toEqual({
      crm: "Pilih pelanggan dari daftar",
    });
  });

  it("batas harga, qty, ongkir, subtotal, dan total sama dengan server", () => {
    const errors = formErrors(
      withItems([{ ...validItem(), harga_yuan: "1.000.001", qty: "10001", ongkir_idr: "100.000.001" }]),
      "2000",
    );
    expect(errors).toMatchObject({
      "items.0.harga_yuan": "Maks. ¥ 1.000.000",
      "items.0.qty": "Maks. 10.000",
      "items.0.ongkir_idr": "Maks. Rp 100.000.000",
    });

    const besar = { ...validItem(), harga_yuan: "1.000.000", qty: "10000", fee_persen: "100" };
    expect(formErrors(withItems([besar]), "2710.03")).toMatchObject({ "items.0.subtotal": "Subtotal terlalu besar" });

    const separuh = { ...validItem(), harga_yuan: "1.000.000", qty: "1500", fee_persen: "100" };
    expect(formErrors(withItems([separuh, separuh]), "2710.03")).toEqual({
      total: "Total melebihi batas Rp 9.999.999.999.999. Pecah menjadi beberapa pesanan.",
    });
  });
});

describe("Draf (SPEC § 3.4, § 9.3, § 9.6)", () => {
  it("draf v2 dipulihkan dan disaring lagi", () => {
    const raw = JSON.stringify({
      v: 2,
      mode: "manual",
      customer: { id: null, nama: "Siti", whatsapp: "0812abc", alamat: "Medan" },
      tanggal: "2026-11-10",
      catatan: "x".repeat(3000),
      items: [{ nama_barang: "Tas", harga_yuan: "12a.5", qty: "2x", fee_persen: "1e2", ongkir_idr: "Rp 10.000" }],
    });
    const draft = restoreDraft(raw)!;
    expect(draft.customer.whatsapp).toBe("0812");
    expect(draft.catatan).toHaveLength(2000);
    expect(draft.items[0]).toMatchObject({ harga_yuan: "12.5", qty: "2", fee_persen: "12", ongkir_idr: "10.000" });
  });

  it("§ 9.8 no. 4: draf v1 dari Laravel tidak dipulihkan", () => {
    const raw = serializeDraft(withItems([validItem()])).replace('"v":2', '"v":1');
    expect(restoreDraft(raw)).toBeNull();
    expect(restoreDraft("{rusak")).toBeNull();
  });

  it("draf kosong tidak disimpan", () => {
    expect(serializeDraft(emptyForm())).toBe("");
  });

  it("Hitung / Pesan mengisi baris kosong, lalu menambah baris baru", () => {
    const first = addPrefill(emptyForm(), { nama_barang: "Tas", harga_yuan: 12.5 });
    expect(first.items).toHaveLength(1);
    expect(first.items[0]).toMatchObject({ nama_barang: "Tas", harga_yuan: "12.5" });
    expect(first.info).toBe("");

    const second = addPrefill({ ...emptyForm(), items: first.items }, { nama_barang: "Sepatu", harga_yuan: 50 });
    expect(second.items).toHaveLength(2);
    expect(second.info).toBe("“Sepatu” ditambahkan ke draf yang sedang dibuat.");
  });

  it("§ 9.8 no. 2: harga katalog berdesimal terbaca benar dan lolos validasi", () => {
    const { items } = addPrefill(emptyForm(), { nama_barang: "Tas", harga_yuan: 1234.5 });
    const values = withItems([{ ...items[0], fee_persen: "0" }]);
    expect(formErrors(values, "2000")).toEqual({});
    expect(buildPayload(values, "2000").items).toMatchObject([{ harga_yuan: 1234.5 }]);
  });

  it("§ 9.8 no. 7: draf penuh menampilkan keterangan § 9.6 dan jumlah barang tetap 50", () => {
    const full = { ...emptyForm(), items: Array.from({ length: 50 }, validItem) };
    const result = addPrefill(full, { nama_barang: "Topi", harga_yuan: 10 });
    expect(result.items).toHaveLength(50);
    expect(result.info).toBe("Draf sudah berisi 50 barang. “Topi” tidak ditambahkan.");
  });
});

describe("Pesan jaringan dan server (SPEC § 3.5, § 8.5)", () => {
  it.each([
    [
      401,
      "Sesi login berakhir. Buka tab baru, login lagi, lalu kembali ke sini dan tekan Simpan (isian tidak hilang).",
    ],
    [
      419,
      "Sesi login berakhir. Buka tab baru, login lagi, lalu kembali ke sini dan tekan Simpan (isian tidak hilang).",
    ],
    [403, "Akun ini tidak punya akses untuk menyimpan pesanan (mungkin dinonaktifkan admin)."],
    [429, "Terlalu banyak permintaan dalam waktu singkat. Tunggu sebentar lalu tekan Simpan lagi."],
    [503, "Server gagal menyimpan (kode 503). Pesanan belum tersimpan; coba lagi atau hubungi admin."],
    [418, "Gagal menyimpan pesanan (kode 418). Coba lagi."],
  ])("kode %s", (status, message) => {
    expect(pesanStatus(status)).toBe(message);
  });
});

describe("Kata kunci pencarian (SPEC § 2.8, § 9.7)", () => {
  it("escapeLike membuat % _ \\ menjadi karakter biasa", () => {
    expect(escapeLike("50%_a\\b")).toBe("50\\%\\_a\\\\b");
  });

  it("nomor telepon dicari tanpa 62/0 di depan", () => {
    expect(phoneDigits("0812")).toBe("812");
    expect(phoneDigits("+62 812-3")).toBe("8123");
    expect(phoneDigits("08")).toBeNull();
    expect(phoneDigits("JST-CN-0002")).toBeNull();
  });
});

it("Decimal tidak kehilangan presisi di batas Rupiah", () => {
  expect(new Decimal("9999999999999").plus(1).toFixed(0)).toBe("10000000000000");
});
