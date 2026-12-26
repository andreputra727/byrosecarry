import { describe, expect, it } from "vitest";
import { login } from "@/app/login/actions";
import { IDLE_MS, REMEMBER_SECONDS } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { PASSWORD, createUser } from "../helpers/factories";
import { request } from "../helpers/request-state";
import { navigationOf } from "../helpers/session";

const MINUTE = 60_000;

async function loginWith(remember: boolean) {
  const user = await createUser({ email: "tim@jastip.test" });
  await navigationOf(() => login({ email: "tim@jastip.test", password: PASSWORD, remember }));
  const session = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
  request.userId = user.id;
  return { user, session };
}

const minutesLeft = (expiresAt: Date) => (expiresAt.getTime() - Date.now()) / MINUTE;

describe('"Ingat saya" (SPEC § 9.10)', () => {
  it("dicentang: login bertahan 30 hari", async () => {
    const { session } = await loginWith(true);

    expect(session.rememberMe).toBe(true);
    expect(minutesLeft(session.expiresAt)).toBeGreaterThan(REMEMBER_SECONDS / 60 - 2);
  });

  it("tidak dicentang: login berakhir 120 menit setelah login", async () => {
    const { session } = await loginWith(false);

    expect(session.rememberMe).toBe(false);
    expect(minutesLeft(session.expiresAt)).toBeGreaterThan(IDLE_MS / MINUTE - 2);
    // Kolom TIMESTAMP(0) membulatkan ke detik terdekat, jadi bisa lebih sedikit dari 120 menit pas.
    expect(minutesLeft(session.expiresAt)).toBeLessThan(IDLE_MS / MINUTE + 1);
  });

  it("tidak dicentang: setiap halaman yang dibuka memperpanjang batasnya menjadi 120 menit lagi", async () => {
    const { session } = await loginWith(false);
    // Pengguna terakhir aktif 100 menit lalu, sisa 20 menit.
    await prisma.session.update({ where: { id: session.id }, data: { expiresAt: new Date(Date.now() + 20 * MINUTE) } });

    await requireUser();

    const after = await prisma.session.findUniqueOrThrow({ where: { id: session.id } });
    expect(minutesLeft(after.expiresAt)).toBeGreaterThan(IDLE_MS / MINUTE - 2);
  });

  it("tidak dicentang: setelah 120 menit tanpa aktivitas harus login lagi", async () => {
    const { session } = await loginWith(false);
    await prisma.session.update({ where: { id: session.id }, data: { expiresAt: new Date(Date.now() - MINUTE) } });

    expect(await navigationOf(() => requireUser())).toEqual(expect.objectContaining({ kind: "redirect", url: "/login" }));
  });

  it("dicentang: tidak dipendekkan menjadi 120 menit saat halaman dibuka", async () => {
    const { session } = await loginWith(true);

    await requireUser();

    const after = await prisma.session.findUniqueOrThrow({ where: { id: session.id } });
    expect(after.expiresAt).toEqual(session.expiresAt);
  });
});
