import Decimal from "decimal.js";
import { z } from "zod";
import { isNumeric } from "@/lib/validation/kurs";
import { BATAS, normalizeWhatsApp } from "@/lib/order/parse";

// Validasi server untuk simpan pesanan (SPEC § 3.1), meniru StoreOrderRequest Laravel:
// tiap kolom memakai aturan berurutan dan hanya pesan aturan pertama yang gagal yang dicatat,
// kecuali format WhatsApp yang ditambahkan setelahnya seperti hook after() Laravel.

export type OrderErrors = Record<string, string[]>;

export type OrderInput = {
  kurs: Decimal;
  tanggal: string;
  catatan: string | null;
  customerId: bigint | null;
  nama: string | null;
  whatsapp: string | null; // sudah dinormalisasi bila tanpa customer_id
  alamat: string | null;
  items: {
    nama_barang: string;
    harga_yuan: Decimal;
    qty: number;
    fee_persen: Decimal;
    ongkir_idr: Decimal;
  }[];
};

// Nama kolom di pesan, sama dengan lang/id/validation.php: kunci yang tidak terdaftar ditulis apa adanya
// dengan garis bawah menjadi spasi, huruf pertama besar (perilaku :Attribute Laravel).
const ATTRIBUTES: Record<string, string> = {
  nama: "nama",
  whatsapp: "nomor WhatsApp",
  alamat: "alamat",
  catatan: "catatan",
  tanggal: "tanggal",
};
const attribute = (key: string) => {
  const name = ATTRIBUTES[key] ?? key.replace(/_/g, " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
};

/** TrimStrings + ConvertEmptyStringsToNull Laravel (SPEC § 0.3). */
function normalizeInput(value: unknown): unknown {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }
  if (Array.isArray(value)) return value.map(normalizeInput);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeInput(item)]));
  }
  return value;
}

const filled = (value: unknown) =>
  value !== null && value !== undefined && !(Array.isArray(value) && value.length === 0);
const isInteger = (value: unknown) =>
  (typeof value === "number" && Number.isInteger(value)) || (typeof value === "string" && /^[+-]?\d+$/.test(value));
const chars = (value: string) => [...value].length;

type Check = (value: unknown) => string | null;

/** Aturan berurutan seperti Laravel; pesan pertama yang gagal yang dipakai. Kosong tanpa "required" dilewati. */
function rules(key: string, value: unknown, checks: Check[], nullable = true): string | null {
  if (!filled(value) && nullable) return null;
  for (const check of checks) {
    const message = check(value);
    if (message) return message;
  }
  return null;
}

const required =
  (key: string, message?: string): Check =>
  (value) =>
    filled(value) ? null : (message ?? `${attribute(key)} wajib diisi.`);
const string =
  (key: string): Check =>
  (value) =>
    typeof value === "string" ? null : `${attribute(key)} harus berupa teks.`;
const maxChars =
  (key: string, max: number): Check =>
  (value) =>
    typeof value === "string" && chars(value) > max
      ? `${attribute(key)} tidak boleh lebih dari ${max} karakter.`
      : null;
const numeric =
  (key: string): Check =>
  (value) =>
    isNumeric(value) ? null : `${attribute(key)} harus berupa angka.`;
const integer =
  (key: string, message?: string): Check =>
  (value) =>
    isInteger(value) ? null : (message ?? `${attribute(key)} harus bilangan bulat.`);
const gt =
  (key: string, limit: number, message?: string): Check =>
  (value) =>
    new Decimal(value as Decimal.Value).gt(limit)
      ? null
      : (message ?? `${attribute(key)} harus lebih besar dari ${limit}.`);
const min =
  (key: string, limit: number, message?: string): Check =>
  (value) =>
    new Decimal(value as Decimal.Value).gte(limit) ? null : (message ?? `${attribute(key)} minimal ${limit}.`);
const max =
  (key: string, limit: number, message?: string): Check =>
  (value) =>
    new Decimal(value as Decimal.Value).lte(limit)
      ? null
      : (message ?? `${attribute(key)} tidak boleh lebih dari ${limit}.`);

