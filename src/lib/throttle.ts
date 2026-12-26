import "server-only";
import { prisma } from "@/lib/db";

// Login dibatasi 5 percobaan gagal per email + IP, dihitung 60 detik sejak gagal pertama (SPEC § 3.6).
const MAX_ATTEMPTS = 5;
const DECAY_SECONDS = 60;

const now = () => Math.floor(Date.now() / 1000);

export function loginThrottleKey(email: string, ip: string) {
  return `login:${email.toLowerCase()}|${ip}`;
}

export async function secondsUntilAvailable(key: string) {
  const row = await prisma.cacheEntry.findUnique({ where: { key } });
  if (!row || row.expiration <= now() || Number(row.value) < MAX_ATTEMPTS) return 0;
  return row.expiration - now();
}

export async function hit(key: string) {
  const row = await prisma.cacheEntry.findUnique({ where: { key } });
  if (!row || row.expiration <= now()) {
    await prisma.cacheEntry.upsert({
      where: { key },
      create: { key, value: "1", expiration: now() + DECAY_SECONDS },
      update: { value: "1", expiration: now() + DECAY_SECONDS },
    });
    return;
  }
  await prisma.cacheEntry.update({ where: { key }, data: { value: String(Number(row.value) + 1) } });
}

export async function clear(key: string) {
  await prisma.cacheEntry.deleteMany({ where: { key } });
}

/**
 * Seperti middleware throttle Laravel: true bila permintaan ini masih di dalam batas `max` per `decaySeconds`.
 * Hitungan dimulai dari permintaan pertama dalam jendela itu.
 */
export async function withinRateLimit(key: string, max: number, decaySeconds: number) {
  const row = await prisma.cacheEntry.findUnique({ where: { key } });
  if (!row || row.expiration <= now()) {
    await prisma.cacheEntry.upsert({
      where: { key },
      create: { key, value: "1", expiration: now() + decaySeconds },
      update: { value: "1", expiration: now() + decaySeconds },
    });
    return true;
  }
  if (Number(row.value) >= max) return false;
  await prisma.cacheEntry.update({ where: { key }, data: { value: String(Number(row.value) + 1) } });
  return true;
}

/**
 * IP klien untuk batas percobaan. Yang dipercaya hanya X-Forwarded-For yang ditulis server.mjs dari alamat soket
 * (header kiriman klien sudah dibuang di sana), jadi IP tidak bisa dipalsukan. X-Real-IP tidak dibaca.
 */
export function clientIp(headers: Headers) {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "lokal";
}
