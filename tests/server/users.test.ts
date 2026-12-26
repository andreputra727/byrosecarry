import { describe, expect, it } from "vitest";
import { login } from "@/app/login/actions";
import { createUser as createUserAction, updateUser } from "@/app/(app)/users/actions";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { createUser, passwordHashOf } from "../helpers/factories";
import { request } from "../helpers/request-state";
import { actingAs, navigationOf } from "../helpers/session";

const newAccount = {
  name: "Sari",
  email: "sari@jastip.test",
  role: "tim",
  password: "password-sari",
  passwordConfirmation: "password-sari",
};

const editValues = (user: { name: string; email: string }, extra: Record<string, unknown> = {}) => ({
  name: user.name,
  email: user.email,
  role: "tim",
  isActive: true,
  password: "",
  passwordConfirmation: "",
  ...extra,
});

async function asAdmin() {
  const admin = await createUser({ role: "admin", name: "Admin", email: "admin@jastip.test" });
  await actingAs(admin);
  return admin;
}

describe("Kelola pengguna (SPEC § 6.3)", () => {
  it("admin membuat akun tim baru, akun itu bisa login, dan ada toast", async () => {
    await asAdmin();

    expect(await navigationOf(() => createUserAction(newAccount))).toEqual(
      expect.objectContaining({ kind: "redirect", url: "/users" }),
    );
    expect(request.cookies.get("jc_flash")).toBe("Akun Sari dibuat.");
    expect(await prisma.user.findUniqueOrThrow({ where: { email: "sari@jastip.test" } })).toMatchObject({
      role: "tim",
      isActive: true,
      emailVerified: true,
    });

    request.userId = null;
    expect(
      await navigationOf(() => login({ email: "sari@jastip.test", password: "password-sari", remember: false })),
    ).toEqual(expect.objectContaining({ kind: "redirect" }));
  });

  it("akun baru divalidasi: wajib, huruf kecil, unik, password minimal 8 dan dikonfirmasi", async () => {
    await asAdmin();

    expect((await createUserAction({ ...newAccount, name: "", email: "" })).errors).toMatchObject({
      name: "Nama wajib diisi.",
      email: "Email wajib diisi.",
    });
    expect((await createUserAction({ ...newAccount, email: "Sari@Jastip.test" })).errors.email).toBe("Email harus huruf kecil.");
    expect((await createUserAction({ ...newAccount, email: "admin@jastip.test" })).errors.email).toBe("Email sudah dipakai.");
    expect((await createUserAction({ ...newAccount, password: "pendek", passwordConfirmation: "pendek" })).errors.password).toBe(
      "Password minimal 8 karakter.",
    );
    expect((await createUserAction({ ...newAccount, passwordConfirmation: "berbeda-123" })).errors.password).toBe(
      "Konfirmasi password tidak cocok.",
    );
    expect((await createUserAction({ ...newAccount, role: "superadmin" })).errors.role).toBe("Role yang dipilih tidak valid.");
    expect(await prisma.user.count()).toBe(1);
  });

  it("tim tidak bisa membuat atau mengubah akun, termasuk dengan parameter tambahan", async () => {
    const tim = await createUser({ role: "tim" });
    await actingAs(tim);

    expect(await navigationOf(() => createUserAction({ ...newAccount, role: "admin" }))).toEqual(
      expect.objectContaining({ kind: "forbidden" }),
    );
    expect(
      await navigationOf(() => updateUser(tim.id, editValues(tim, { role: "admin", admin: 1 }))),
    ).toEqual(expect.objectContaining({ kind: "forbidden" }));

    expect(await prisma.user.count()).toBe(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: tim.id } })).role).toBe("tim");
  });

  it("role bisa diubah dan password bisa direset", async () => {
    await asAdmin();
    const tim = await createUser({ role: "tim", name: "Budi" });

    await navigationOf(() =>
      updateUser(tim.id, editValues(tim, { role: "admin", password: "password-baru", passwordConfirmation: "password-baru" })),
    );

    expect((await prisma.user.findUniqueOrThrow({ where: { id: tim.id } })).role).toBe("admin");
    expect(request.cookies.get("jc_flash")).toBe("Akun Budi diperbarui dan password direset.");
    request.userId = null;
    expect(
      await navigationOf(() => login({ email: tim.email, password: "password-baru", remember: false })),
    ).toEqual(expect.objectContaining({ kind: "redirect" }));
  });

  it("password kosong saat mengubah akun tidak mengganti password", async () => {
    await asAdmin();
    const tim = await createUser({ name: "Budi" });
    const before = await passwordHashOf(tim.id);

    await navigationOf(() => updateUser(tim.id, editValues(tim, { name: "Budi Baru" })));

    expect(await passwordHashOf(tim.id)).toBe(before);
    expect(request.cookies.get("jc_flash")).toBe("Akun Budi Baru diperbarui.");
  });

  it("akun yang dinonaktifkan keluar pada request berikutnya dengan pesan, lalu tidak bisa login", async () => {
    await asAdmin();
    const tim = await createUser();
    await prisma.session.create({ data: { userId: tim.id, token: "sesi-tim", expiresAt: new Date(Date.now() + 3600_000) } });

    await navigationOf(() => updateUser(tim.id, editValues(tim, { isActive: false })));

    request.userId = tim.id;
    expect(await navigationOf(() => requireUser())).toEqual(
      expect.objectContaining({ kind: "redirect", url: "/login?status=nonaktif" }),
    );
    expect(await prisma.session.count({ where: { userId: tim.id } })).toBe(0);
    request.userId = null;
    expect((await login({ email: tim.email, password: "rahasia-uji-123", remember: false })).errors.email).toBe(
      "Akun Anda dinonaktifkan. Hubungi admin.",
    );
  });

  it("admin tidak bisa menurunkan role atau menonaktifkan dirinya sendiri", async () => {
    const admin = await asAdmin();
    const message = "Anda tidak bisa menurunkan role atau menonaktifkan akun Anda sendiri.";

    expect((await updateUser(admin.id, editValues(admin, { role: "tim" }))).errors.role).toBe(message);
    expect((await updateUser(admin.id, editValues(admin, { role: "admin", isActive: false }))).errors.role).toBe(message);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).toMatchObject({ role: "admin", isActive: true });
  });

  it("admin aktif terakhir tidak bisa dihilangkan", async () => {
    const admin = await asAdmin();

    await updateUser(admin.id, editValues(admin, { role: "tim", isActive: false }));

    expect(await prisma.user.count({ where: { role: "admin", isActive: true } })).toBe(1);
  });

  it("admin lain boleh diturunkan selama masih ada admin aktif", async () => {
    await asAdmin();
    const other = await createUser({ role: "admin" });

    await navigationOf(() => updateUser(other.id, editValues(other, { role: "tim" })));

    expect((await prisma.user.findUniqueOrThrow({ where: { id: other.id } })).role).toBe("tim");
  });

  it("email tetap harus unik saat diubah", async () => {
    await asAdmin();
    const tim = await createUser();

    expect((await updateUser(tim.id, editValues(tim, { email: "admin@jastip.test" }))).errors.email).toBe(
      "Email sudah dipakai.",
    );
  });

  it("akun yang tidak ada dijawab 404", async () => {
    await asAdmin();
    expect(await navigationOf(() => updateUser(999_999, editValues({ name: "X", email: "x@jastip.test" })))).toEqual(
      expect.objectContaining({ kind: "notFound" }),
    );
  });
});
