"use server";

import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { requireUser } from "@/lib/session";
import { type FieldErrors, firstErrors, passwordChangeSchema, profileSchema } from "@/lib/validation/account";

type Result = { ok: true } | { ok: false; errors: FieldErrors };

// Hanya nama dan email. Role dan status akun tidak pernah dibaca dari input.
export async function updateProfile(input: unknown): Promise<Result> {
  const user = await requireUser();
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: firstErrors(parsed.error) };

  const { name, email } = parsed.data;
  const taken = await prisma.user.findFirst({ where: { email, NOT: { id: user.id } }, select: { id: true } });
  if (taken) return { ok: false, errors: { email: "Email sudah dipakai." } };

  await prisma.user.update({
    where: { id: user.id },
    data: { name, email, ...(email !== user.email ? { emailVerified: false } : {}) },
  });
  return { ok: true };
}

export async function updatePassword(input: unknown): Promise<Result> {
  const user = await requireUser();
  const parsed = passwordChangeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: firstErrors(parsed.error) };

  const account = await prisma.account.findFirst({ where: { userId: user.id, providerId: "credential" } });
  const valid = account?.password
    ? await verifyPassword({ hash: account.password, password: parsed.data.currentPassword })
    : false;
  if (!account || !valid) return { ok: false, errors: { currentPassword: "Password salah." } };

  await prisma.account.update({
    where: { id: account.id },
    data: { password: await hashPassword(parsed.data.password) },
  });
  return { ok: true };
}
