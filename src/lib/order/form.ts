import Decimal from "decimal.js";
import { z } from "zod";
import { calcItem } from "./calc";
import { BATAS, normalizeWhatsApp, parseFee, parseOngkirText, parseQty, parseYuanText } from "./parse";

// Isian modal Buat Pesanan di browser: validasi, total, payload, dan draf (SPEC § 3.2–3.4, § 9.3–9.6).

export type ItemValues = {
  nama_barang: string;
  harga_yuan: string;
  qty: string;
  fee_persen: string;
  ongkir_idr: string;
  /** Baris yang baru ditambah: dapat animasi turun 6px. Tidak ikut draf. */
  baru?: boolean;
};

export type CustomerValues = {
  id: number | null;
  nama: string;
  whatsapp: string;
  alamat: string;
};

export type OrderFormValues = {
  mode: "manual" | "crm";
  customer: CustomerValues;
  tanggal: string;
  catatan: string;
  items: ItemValues[];
};

export type Prefill = { nama_barang?: string; harga_yuan?: number | string };

export function today() {
  const d = new Date();
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const emptyCustomer = (): CustomerValues => ({
  id: null,
  nama: "",
  whatsapp: "",
  alamat: "",
});

export const emptyItem = (prefill: Prefill = {}, baru = false): ItemValues => ({
  nama_barang: prefill.nama_barang ?? "",
  harga_yuan: prefill.harga_yuan != null ? String(prefill.harga_yuan) : "",
  qty: "1",
  fee_persen: "",
  ongkir_idr: "",
  baru,
});

export const emptyForm = (): OrderFormValues => ({
  mode: "manual",
  customer: emptyCustomer(),
  tanggal: today(),
  catatan: "",
  items: [emptyItem()],
});

/** Baris barang yang belum diisi sama sekali (boleh diisi barang dari katalog). */
export const itemKosong = (it: ItemValues) =>
  !it.nama_barang.trim() &&
  !it.harga_yuan.trim() &&
  !it.fee_persen.trim() &&
  !it.ongkir_idr.trim() &&
  it.qty.trim() === "1";

/** Ada isian yang belum disimpan? */
export function adaDraf(values: OrderFormValues) {
  const c = values.customer;
  return Boolean(
    c.id ||
    c.nama.trim() ||
    c.whatsapp.trim() ||
    c.alamat.trim() ||
    values.catatan.trim() ||
    values.items.some((it) => !itemKosong(it)),
  );
}

// ---------- Angka per barang ----------

/** Angka yang terbaca dari isian satu barang. null = tidak sah atau kosong. */
export function readItem(it: ItemValues) {
  const yuan = parseYuanText(it.harga_yuan);
  const fee = parseFee(it.fee_persen);
  const qty = parseQty(it.qty);
  const ongkir = parseOngkirText(it.ongkir_idr);
  return {
    yuan: yuan === null ? null : new Decimal(yuan),
    fee: Number.isFinite(fee) ? new Decimal(String(fee)) : null,
    qty: Number.isFinite(qty) ? qty : null,
    ongkir: ongkir === null ? null : new Decimal(ongkir),
  };
}

const ZERO = new Decimal(0);

/** Seperti modal Laravel: 0 selama kurs, harga, atau fee belum sah. */
export function hargaSatuanItem(it: ItemValues, kurs: string | null) {
  const { yuan, fee } = readItem(it);
  if (!kurs || !yuan || !yuan.gt(0) || !fee || fee.lt(0)) return ZERO;
  return calcItem({ harga_yuan: yuan, qty: 1, fee_persen: fee }, kurs).hargaSatuanIdr;
}

export function subtotalItem(it: ItemValues, kurs: string | null) {
  const { qty, ongkir } = readItem(it);
  if (qty === null || qty < 1) return ZERO;
  return hargaSatuanItem(it, kurs)
    .times(qty)
    .plus(ongkir ?? 0);
}

export function totals(items: ItemValues[], kurs: string | null) {
  const totalTagihan = items.reduce((sum, it) => sum.plus(subtotalItem(it, kurs)), ZERO);
  const totalModalYuan = items
    .reduce((sum, it) => {
      const { yuan, qty } = readItem(it);
      return yuan && yuan.gt(0) && qty !== null && qty >= 1 ? sum.plus(yuan.times(qty)) : sum;
    }, ZERO)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return { totalTagihan, totalModalYuan };
}

// ---------- Validasi (tombol Simpan terkunci bila ada error) ----------

const TOTAL_ERROR = "Total melebihi batas Rp 9.999.999.999.999. Pecah menjadi beberapa pesanan.";

function itemIssues(it: ItemValues, kurs: string | null) {
  const e: Partial<Record<"nama_barang" | "harga_yuan" | "qty" | "fee_persen" | "ongkir_idr" | "subtotal", string>> =
    {};
  const { yuan, qty, fee, ongkir } = readItem(it);
  const nama = it.nama_barang.trim();

  if (!nama) e.nama_barang = "Wajib diisi";
  else if ([...nama].length > BATAS.teks) e.nama_barang = `Maks. ${BATAS.teks} karakter`;

  if (it.harga_yuan.trim() === "") e.harga_yuan = "Wajib diisi";
  else if (!yuan) e.harga_yuan = "Format harga salah, mis. 1.234 atau 12,5";
  else if (!yuan.gt(0)) e.harga_yuan = "Harus lebih dari 0";
  else if (yuan.gt(BATAS.hargaYuan)) e.harga_yuan = "Maks. ¥ 1.000.000";

  if (qty === null || !Number.isInteger(qty) || qty < 1) e.qty = "Min. 1, bulat";
  else if (qty > BATAS.qty) e.qty = "Maks. 10.000";

  if (it.fee_persen.trim() === "") e.fee_persen = "Wajib (0 bila tanpa fee)";
  else if (!fee || fee.lt(0) || fee.gt(100)) e.fee_persen = "0–100";

  if (!ongkir) e.ongkir_idr = "Angka saja, mis. 25.000";
  else if (ongkir.gt(BATAS.ongkir)) e.ongkir_idr = "Maks. Rp 100.000.000";

  if (!e.harga_yuan && !e.qty && !e.fee_persen && !e.ongkir_idr && subtotalItem(it, kurs).gt(BATAS.rupiah)) {
    e.subtotal = "Subtotal terlalu besar";
  }
  return e;
}

/** Skema isian modal. Pesan memakai teks pendek di bawah kolom (SPEC § 8.4). */
export const orderFormSchema = (kurs: string | null) =>
  z.custom<OrderFormValues>().superRefine((values, context) => {
    const add = (path: (string | number)[], message: string) => context.addIssue({ code: "custom", path, message });

    if (!kurs) add(["kurs"], "Kurs belum tersedia");
    if (!values.tanggal) add(["tanggal"], "Tanggal wajib diisi");

    if (values.mode === "crm") {
      if (!values.customer.id) add(["crm"], "Pilih pelanggan dari daftar");
    } else {
      if (!values.customer.nama.trim()) add(["nama"], "Nama pemesan wajib diisi");
      if (!values.customer.whatsapp.trim()) add(["whatsapp"], "Nomor WhatsApp wajib diisi");
      else if (!normalizeWhatsApp(values.customer.whatsapp))
        add(["whatsapp"], "Format nomor WhatsApp salah. Contoh: 081234567890");
    }

    if (values.items.length === 0 || values.items.length > BATAS.item) add(["items"], "Jumlah barang tidak sah");
    values.items.forEach((it, i) => {
      for (const [key, message] of Object.entries(itemIssues(it, kurs))) add(["items", i, key], message);
    });

    if (totals(values.items, kurs).totalTagihan.gt(BATAS.rupiah)) add(["total"], TOTAL_ERROR);
  });

/** Semua error isian, dengan kunci seperti "items.0.harga_yuan". Kosong = boleh disimpan. */
export function formErrors(values: OrderFormValues, kurs: string | null): Record<string, string> {
  const result = orderFormSchema(kurs).safeParse(values);
  const errors: Record<string, string> = {};
  if (result.success) return errors;
  for (const issue of result.error.issues) errors[issue.path.join(".")] ??= issue.message;
  return errors;
}

/** Data yang dikirim ke server. Total tidak ikut: server selalu menghitung ulang. */
export function buildPayload(values: OrderFormValues, kurs: string) {
  const payload: Record<string, unknown> = {
    kurs: Number(kurs),
    tanggal: values.tanggal,
    catatan: values.catatan.trim() || null,
    items: values.items.map((it) => {
      const read = readItem(it);
      return {
        nama_barang: it.nama_barang.trim(),
        harga_yuan: read.yuan?.toNumber() ?? null,
        qty: read.qty,
        fee_persen: read.fee?.toNumber() ?? null,
        ongkir_idr: read.ongkir?.toNumber() ?? 0,
      };
    }),
  };
  if (values.mode === "crm") payload.customer_id = values.customer.id;
  else {
    payload.nama = values.customer.nama.trim();
    payload.whatsapp = values.customer.whatsapp;
    payload.alamat = values.customer.alamat.trim() || null;
  }
  return payload;
}

/** Teks kecil di bawah kolom: cara angka terbaca, hanya bila input memakai pemisah (§ 3.2, § 9.3). */
export function bacaanYuan(raw: string) {
  const text = parseYuanText(raw);
  return /[.,]/.test(raw) && text !== null && new Decimal(text).gt(0) ? text : null;
}
export function bacaanOngkir(raw: string) {
  const text = parseOngkirText(raw);
  return /[^\d]/.test(raw.trim()) && text !== null && new Decimal(text).gt(0) ? text : null;
}

// ---------- Draf di localStorage ----------

export const draftKey = (userId: number | string) => `jc-draf-pesanan:${userId}`;

export function serializeDraft(values: OrderFormValues) {
  if (!adaDraf(values)) return "";
  return JSON.stringify({
    v: 2,
    mode: values.mode,
    customer: values.customer,
    tanggal: values.tanggal,
    catatan: values.catatan,
    items: values.items.map(({ nama_barang, harga_yuan, qty, fee_persen, ongkir_idr }) => ({
      nama_barang,
      harga_yuan,
      qty,
      fee_persen,
      ongkir_idr,
    })),
  });
}

/**
 * Draf dari localStorage disaring lagi dengan aturan ketikan dan dipotong sesuai batas, jadi data rusak tidak masuk.
 * Draf v: 1 (Laravel) tidak dipulihkan karena "1.234" di sana artinya berbeda (§ 9.3).
 */
export function restoreDraft(raw: string | null): OrderFormValues | null {
  let d: Record<string, unknown> | null;
  try {
    d = JSON.parse(raw || "null");
  } catch {
    return null;
  }
  if (!d || typeof d !== "object" || d.v !== 2 || !Array.isArray(d.items) || d.items.length === 0) return null;

  const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
  const angka = (v: unknown) => text(v).replace(/[^\d.,]/g, "");
  const customer = (d.customer && typeof d.customer === "object" ? d.customer : {}) as Record<string, unknown>;
  const id = Number(customer.id);
  const tanggal = text(d.tanggal);

  return {
    mode: d.mode === "crm" ? "crm" : "manual",
    customer: {
      id: Number.isInteger(id) && id > 0 ? id : null,
      nama: text(customer.nama).slice(0, BATAS.teks),
      whatsapp: text(customer.whatsapp)
        .replace(/[^\d+\-\s().]/g, "")
        .slice(0, BATAS.wa),
      alamat: text(customer.alamat).slice(0, BATAS.alamat),
    },
    tanggal: /^\d{4}-\d{2}-\d{2}$/.test(tanggal) ? tanggal : today(),
    catatan: text(d.catatan).slice(0, BATAS.catatan),
    items: (d.items as unknown[]).slice(0, BATAS.item).map((raw) => {
      const it = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      return {
        nama_barang: text(it.nama_barang).slice(0, BATAS.teks),
        harga_yuan: angka(it.harga_yuan).slice(0, BATAS.inputYuan),
        qty: text(it.qty).replace(/[^\d]/g, "") || "1",
        fee_persen: text(it.fee_persen).replace(/[^\d.]/g, ""),
        ongkir_idr: angka(it.ongkir_idr).slice(0, BATAS.inputOngkir),
      };
    }),
  };
}

/** Ringkasan di tab draf, mis. "Siti, 2 barang". */
export function ringkasanDraf(values: OrderFormValues) {
  const nama = values.customer.nama.trim() || "Pemesan belum diisi";
  return `${nama}, ${values.items.filter((it) => !itemKosong(it)).length} barang`;
}

/**
 * Hitung / Pesan dari katalog menambahkan barang ke draf (§ 3.4, § 9.6): mengisi baris kosong bila ada,
 * atau menambah baris baru bila masih di bawah 50. Keterangan "ditambahkan" hanya bila barang benar-benar masuk.
 */
export function addPrefill(values: OrderFormValues, prefill: Prefill) {
  const sudahAdaDraf = adaDraf(values);
  const baru = emptyItem(prefill, sudahAdaDraf);
  const items = [...values.items];
  const kosong = items.findIndex(itemKosong);
  const nama = prefill.nama_barang ?? "";
  if (kosong !== -1) items.splice(kosong, 1, baru);
  else if (items.length < BATAS.item) items.push(baru);
  else
    return {
      items,
      info: `Draf sudah berisi 50 barang. “${nama}” tidak ditambahkan.`,
    };
  return {
    items,
    info: items.length > 1 ? `“${nama}” ditambahkan ke draf yang sedang dibuat.` : "",
  };
}

// ---------- Pesan gagal simpan (SPEC § 3.5, § 8.5) ----------

export const PESAN = {
  timeout:
    "Server tidak menjawab dalam 20 detik. Pesanan mungkin sudah atau belum tersimpan: cek tabel Pesanan dulu sebelum menyimpan ulang agar tidak dobel.",
  offline: "Tidak ada koneksi. Isian tetap di sini; sambungkan internet lalu tekan Simpan lagi.",
  unreachable:
    "Tidak bisa menghubungi server. Pastikan server aplikasi dan MySQL (Laragon) menyala, lalu tekan Simpan lagi.",
} as const;

export function pesanStatus(status: number) {
  if (status === 401 || status === 419) {
    return "Sesi login berakhir. Buka tab baru, login lagi, lalu kembali ke sini dan tekan Simpan (isian tidak hilang).";
  }
  if (status === 403) return "Akun ini tidak punya akses untuk menyimpan pesanan (mungkin dinonaktifkan admin).";
  if (status === 429) return "Terlalu banyak permintaan dalam waktu singkat. Tunggu sebentar lalu tekan Simpan lagi.";
  if (status >= 500)
    return `Server gagal menyimpan (kode ${status}). Pesanan belum tersimpan; coba lagi atau hubungi admin.`;
  return `Gagal menyimpan pesanan (kode ${status}). Coba lagi.`;
}

// ---------- Pilih barang dari Katalog (SPEC § 11.8) ----------

/** Barang katalog yang dipakai modal: hanya judul dan harga modal Yuan yang disalin ke pesanan. */
export type CatalogPick = { judul: string; harga_modal_yuan: string };

/** Harga katalog sebagai isian modal, format Indonesia: "12.5" → "12,5", "1234" → "1234". */
export const hargaKatalogInput = (harga: string) => harga.replace(".", ",");

/** Baris yang sudah berisi sesuatu: memilih dari katalog harus minta konfirmasi sebelum menimpa. */
export const barisBerisi = (it: ItemValues) => !itemKosong(it);

/**
 * Terapkan pilihan katalog. Nilai DISALIN (bukan relasi), jadi perubahan katalog nanti tidak mengubah pesanan.
 * - "isi": nama barang dan harga Yuan baris `index` diganti; qty, fee, dan ongkir tetap.
 * - "baru": ditambah sebagai baris baru (qty 1), selama belum 50 barang.
 */
export function terapkanKatalog(
  items: ItemValues[],
  index: number,
  pick: CatalogPick,
  mode: "isi" | "baru",
): { ok: true; items: ItemValues[]; index: number } | { ok: false; error: string } {
  const nama = [...pick.judul].slice(0, BATAS.teks).join("");
  const harga = hargaKatalogInput(pick.harga_modal_yuan).slice(0, BATAS.inputYuan);
  if (mode === "baru") {
    if (items.length >= BATAS.item) {
      return { ok: false, error: "Maksimal 50 barang per pesanan. Buat pesanan baru untuk barang berikutnya." };
    }
    return { ok: true, items: [...items, { ...emptyItem({}, true), nama_barang: nama, harga_yuan: harga }], index: items.length };
  }
  if (!items[index]) return { ok: false, error: "Barang tidak ditemukan." };
  const next = [...items];
  next[index] = { ...items[index], nama_barang: nama, harga_yuan: harga };
  return { ok: true, items: next, index };
}
