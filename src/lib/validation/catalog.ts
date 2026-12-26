import Decimal from "decimal.js";
import { z } from "zod";
import { type FieldErrors, checkField, isBooleanLike, isDate, isHttpUrl, rule, todayWib } from "./rules";

// Form Katalog dan Kunjungan Pabrik (SPEC § 3.6), pesan sama dengan CatalogItemRequest dan FactoryVisitRequest Laravel.
// Foto diperiksa terpisah di server (src/lib/photo.ts) karena butuh isi file.

export const STATUS_NEGOSIASI = {
  SURVEI: "Survei",
  NEGOSIASI: "Negosiasi",
  DEAL: "Deal",
  TIDAK_LANJUT: "Tidak Lanjut",
} as const;
export type StatusNegosiasi = keyof typeof STATUS_NEGOSIASI;
export const STATUS_NEGOSIASI_KODE = Object.keys(STATUS_NEGOSIASI) as StatusNegosiasi[];

export const statusNegosiasiLabel = (status: string) =>
  STATUS_NEGOSIASI[status as StatusNegosiasi] ?? status;

type Raw = Record<string, unknown>;

function hapusFotoError(raw: Raw) {
  const value = raw.hapus_foto;
  if (value === undefined || value === null || value === "") return null;
  return isBooleanLike(value) ? null : "Hapus foto harus benar atau salah.";
}

function collect(entries: [string, string | null][]): FieldErrors {
  return Object.fromEntries(entries.filter((entry): entry is [string, string] => entry[1] !== null));
}

export function catalogErrors(raw: Raw): FieldErrors {
  return collect([
    ["hapus_foto", hapusFotoError(raw)],
    ["kategori", checkField(raw.kategori, "kategori", "Kategori wajib diisi.", [rule.max("kategori", 100)])],
    ["judul", checkField(raw.judul, "judul", "Judul barang wajib diisi.", [rule.max("judul", 255)])],
    ["supplier", checkField(raw.supplier, "supplier", false, [rule.max("supplier", 255)])],
    ["wechat", checkField(raw.wechat, "wechat", false, [rule.max("wechat", 100)])],
    [
      "harga_modal_yuan",
      checkField(raw.harga_modal_yuan, "harga_modal_yuan", "Harga modal Yuan wajib diisi.", [
        rule.numeric("harga_modal_yuan"),
        rule.gt("harga_modal_yuan", 0, "Harga modal Yuan harus lebih dari 0."),
        rule.maxNumber("harga_modal_yuan", 1_000_000),
      ]),
    ],
    [
      "harga_jual_idr",
      checkField(raw.harga_jual_idr, "harga_jual_idr", false, [
        rule.numeric("harga_jual_idr"),
        rule.min("harga_jual_idr", 0),
        rule.maxNumber("harga_jual_idr", 10_000_000_000),
      ]),
    ],
    [
      "link_china",
      checkField(raw.link_china, "link_china", false, [
        (value) =>
          isHttpUrl(value)
            ? null
            : "Tautan China harus berupa alamat web lengkap (diawali http:// atau https://).",
        rule.max("link_china", 2000),
      ]),
    ],
  ]);
}

export function factoryVisitErrors(raw: Raw, today = todayWib()): FieldErrors {
  return collect([
    ["hapus_foto", hapusFotoError(raw)],
    [
      "kategori_industri",
      checkField(raw.kategori_industri, "kategori_industri", "Kategori industri wajib diisi.", [
        rule.max("kategori_industri", 100),
      ]),
    ],
    [
      "status_negosiasi",
      checkField(raw.status_negosiasi, "status_negosiasi", "Status negosiasi wajib diisi.", [
        rule.in("status_negosiasi", STATUS_NEGOSIASI_KODE),
      ]),
    ],
    [
      "nama_pabrik",
      checkField(raw.nama_pabrik, "nama_pabrik", "Nama pabrik wajib diisi.", [rule.max("nama_pabrik", 255)]),
    ],
    ["wechat", checkField(raw.wechat, "wechat", false, [rule.max("wechat", 100)])],
    [
      "tanggal_visit",
      checkField(raw.tanggal_visit, "tanggal_visit", "Tanggal visit wajib diisi.", [
        (value) => (isDate(value) ? null : "Tanggal visit bukan tanggal yang valid."),
        (value) => (value <= today ? null : "Tanggal visit tidak boleh di masa depan."),
      ]),
    ],
    ["pic_user_id", checkField(raw.pic_user_id, "pic_user_id", false, [rule.integer("pic_user_id")])],
    ["alamat", checkField(raw.alamat, "alamat", false, [rule.max("alamat", 1000)])],
    ["moq", checkField(raw.moq, "moq", false, [rule.max("moq", 100)])],
    ["catatan", checkField(raw.catatan, "catatan", false, [rule.max("catatan", 5000)])],
  ]);
}

/** Skema Zod yang sama untuk resolver form di browser dan untuk server action. */
const schemaFrom = (errorsOf: (raw: Raw) => FieldErrors) =>
  z.record(z.string(), z.unknown()).superRefine((data, context) => {
    for (const [path, message] of Object.entries(errorsOf(data))) {
      context.addIssue({ code: "custom", path: [path], message });
    }
  });

export const catalogSchema = schemaFrom(catalogErrors);
export const factoryVisitSchema = schemaFrom((raw) => factoryVisitErrors(raw));

const text = (value: unknown) => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
};
const money = (value: unknown) => {
  const t = text(value);
  return t === null ? null : new Decimal(t).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
};

/** Kolom katalog yang disimpan, dari isian yang sudah lolos validasi. Uang dibulatkan 2 desimal seperti kolom MySQL. */
export function catalogData(raw: Raw) {
  return {
    kategori: text(raw.kategori) as string,
    judul: text(raw.judul) as string,
    supplier: text(raw.supplier),
    wechat: text(raw.wechat),
    hargaModalYuan: money(raw.harga_modal_yuan) as Decimal,
    hargaJualIdr: money(raw.harga_jual_idr),
    linkChina: text(raw.link_china),
  };
}

export function factoryVisitData(raw: Raw) {
  const pic = text(raw.pic_user_id);
  return {
    kategoriIndustri: text(raw.kategori_industri) as string,
    statusNegosiasi: text(raw.status_negosiasi) as StatusNegosiasi,
    namaPabrik: text(raw.nama_pabrik) as string,
    wechat: text(raw.wechat),
    tanggalVisit: new Date(`${text(raw.tanggal_visit)}T00:00:00Z`),
    picUserId: pic === null ? null : Number(pic),
    alamat: text(raw.alamat),
    moq: text(raw.moq),
    catatan: text(raw.catatan),
  };
}
