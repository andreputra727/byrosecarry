import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { IDLE_MS, auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PATH_HEADER, safeNextPath } from "@/lib/routes";

export type Role = "admin" | "tim";
export type CurrentUser = { id: number; name: string; email: string; role: Role };

type Lookup = { user: CurrentUser } | { user: null; inactive: boolean };

const lookup = cache(async (): Promise<Lookup> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return { user: null, inactive: false };

  // Role dan status dibaca ulang dari database, jadi perubahan oleh admin langsung berlaku.
  const user = await prisma.user.findUnique({
    where: { id: Number(session.user.id) },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });
  if (!user) return { user: null, inactive: false };

  if (!user.isActive) {
    await prisma.session.deleteMany({ where: { userId: user.id } });
    return { user: null, inactive: true };
  }

  await keepAlive(session.session);

  return { user: { id: user.id, name: user.name, email: user.email, role: user.role } };
});

/**
 * Sesi tanpa "Ingat saya" tidak diperpanjang Better Auth, jadi diperpanjang di sini:
 * setiap halaman atau aksi menggeser batasnya menjadi 120 menit dari sekarang.
 * Ditulis paling sering sekali per menit.
 */
async function keepAlive(session: { token: string; expiresAt: Date; rememberMe?: boolean | null }) {
  if (session.rememberMe !== false) return;
  const expiresAt = new Date(Date.now() + IDLE_MS);
  if (expiresAt.getTime() - new Date(session.expiresAt).getTime() < 60_000) return;
  await prisma.session.updateMany({ where: { token: session.token }, data: { expiresAt } });
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  return (await lookup()).user;
}

/**
 * Untuk JSON dan aksi yang dipanggil dari modal: tidak mengalihkan halaman, tetapi memberi kode status
 * seperti Laravel. Tamu 401; akun yang baru dinonaktifkan 403 (sesinya sudah dihapus).
 */
export async function authStatus(): Promise<{ user: CurrentUser; status: 200 } | { user: null; status: 401 | 403 }> {
  const result = await lookup();
  if (result.user) return { user: result.user, status: 200 };
  return { user: null, status: result.inactive ? 403 : 401 };
}

export async function requireUser(): Promise<CurrentUser> {
  const result = await lookup();
  if (result.user) return result.user;

  const params = new URLSearchParams();
  if (result.inactive) params.set("status", "nonaktif");
  const next = safeNextPath((await headers()).get(PATH_HEADER));
  if (next !== "/dashboard") params.set("next", next);

  const query = params.toString();
  redirect(query ? `/login?${query}` : "/login");
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") forbidden();
  return user;
}
