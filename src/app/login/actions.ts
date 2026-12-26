"use server";

import { APIError } from "better-auth/api";
import { cookies, headers } from "next/headers";
import { SPLASH_COOKIE } from "@/lib/splash";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { safeNextPath } from "@/lib/routes";
import { clear, clientIp, hit, loginThrottleKey, secondsUntilAvailable } from "@/lib/throttle";
import { type FieldErrors, firstErrors, loginSchema } from "@/lib/validation/account";

export async function login(input: unknown): Promise<{ errors: FieldErrors }> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { errors: firstErrors(parsed.error) };

  const { email, password, remember, next } = parsed.data;
  const requestHeaders = await headers();
  const key = loginThrottleKey(email, clientIp(requestHeaders));

  const wait = await secondsUntilAvailable(key);
  if (wait > 0) return { errors: { email: `Terlalu banyak percobaan masuk. Coba lagi dalam ${wait} detik.` } };

  try {
    await auth.api.signInEmail({ body: { email, password, rememberMe: remember }, headers: requestHeaders });
  } catch (error) {
    // Password benar tetapi sesi ditolak hook: akun nonaktif. Password salah tetap mendapat pesan umum.
    if (error instanceof APIError && error.body?.code === "FAILED_TO_CREATE_SESSION") {
      return { errors: { email: "Akun Anda dinonaktifkan. Hubungi admin." } };
    }
    if (error instanceof APIError) {
      await hit(key);
      return { errors: { email: "Email atau password salah." } };
    }
    throw error;
  }

  await clear(key);
  const target = safeNextPath(next);
  // Splash hanya setelah login dan hanya di Dashboard (SPEC § 7.8). Seperti flash Laravel: tanda sekali pakai,
  // dihapus browser begitu splash diputuskan tampil atau tidak.
  if (target === "/dashboard") {
    (await cookies()).set(SPLASH_COOKIE, "1", { path: "/", maxAge: 60, sameSite: "lax", httpOnly: false });
  }
  redirect(target);
}
