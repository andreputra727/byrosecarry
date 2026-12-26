"use server";

import { revalidatePath } from "next/cache";
import { formatKurs } from "@/lib/format";
import { setManualKurs } from "@/lib/kurs/engine";
import { requireAdmin } from "@/lib/session";
import { type FieldErrors, firstErrors } from "@/lib/validation/account";
import { kursSchema } from "@/lib/validation/kurs";

type Result = { errors: FieldErrors; message?: string };

/** Kurs manual, khusus admin (POST /kurs di Laravel). Tim mendapat 403. */
export async function saveManualKurs(input: unknown): Promise<Result> {
  const admin = await requireAdmin();
  const parsed = kursSchema.safeParse(input);
  if (!parsed.success) return { errors: firstErrors(parsed.error) };

  const rate = String(parsed.data.rate).trim();
  await setManualKurs(rate, admin.id);

  // Semua halaman memuat ulang kerangka supaya chip kurs langsung menunjukkan kurs baru.
  revalidatePath("/", "layout");
  return { errors: {}, message: `Kurs manual disimpan: ¥1 = ${formatKurs(rate)}.` };
}
