import Decimal from "decimal.js";
import { z } from "zod";
import { isNumeric } from "@/lib/validation/kurs";

// Aturan validasi gaya Laravel untuk form Katalog dan Kunjungan Pabrik (SPEC § 3.6).
// Tiap kolom memakai aturan berurutan; hanya pesan aturan pertama yang gagal yang dipakai (seperti @error di Blade).
// Dipakai di browser (resolver React Hook Form) dan di server action, jadi tidak boleh memakai modul server.

export type FieldErrors = Record<string, string>;
export type Check = (value: string) => string | null;

/** Pesan pertama per kolom dari hasil skema Zod. */
export function fieldErrorsOf(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) errors[issue.path.join(".")] ??= issue.message;
  return errors;
}

/** Id baris dari URL atau argumen server action: bilangan bulat positif (teks atau angka), selain itu ditolak. */
export const recordIdSchema = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^[1-9]\d{0,18}$/))
  .transform((text) => BigInt(text));

/** Nama kolom di pesan, dari `attributes` lang/id/validation.php Laravel. */
const ATTRIBUTES: Record<string, string> = {
  kategori: "kategori",
  judul: "judul",
  supplier: "supplier",
  wechat: "WeChat",
  foto: "foto",
  moq: "MOQ",
  alamat: "alamat",
  catatan: "catatan",
  status_negosiasi: "status negosiasi",
  nama_pabrik: "nama pabrik",
  kategori_industri: "kategori industri",
  tanggal_visit: "tanggal visit",
  pic_user_id: "PIC",
  harga_modal_yuan: "harga modal Yuan",
  harga_jual_idr: "harga jual",
  link_china: "Tautan China",
  hapus_foto: "hapus foto",
};

export const attribute = (key: string) => {
  const name = ATTRIBUTES[key] ?? key.replace(/_/g, " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
};

/** TrimStrings + ConvertEmptyStringsToNull (SPEC § 0.3). Nilai bukan teks dibiarkan, lalu ditolak aturan "string". */
export function clean(value: unknown): unknown {
  if (typeof value !== "string") return value ?? null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

const chars = (value: string) => [...value].length;

export const rule = {
  string: (key: string) => (value: string) => (typeof value === "string" ? null : `${attribute(key)} harus berupa teks.`),
  max: (key: string, max: number) => (value: string) =>
    chars(value) > max ? `${attribute(key)} tidak boleh lebih dari ${max} karakter.` : null,
  numeric: (key: string) => (value: string) => (isNumeric(value) ? null : `${attribute(key)} harus berupa angka.`),
  gt: (key: string, limit: number, message?: string) => (value: string) =>
    new Decimal(value).gt(limit) ? null : (message ?? `${attribute(key)} harus lebih besar dari ${limit}.`),
  min: (key: string, limit: number) => (value: string) =>
    new Decimal(value).gte(limit) ? null : `${attribute(key)} minimal ${limit}.`,
  maxNumber: (key: string, limit: number) => (value: string) =>
    new Decimal(value).lte(limit) ? null : `${attribute(key)} tidak boleh lebih dari ${limit}.`,
  integer: (key: string) => (value: string) => (/^[+-]?\d+$/.test(value) ? null : `${attribute(key)} harus bilangan bulat.`),
  in: (key: string, allowed: readonly string[]) => (value: string) =>
    allowed.includes(value) ? null : `${attribute(key)} yang dipilih tidak valid.`,
};

/**
 * Menjalankan aturan satu kolom. `required` berisi pesan wajib diisi, atau false untuk kolom opsional
 * (kosong dilewati seperti `nullable`). Nilai bukan teks hanya lolos aturan "string" bila memang teks.
 */
export function checkField(
  raw: unknown,
  key: string,
  required: string | false,
  checks: ((value: string) => string | null)[],
): string | null {
  const value = clean(raw);
  if (value === null) return required || null;
  if (typeof value !== "string") return `${attribute(key)} harus berupa teks.`;
  for (const check of checks) {
    const message = check(value);
    if (message) return message;
  }
  return null;
}

/** Aturan `boolean` Laravel: true, false, 1, 0, "1", "0". */
export function isBooleanLike(value: unknown) {
  return [true, false, 1, 0, "1", "0", "true", "false"].includes(value as never);
}

export const truthy = (value: unknown) => value === true || value === 1 || value === "1" || value === "true";

/** Tanggal YYYY-MM-DD yang sah (isian `type="date"`), SPEC § 9.14. */
export function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const WIB_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Hari ini di zona Asia/Jakarta sebagai YYYY-MM-DD (zona waktu aplikasi, SPEC § 0.3). */
export const todayWib = (now = new Date()) => WIB_DATE.format(now);

/** Aturan `url:http,https` Laravel: alamat web lengkap tanpa spasi, skema http atau https. */
export function isHttpUrl(value: string) {
  if (!/^https?:\/\/[^\s/?#]+[^\s]*$/i.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "";
  } catch {
    return false;
  }
}
