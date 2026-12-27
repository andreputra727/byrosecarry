"use server";

import Decimal from "decimal.js";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formatIdr, formatTanggalPendek } from "@/lib/format";
import { HC_RATE_MAX, HC_RATE_MIN } from "@/lib/hc/config";
import { saveHcRate } from "@/lib/hc/engine";
import { parseHcRateText } from "@/lib/order/parse";
import { requireAdmin } from "@/lib/session";
import { type FieldErrors, firstErrors } from "@/lib/validation/account";

const isDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const hcRateSchema = z
  .object({
    rate_per_kg: z.union([z.string(), z.number()]).transform((v) => String(v).trim()),
    effective_from: z.string().trim(),
  })
  .superRefine((data, ctx) => {
    const parsed = parseHcRateText(data.rate_per_kg);
    if (!parsed) {
      ctx.addIssue({ code: "custom", path: ["rate_per_kg"], message: "Tarif HC harus berupa angka Rupiah." });
    } else {
      const num = new Decimal(parsed);
      if (num.lt(HC_RATE_MIN) || num.gt(HC_RATE_MAX)) {
        ctx.addIssue({
          code: "custom",
          path: ["rate_per_kg"],
          message: `Tarif HC harus antara Rp 0 sampai ${formatIdr(HC_RATE_MAX)}.`,
        });
      }
    }
    if (!isDate(data.effective_from)) {
      ctx.addIssue({ code: "custom", path: ["effective_from"], message: "Tanggal mulai berlaku tidak valid." });
    }
  });

type Result = { errors: FieldErrors; message?: string };

/** Simpan tarif Fee HC per kg mulai tanggal tertentu (khusus admin). Pesanan lama tidak berubah. */
export async function saveHcRateAction(input: unknown): Promise<Result> {
  const admin = await requireAdmin();
  const parsed = hcRateSchema.safeParse(input);
  if (!parsed.success) return { errors: firstErrors(parsed.error) };

  const rate = parseHcRateText(parsed.data.rate_per_kg)!;
  const effectiveFrom = parsed.data.effective_from;
  await saveHcRate(rate, effectiveFrom, admin.id);

  revalidatePath("/", "layout");
  return {
    errors: {},
    message: `Tarif Fee HC disimpan: ${formatIdr(rate)}/kg mulai ${formatTanggalPendek(effectiveFrom)}. Pesanan lama tidak berubah.`,
  };
}
