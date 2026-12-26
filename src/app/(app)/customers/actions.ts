"use server";

import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { BATAS, normalizeWhatsApp } from "@/lib/order/parse";
import { authStatus } from "@/lib/session";

// Kelola pelanggan (fitur baru setelah port, SPEC § 11.1 dan § 11.5). Admin dan tim.

export type CustomerResult =
  | { status: 200; message: string; id: string }
  | { status: 422; message: string; errors: Record<string, string[]> }
  | { status: 401 | 403 | 404 | 500; message: string };

const DENIED = { 401: "Unauthenticated.", 403: "Akun Anda dinonaktifkan. Hubungi admin." } as const;
const NOT_FOUND = { status: 404, message: "Pelanggan tidak ditemukan. Muat ulang halaman." } as const;

async function guard(): Promise<CustomerResult | null> {
  const auth = await authStatus();
  if (auth.user) return null;
  return { status: auth.status, message: DENIED[auth.status] };
}

const MAX_ID = BigInt("18446744073709551615");
const customerIdArg = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^[1-9]\d{0,19}$/))
  .transform(BigInt)
  .refine((id) => id <= MAX_ID);
const customerIdOf = (value: unknown) => {
  const parsed = customerIdArg.safeParse(value);
  return parsed.success ? parsed.data : null;
};

/** Teks seperti TrimStrings + ConvertEmptyStringsToNull Laravel. */
const text = (max: number, label: string, required = false) =>
  z.preprocess(
    (value) => (typeof value === "string" ? value.trim() || null : (value ?? null)),
    required
      ? z.string({ error: `${label} wajib diisi.` }).max(max, `${label} tidak boleh lebih dari ${max} karakter.`)
      : z.string({ error: `${label} harus berupa teks.` }).max(max, `${label} tidak boleh lebih dari ${max} karakter.`).nullable(),
  );

/** Isian edit pelanggan: kolom lain (id, archived_at, dsb.) dibuang. Nomor WA dinormalisasi ke 628…. */
const customerSchema = z.object({
  nama: text(BATAS.teks, "Nama", true),
  whatsapp: text(BATAS.wa, "Nomor WhatsApp", true).transform((value, context) => {
    const normalized = normalizeWhatsApp(value);
    if (!normalized) {
      context.addIssue({ code: "custom", message: "Format nomor WhatsApp salah. Contoh: 081234567890." });
      return z.NEVER;
    }
    return normalized;
  }),
  alamat: text(BATAS.alamat, "Alamat"),
  catatan: text(BATAS.catatan, "Catatan"),
});

function fieldErrors(error: z.ZodError) {
  const errors: Record<string, string[]> = {};
  for (const issue of error.issues) (errors[String(issue.path[0] ?? "form")] ??= []).push(issue.message);
  return errors;
}

const rejected = (errors: Record<string, string[]>): CustomerResult => ({
  status: 422,
  message: Object.values(errors)[0][0],
  errors,
});

/** Edit pelanggan: berlaku untuk semua pesanannya (pesanan menunjuk pelanggan, tidak menyalin datanya). */
export async function updateCustomer(customerId: unknown, input: unknown): Promise<CustomerResult> {
  const denied = await guard();
  if (denied) return denied;

  try {
    const id = customerIdOf(customerId);
    if (!id || !(await prisma.customer.count({ where: { id } }))) return NOT_FOUND;

    const parsed = customerSchema.safeParse(input && typeof input === "object" ? input : {});
    if (!parsed.success) return rejected(fieldErrors(parsed.error));
    const data = parsed.data;

    const owner = await prisma.customer.findUnique({ where: { whatsapp: data.whatsapp }, select: { id: true, nama: true } });
    if (owner && owner.id !== id) {
      return rejected({ whatsapp: [`Nomor WhatsApp ini sudah dipakai pelanggan lain: ${owner.nama}.`] });
    }

    try {
      await prisma.customer.update({
        where: { id },
        data: { nama: data.nama!, whatsapp: data.whatsapp, alamat: data.alamat, catatan: data.catatan },
      });
    } catch (error) {
      // Nomor yang sama disimpan orang lain bersamaan.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return rejected({ whatsapp: ["Nomor WhatsApp ini sudah dipakai pelanggan lain."] });
      }
      throw error;
    }
    return { status: 200, message: `Data pelanggan ${data.nama} diperbarui.`, id: String(id) };
  } catch (error) {
    console.error("Gagal mengubah pelanggan", error);
    return { status: 500, message: "Server Error" };
  }
}

/** Arsipkan: tidak tampil di daftar bawaan dan pencarian CRM. Riwayat pesanan dan laporan tetap utuh. */
export async function archiveCustomer(customerId: unknown): Promise<CustomerResult> {
  const denied = await guard();
  if (denied) return denied;
  return setArchived(customerId, true);
}

/** Aktifkan lagi pelanggan yang diarsipkan. */
export async function unarchiveCustomer(customerId: unknown): Promise<CustomerResult> {
  const denied = await guard();
  if (denied) return denied;
  return setArchived(customerId, false);
}

async function setArchived(customerId: unknown, archived: boolean): Promise<CustomerResult> {
  try {
    const id = customerIdOf(customerId);
    const customer = id && (await prisma.customer.findUnique({ where: { id }, select: { nama: true } }));
    if (!id || !customer) return NOT_FOUND;
    await prisma.customer.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
    return {
      status: 200,
      message: archived ? `${customer.nama} diarsipkan.` : `${customer.nama} aktif lagi.`,
      id: String(id),
    };
  } catch (error) {
    console.error("Gagal mengubah arsip pelanggan", error);
    return { status: 500, message: "Server Error" };
  }
}

/** Hapus permanen HANYA bila pelanggan tidak punya pesanan sama sekali (termasuk pesanan yang dihapus). */
export async function deleteCustomer(customerId: unknown): Promise<CustomerResult> {
  const denied = await guard();
  if (denied) return denied;

  try {
    const id = customerIdOf(customerId);
    const customer = id && (await prisma.customer.findUnique({ where: { id }, select: { nama: true } }));
    if (!id || !customer) return NOT_FOUND;

    const deleted = await prisma.customer.deleteMany({ where: { id, orders: { none: {} } } });
    if (!deleted.count) {
      return rejected({
        form: [`${customer.nama} punya riwayat pesanan, jadi tidak bisa dihapus. Arsipkan saja.`],
      });
    }
    return { status: 200, message: `${customer.nama} dihapus.`, id: String(id) };
  } catch (error) {
    // Pesanan baru masuk bersamaan: foreign key menolak penghapusan.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return rejected({ form: ["Pelanggan ini baru saja mendapat pesanan, jadi tidak bisa dihapus. Arsipkan saja."] });
    }
    console.error("Gagal menghapus pelanggan", error);
    return { status: 500, message: "Server Error" };
  }
}
