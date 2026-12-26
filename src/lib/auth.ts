import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";

/** "Ingat saya" dicentang: 30 hari sejak terakhir dipakai. */
export const REMEMBER_SECONDS = 60 * 60 * 24 * 30;
/** "Ingat saya" tidak dicentang: 120 menit sejak terakhir dipakai, seperti SESSION_LIFETIME Laravel. */
export const IDLE_MS = 120 * 60 * 1000;

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "mysql" }),
  advanced: {
    database: { generateId: "serial" },
  },
  // Aplikasi dibuka lewat localhost, nama mesin Tailscale, atau IP Tailscale.
  // Yang dipercaya hanya alamat yang sedang dibuka (sama dengan pemeriksaan asal milik server action).
  trustedOrigins: (request) => {
    const host = request?.headers.get("host");
    return host ? [`http://${host}`, `https://${host}`] : [];
  },
  emailAndPassword: {
    enabled: true,
    // Akun hanya dibuat admin lewat menu Pengguna.
    disableSignUp: true,
    minPasswordLength: 8,
    password: { hash: hashPassword, verify: verifyPassword },
  },
  session: {
    // "Ingat saya" dicentang: login bertahan 30 hari dan diperpanjang selama dipakai (SPEC § 9.10).
    // Tidak dicentang: lihat hook session.create dan IDLE_MS di session.ts.
    expiresIn: REMEMBER_SECONDS,
    updateAge: 60 * 60 * 24,
    additionalFields: {
      rememberMe: { type: "boolean", required: false, defaultValue: true, input: false },
    },
  },
  user: {
    additionalFields: {
      role: { type: "string", required: true, input: false },
      isActive: { type: "boolean", required: true, input: false },
    },
  },
  databaseHooks: {
    session: {
      create: {
        // Akun nonaktif tidak pernah mendapat sesi, lewat jalur mana pun.
        before: async (session, context) => {
          const user = await prisma.user.findUnique({
            where: { id: Number(session.userId) },
            select: { isActive: true },
          });
          if (!user?.isActive) return false;

          // Tanpa "Ingat saya", Better Auth memberi cookie sesi browser (hilang saat browser ditutup)
          // tetapi masa berlaku tetap 1 hari. Di sini dipendekkan menjadi 120 menit tanpa aktivitas.
          if (context?.body?.rememberMe === false) {
            return { data: { ...session, rememberMe: false, expiresAt: new Date(Date.now() + IDLE_MS) } };
          }
        },
      },
    },
  },
  plugins: [nextCookies()],
});
