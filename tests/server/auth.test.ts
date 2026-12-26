import { describe, expect, it } from "vitest";
import { login } from "@/app/login/actions";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/session";
import { PASSWORD, createUser } from "../helpers/factories";
import { actingAs, navigationOf } from "../helpers/session";

const credentials = (email: string, password = PASSWORD, extra: Record<string, unknown> = {}) => ({
  email,
  password,
  remember: false,
  ...extra,
});

describe("Login (SPEC § 6.1, § 6.3)", () => {
  it("masuk dengan email dan password benar, lalu dialihkan ke dashboard", async () => {
    const user = await createUser({ email: "tim@jastip.test" });

    const nav = await navigationOf(() => login(credentials("tim@jastip.test")));

    expect(nav).toEqual(expect.objectContaining({ kind: "redirect", url: "/dashboard" }));
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(1);
  });

  it("menolak password salah dengan pesan umum dan tanpa sesi", async () => {
    const user = await createUser({ email: "tim@jastip.test" });

    const result = await login(credentials("tim@jastip.test", "password-salah"));

    expect(result.errors.email).toBe("Email atau password salah.");
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
  });

  it("akun nonaktif tidak bisa masuk walau password benar", async () => {
    const user = await createUser({ email: "tim@jastip.test", isActive: false });

    const result = await login(credentials("tim@jastip.test"));

    expect(result.errors.email).toBe("Akun Anda dinonaktifkan. Hubungi admin.");
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
  });

  it("password salah pada akun nonaktif tetap mendapat pesan umum", async () => {
    await createUser({ email: "tim@jastip.test", isActive: false });

    const result = await login(credentials("tim@jastip.test", "password-salah"));

    expect(result.errors.email).toBe("Email atau password salah.");
  });

  it("membatasi 5 percobaan gagal per email dan IP, lalu menghapus hitungan setelah berhasil", async () => {
    await createUser({ email: "tim@jastip.test" });
    for (let i = 0; i < 5; i++) await login(credentials("tim@jastip.test", "password-salah"));

    const blocked = await login(credentials("tim@jastip.test"));
    expect(blocked.errors.email).toMatch(/^Terlalu banyak percobaan masuk\. Coba lagi dalam \d+ detik\.$/);

    await prisma.cacheEntry.updateMany({ data: { expiration: 0 } });
    expect(await navigationOf(() => login(credentials("tim@jastip.test")))).toEqual(
      expect.objectContaining({ kind: "redirect" }),
    );
    expect(await prisma.cacheEntry.count()).toBe(0);
  });

  it("kembali ke URL tujuan setelah login, tetapi tidak ke situs lain", async () => {
    await createUser({ email: "tim@jastip.test" });

    expect(await navigationOf(() => login(credentials("tim@jastip.test", PASSWORD, { next: "/profile" })))).toEqual(
      expect.objectContaining({ url: "/profile" }),
    );
    expect(
      await navigationOf(() => login(credentials("tim@jastip.test", PASSWORD, { next: "//situs-lain.example" }))),
    ).toEqual(expect.objectContaining({ url: "/dashboard" }));
  });

  it("validasi kolom kosong dan format email", async () => {
    expect((await login(credentials("", ""))).errors).toEqual({
      email: "Email wajib diisi.",
      password: "Password wajib diisi.",
    });
    expect((await login(credentials("bukan-email"))).errors.email).toBe(
      "Email harus berupa alamat email yang valid.",
    );
  });

  it("pendaftaran lewat API auth tidak bisa", async () => {
    await expect(
      auth.api.signUpEmail({ body: { name: "Baru", email: "baru@jastip.test", password: "password-baru" } }),
    ).rejects.toThrow();
    expect(await prisma.user.count({ where: { email: "baru@jastip.test" } })).toBe(0);
  });
});

describe("Penjaga halaman di server (SPEC § 4.2, § 4.3)", () => {
  it("tamu dialihkan ke halaman login", async () => {
    expect(await navigationOf(() => requireUser())).toEqual(
      expect.objectContaining({ kind: "redirect", url: "/login" }),
    );
  });

  it("akun yang dinonaktifkan saat sedang login langsung keluar dan sesinya dihapus", async () => {
    const user = await createUser();
    await actingAs(user);
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });

    expect(await navigationOf(() => requireUser())).toEqual(
      expect.objectContaining({ kind: "redirect", url: "/login?status=nonaktif" }),
    );
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
  });

  it("tim ditolak 403 di halaman khusus admin, admin diizinkan", async () => {
    const tim = await createUser({ role: "tim" });
    await actingAs(tim);
    expect(await navigationOf(() => requireAdmin())).toEqual(expect.objectContaining({ kind: "forbidden" }));

    const admin = await createUser({ role: "admin" });
    await actingAs(admin);
    expect(await requireAdmin()).toEqual(expect.objectContaining({ id: admin.id, role: "admin" }));
  });

  it("role dibaca ulang dari database, jadi penurunan role langsung berlaku", async () => {
    const admin = await createUser({ role: "admin" });
    await actingAs(admin);
    await prisma.user.update({ where: { id: admin.id }, data: { role: "tim" } });

    expect(await navigationOf(() => requireAdmin())).toEqual(expect.objectContaining({ kind: "forbidden" }));
  });
});