const isDate = (value: unknown) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const payloadSchema = z.record(z.string(), z.unknown()).superRefine((data, context) => {
  const add = (key: string, message: string | null) => {
    if (message) context.addIssue({ code: "custom", path: key.split("."), message });
  };
  const withCustomer = filled(data.customer_id);

  add("kurs", rules("kurs", data.kurs, [required("kurs"), numeric("kurs"), gt("kurs", 0)], false));
  add(
    "tanggal",
    rules(
      "tanggal",
      data.tanggal,
      [required("tanggal"), (v) => (isDate(v) ? null : "Tanggal bukan tanggal yang valid.")],
      false,
    ),
  );
  add("catatan", rules("catatan", data.catatan, [string("catatan"), maxChars("catatan", BATAS.catatan)]));
  add("customer_id", rules("customer_id", data.customer_id, [integer("customer_id")]));
  add(
    "nama",
    rules(
      "nama",
      data.nama,
      [required("nama", "Nama pemesan wajib diisi."), string("nama"), maxChars("nama", BATAS.teks)],
      withCustomer,
    ),
  );
  add(
    "whatsapp",
    rules(
      "whatsapp",
      data.whatsapp,
      [required("whatsapp", "Nomor WhatsApp wajib diisi."), string("whatsapp"), maxChars("whatsapp", BATAS.wa)],
      withCustomer,
    ),
  );
  add("alamat", rules("alamat", data.alamat, [string("alamat"), maxChars("alamat", BATAS.alamat)]));

  const items = data.items;
  add(
    "items",
    rules(
      "items",
      items,
      [
        required("items", "Minimal 1 barang."),
        (v) => (Array.isArray(v) ? null : "Items harus berupa daftar."),
        (v) => ((v as unknown[]).length > BATAS.item ? `Items tidak boleh lebih dari ${BATAS.item} item.` : null),
      ],
      false,
    ),
  );

  if (Array.isArray(items)) {
    items.forEach((raw, i) => {
      const item = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      const k = (name: string) => `items.${i}.${name}`;
      add(
        k("nama_barang"),
        rules(
          k("nama_barang"),
          item.nama_barang,
          [
            required(k("nama_barang"), "Nama barang wajib diisi."),
            string(k("nama_barang")),
            maxChars(k("nama_barang"), BATAS.teks),
          ],
          false,
        ),
      );
      add(
        k("harga_yuan"),
        rules(
          k("harga_yuan"),
          item.harga_yuan,
          [
            required(k("harga_yuan"), "Harga Yuan wajib diisi."),
            numeric(k("harga_yuan")),
            gt(k("harga_yuan"), 0, "Harga Yuan harus lebih dari 0."),
            max(k("harga_yuan"), BATAS.hargaYuan),
            // Perbaiki di Next.js (§ 9.5): tagihan dan nilai tersimpan memakai angka yang sama.
            (v) =>
              new Decimal(v as Decimal.Value).decimalPlaces() > 2
                ? "Harga Yuan maksimal 2 angka di belakang koma."
                : null,
          ],
          false,
        ),
      );
      add(
        k("qty"),
        rules(
          k("qty"),
          item.qty,
          [
            required(k("qty")),
            integer(k("qty"), "Qty harus bilangan bulat."),
            min(k("qty"), 1, "Qty minimal 1."),
            max(k("qty"), BATAS.qty),
          ],
          false,
        ),
      );
      add(
        k("fee_persen"),
        rules(
          k("fee_persen"),
          item.fee_persen,
          [
            required(k("fee_persen")),
            numeric(k("fee_persen")),
            min(k("fee_persen"), 0, "Fee tidak boleh negatif."),
            max(k("fee_persen"), 100, "Fee maksimal 100%."),
          ],
          false,
        ),
      );
      add(
        k("ongkir_idr"),
        rules(k("ongkir_idr"), item.ongkir_idr, [
          numeric(k("ongkir_idr")),
          min(k("ongkir_idr"), 0, "Ongkir tidak boleh negatif."),
          max(k("ongkir_idr"), BATAS.ongkir),
        ]),
      );
    });
  }

  // Seperti after() Laravel: ditambahkan setelah aturan kolom.
  if (!withCustomer && filled(data.whatsapp) && !normalizeWhatsApp(data.whatsapp)) {
    add("whatsapp", "Format nomor WhatsApp salah. Contoh: 081234567890.");
  }
});

export function validateOrderPayload(
  raw: unknown,
): { ok: true; data: OrderInput } | { ok: false; errors: OrderErrors } {
  const input = normalizeInput(raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<
    string,
    unknown
  >;
  const result = payloadSchema.safeParse(input);
  if (!result.success) {
    const errors: OrderErrors = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join(".");
      (errors[key] ??= []).push(issue.message);
    }
    return { ok: false, errors };
  }

  const withCustomer = filled(input.customer_id);
  const items = input.items as Record<string, unknown>[];
  return {
    ok: true,
    data: {
      kurs: new Decimal(input.kurs as Decimal.Value),
      tanggal: input.tanggal as string,
      catatan: (input.catatan as string | null) ?? null,
      customerId: withCustomer ? BigInt(String(input.customer_id).replace(/^\+/, "")) : null,
      nama: withCustomer ? null : (input.nama as string),
      whatsapp: withCustomer ? null : normalizeWhatsApp(input.whatsapp),
      alamat: withCustomer ? null : ((input.alamat as string | null) ?? null),
      items: items.map((item) => ({
        nama_barang: item.nama_barang as string,
        harga_yuan: new Decimal(item.harga_yuan as Decimal.Value),
        qty: Number(item.qty),
        fee_persen: new Decimal(item.fee_persen as Decimal.Value),
        ongkir_idr: new Decimal((item.ongkir_idr as Decimal.Value | null) ?? 0),
      })),
    },
  };
}
