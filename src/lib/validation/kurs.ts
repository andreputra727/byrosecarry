import Decimal from "decimal.js";
import { z } from "zod";
import { KURS_MAX, KURS_MIN } from "@/lib/kurs/config";

/** Kurs tersimpan di kolom decimal(12,4). */
export const KURS_DECIMALS = 4;

// Seperti is_numeric PHP: "2750", "2750.5", " 2750 ", "2.75e3". Bukan "2.750,5" atau "abc".
const NUMERIC = /^\s*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?\s*$/;

export function isNumeric(value: unknown): value is number | string {
  if (typeof value === "number") return Number.isFinite(value);
  return typeof value === "string" && NUMERIC.test(value);
}

// Kurs manual admin (POST /kurs di Laravel). Pesan sama persis dengan SPEC § 8.5.
export const kursSchema = z.object({
  rate: z.union([z.string(), z.number()]).superRefine((value, context) => {
    if (typeof value === "string" && value.trim() === "") {
      context.addIssue({ code: "custom", message: "Kurs wajib diisi." });
    } else if (!isNumeric(value)) {
      context.addIssue({ code: "custom", message: "Kurs harus berupa angka." });
    } else if (Number(value) < KURS_MIN) {
      context.addIssue({ code: "custom", message: `Kurs terlalu kecil (minimal Rp ${KURS_MIN}).` });
    } else if (Number(value) > KURS_MAX) {
      context.addIssue({ code: "custom", message: `Kurs terlalu besar (maksimal Rp ${KURS_MAX}).` });
    } else if (new Decimal(String(value).trim()).decimalPlaces() > KURS_DECIMALS) {
      // Perbaiki di Next.js (SPEC § 9.12): sampai 4 desimal seperti kurs API, lebih dari itu ditolak.
      context.addIssue({ code: "custom", message: "Kurs maksimal 4 angka di belakang koma." });
    }
  }),
});

export type KursInput = z.input<typeof kursSchema>;
