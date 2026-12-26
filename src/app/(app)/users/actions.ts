"use server";

import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { setFlash } from "@/lib/flash";
import { hashPassword } from "@/lib/password";
import { requireAdmin } from "@/lib/session";
import { type FieldErrors, firstErrors, userCreateSchema, userUpdateSchema } from "@/lib/validation/account";
import { recordIdSchema } from "@/lib/validation/rules";

type Result = { errors: FieldErrors };

const MAX_USER_ID = BigInt(4_294_967_295);

async function emailTaken(email: string, exceptId?: number) {
  return prisma.user.findFirst({ where: { email, ...(exceptId ? { NOT: { id: exceptId } } : {}) }, select: { id: true } });
}

async function setPassword(userId: number, password: string) {
  const hash = await hashPassword(password);
  const account = await prisma.account.findFirst({ where: { userId, providerId: "credential" }, select: { id: true } });
  if (account) {
    await prisma.account.update({ where: { id: account.id }, data: { password: hash } });
  } else {
    await prisma.account.create({ data: { userId, accountId: String(userId), providerId: "credential", password: hash } });
  }
}

export async function createUser(input: unknown): Promise<Result> {
  await requireAdmin();
  const parsed = userCreateSchema.safeParse(input);
  if (!parsed.success) return { errors: firstErrors(parsed.error) };

  const { name, email, role, password } = parsed.data;
  if (await emailTaken(email)) return { errors: { email: "Email sudah dipakai." } };

  const user = await prisma.user.create({ data: { name, email, role, isActive: true, emailVerified: true } });
  await setPassword(user.id, password);

  await setFlash(`Akun ${user.name} dibuat.`);
  redirect("/users");
}

export async function updateUser(id: number, input: unknown): Promise<Result> {
  const admin = await requireAdmin();
  // users.id INT UNSIGNED: id bukan bilangan bulat positif (mis. "1 OR 1", objek, NaN) dianggap tidak ada.
  const key = recordIdSchema.safeParse(id);
  const target =
    key.success && key.data <= MAX_USER_ID
      ? await prisma.user.findUnique({ where: { id: Number(key.data) }, select: { id: true, role: true, isActive: true } })
      : null;
  if (!target) notFound();

  const parsed = userUpdateSchema.safeParse(input);
  if (!parsed.success) return { errors: firstErrors(parsed.error) };

  const { name, email, role, isActive, password } = parsed.data;
  if (await emailTaken(email, target.id)) return { errors: { email: "Email sudah dipakai." } };

  const losesAdmin = target.role === "admin" && target.isActive && (role !== "admin" || !isActive);
  if (target.id === admin.id && losesAdmin) {
    return { errors: { role: "Anda tidak bisa menurunkan role atau menonaktifkan akun Anda sendiri." } };
  }
  if (losesAdmin) {
    const otherActiveAdmins = await prisma.user.count({
      where: { role: "admin", isActive: true, NOT: { id: target.id } },
    });
    if (otherActiveAdmins === 0) return { errors: { role: "Harus ada minimal 1 admin aktif." } };
  }

  const user = await prisma.user.update({ where: { id: target.id }, data: { name, email, role, isActive } });
  if (password) await setPassword(user.id, password);
  // Sesi akun yang dinonaktifkan dihapus pada request berikutnya oleh requireUser(),
  // supaya orang itu melihat pesan "Akun Anda dinonaktifkan" di halaman login.

  await setFlash(`Akun ${user.name} diperbarui${password ? " dan password direset" : ""}.`);
  redirect("/users");
}
