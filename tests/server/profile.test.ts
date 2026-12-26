import { describe, expect, it } from "vitest";
import { updatePassword, updateProfile } from "@/app/(app)/profile/actions";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { PASSWORD, createUser, passwordHashOf } from "../helpers/factories";
import { actingAs, navigationOf } from "../helpers/session";

describe("Profil (SPEC § 6.1)", () => {
  it("tamu tidak bisa mengubah profil", async () => {
    expect(await navigationOf(() => updateProfile({ name: "X", email: "x@jastip.test" }))).toEqual(
      expect.objectContaining({ kind: "redirect", url: "/login" }),
    );
  });

  it("memperbarui nama dan email; email baru membuat status verifikasi kosong", async () => {
    const user = await createUser({ email: "lama@jastip.test" });
    await actingAs(user);

    expect(await updateProfile({ name: "  Nama Baru  ", email: "baru@jastip.test" })).toEqual({ ok: true });

    const saved = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(saved).toMatchObject({ name: "Nama Baru", email: "baru@jastip.test", emailVerified: false });
  });

  it("status verifikasi tidak berubah bila email tidak diganti", async () => {
    const user = await createUser({ email: "tetap@jastip.test" });
    await actingAs(user);

    await updateProfile({ name: "Nama Lain", email: "tetap@jastip.test" });

    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).emailVerified).toBe(true);
  });

  it("role dan status akun tidak bisa diubah lewat profil", async () => {
    const user = await createUser({ role: "tim" });
    await actingAs(user);

    await updateProfile({ name: "Tim", email: user.email, role: "admin", isActive: false });

    expect(await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({ role: "tim", isActive: true });
  });

  it("email harus unik dan huruf kecil", async () => {
    await createUser({ email: "dipakai@jastip.test" });
    const user = await createUser();
    await actingAs(user);

    expect(await updateProfile({ name: "A", email: "dipakai@jastip.test" })).toEqual({
      ok: false,
      errors: { email: "Email sudah dipakai." },
    });
    expect(await updateProfile({ name: "A", email: "Besar@Jastip.test" })).toEqual({
      ok: false,
      errors: { email: "Email harus huruf kecil." },
    });
  });

  it("password bisa diganti dari profil", async () => {
    const user = await createUser();
    await actingAs(user);

    const result = await updatePassword({ currentPassword: PASSWORD, password: "password-baru-1", passwordConfirmation: "password-baru-1" });

    expect(result).toEqual({ ok: true });
    expect(await verifyPassword({ hash: (await passwordHashOf(user.id))!, password: "password-baru-1" })).toBe(true);
  });

  it("ganti password ditolak bila password saat ini salah atau password baru terlalu pendek", async () => {
    const user = await createUser();
    await actingAs(user);
    const before = await passwordHashOf(user.id);

    expect(await updatePassword({ currentPassword: "salah", password: "password-baru-1", passwordConfirmation: "password-baru-1" })).toEqual({
      ok: false,
      errors: { currentPassword: "Password salah." },
    });
    expect(await updatePassword({ currentPassword: PASSWORD, password: "pendek", passwordConfirmation: "pendek" })).toEqual({
      ok: false,
      errors: { password: "Password minimal 8 karakter." },
    });
    expect(await passwordHashOf(user.id)).toBe(before);
  });
});
