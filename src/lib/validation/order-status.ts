import Decimal from "decimal.js";
import { z } from "zod";
import {
  STATUS_KIRIM_BUTUH_LUNAS,
  type StatusBayar,
  type StatusKirim,
  isStatusBayar,
  isStatusKirim,
} from "@/lib/order/status";

// Popup Bayar dan Status Kirim (SPEC § 3.6, § 2.7). Pesan sama dengan Laravel (§ 8.5).

export type FieldErrors = Record<string, string[]>;

/** TrimStrings + ConvertEmptyStringsToNull. Nilai bukan teks/angka dibiarkan apa adanya (ditolak aturan berikutnya). */
function clean(value: unknown) {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return value ?? null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** is_numeric PHP untuk teks yang sudah di-trim. */
const isNumeric = (value: string) => /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(value);

export type PaymentInput = { status_bayar: StatusBayar; nominal_dp: Decimal | null };

export function validatePayment(
  raw: { status_bayar?: unknown; nominal_dp?: unknown },
  order: { totalTagihan: Decimal.Value; statusKirim: StatusKirim },
): { ok: true; data: PaymentInput } | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const status = clean(raw.status_bayar);
  const nominal = clean(raw.nominal_dp);

  if (status === null) errors.status_bayar = ["Status bayar wajib diisi."];
  else if (!isStatusBayar(status)) errors.status_bayar = ["Status bayar yang dipilih tidak valid."];

  if (nominal === null) {
    if (status === "DP") errors.nominal_dp = ["Nominal DP wajib diisi."];
  } else if (typeof nominal !== "string" || !isNumeric(nominal)) {
    errors.nominal_dp = ["Nominal DP harus berupa angka."];
  } else if (new Decimal(nominal).lte(0)) {
    errors.nominal_dp = ["Nominal DP harus lebih dari 0."];
  } else if (new Decimal(nominal).gte(order.totalTagihan)) {
    errors.nominal_dp = ["Nominal DP harus lebih kecil dari total tagihan. Jika sudah dibayar penuh, pilih Lunas."];
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  const statusBayar = status as StatusBayar;

  // Pesanan yang sudah dikirim ke kurir lokal atau selesai tidak boleh kembali ke Belum Lunas atau DP.
  if (STATUS_KIRIM_BUTUH_LUNAS.includes(order.statusKirim) && (statusBayar === "BELUM_LUNAS" || statusBayar === "DP")) {
    return {
      ok: false,
      errors: {
        status_bayar: [
          "Pesanan sudah dikirim ke kurir lokal/selesai, status bayar tidak bisa dikembalikan ke Belum Lunas atau DP.",
        ],
      },
    };
  }

  return {
    ok: true,
    data: {
      status_bayar: statusBayar,
      // nominal_dp hanya tersimpan saat DP; status lain mengosongkannya.
      nominal_dp:
        statusBayar === "DP" ? new Decimal(nominal as string).toDecimalPlaces(2, Decimal.ROUND_HALF_UP) : null,
    },
  };
}

export type ShippingInput = { status_kirim: StatusKirim; resi_lokal?: string | null; catatan?: string | null };

const length = (text: string) => [...text].length;

export function validateShipping(
  raw: { status_kirim?: unknown; resi_lokal?: unknown; catatan?: unknown },
  order: { statusBayar: StatusBayar },
): { ok: true; data: ShippingInput } | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const status = clean(raw.status_kirim);
  const resi = clean(raw.resi_lokal);
  const catatan = clean(raw.catatan);

  if (status === null) errors.status_kirim = ["Status kirim wajib diisi."];
  else if (!isStatusKirim(status)) errors.status_kirim = ["Status kirim yang dipilih tidak valid."];

  if (resi !== null && typeof resi !== "string") errors.resi_lokal = ["Resi lokal harus berupa string."];
  else if (resi !== null && length(resi) > 100) errors.resi_lokal = ["Resi lokal tidak boleh lebih dari 100 karakter."];

  if (catatan !== null && typeof catatan !== "string") errors.catatan = ["Catatan harus berupa string."];
  else if (catatan !== null && length(catatan) > 2000)
    errors.catatan = ["Catatan tidak boleh lebih dari 2000 karakter."];

  if (Object.keys(errors).length) return { ok: false, errors };
  const statusKirim = status as StatusKirim;

  // Hanya pesanan Lunas yang boleh dikirim ke kurir lokal atau selesai.
  if (STATUS_KIRIM_BUTUH_LUNAS.includes(statusKirim) && order.statusBayar !== "LUNAS") {
    return {
      ok: false,
      errors: {
        status_kirim: ["Pesanan belum lunas. Tahan pengiriman dan kirim tagihan pelunasan via WhatsApp dulu."],
      },
    };
  }

  // Seperti validated() Laravel: kolom yang tidak dikirim tidak ikut diubah.
  const data: ShippingInput = { status_kirim: statusKirim };
  if ("resi_lokal" in raw) data.resi_lokal = resi as string | null;
  if ("catatan" in raw) data.catatan = catatan as string | null;
  return { ok: true, data };
}

/**
 * Skema Zod untuk server action popup Bayar dan Status Kirim. Hanya kolom yang dikenal yang dibaca; kolom lain
 * (mis. `total_tagihan`, `created_by`) dibuang, dan input yang bukan objek dianggap kosong. Aturannya
 * validatePayment/validateShipping di atas, jadi pesan dan urutannya sama dengan Laravel.
 */
const fromRules =
  <S extends z.ZodObject, T>(shape: S, check: (raw: z.infer<S>) => { ok: true; data: T } | { ok: false; errors: FieldErrors }) =>
    shape.catch({} as z.infer<S>).transform((raw, context): T => {
      const result = check(raw);
      if (result.ok) return result.data;
      for (const [path, messages] of Object.entries(result.errors)) {
        for (const message of messages) context.addIssue({ code: "custom", path: [path], message });
      }
      return z.NEVER;
    });

export const paymentSchema = (order: { totalTagihan: Decimal.Value; statusKirim: StatusKirim }) =>
  fromRules(z.object({ status_bayar: z.unknown().optional(), nominal_dp: z.unknown().optional() }), (raw) =>
    validatePayment(raw, order),
  );

export const shippingSchema = (order: { statusBayar: StatusBayar }) =>
  fromRules(
    z.object({ status_kirim: z.unknown().optional(), resi_lokal: z.unknown().optional(), catatan: z.unknown().optional() }),
    (raw) => validateShipping(raw, order),
  );

/** Pesan Zod dikelompokkan per kolom, urutan sama dengan urutan aturan. */
export function errorsOf(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) (errors[issue.path.join(".")] ??= []).push(issue.message);
  return errors;
}
