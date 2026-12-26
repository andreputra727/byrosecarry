// Penyimpanan kecil di tabel `cache`, seperti Cache Laravel dengan driver database.
// Dipakai untuk tanda yang harus bertahan di luar memori proses (server web dan scheduler berbeda proses).
import { prisma } from "@/lib/db";

const now = () => Math.floor(Date.now() / 1000);
// Laravel menyimpan "selamanya" sebagai 10 tahun ke depan.
const FOREVER_SECONDS = 315_360_000;

export async function cacheHas(key: string) {
  const row = await prisma.cacheEntry.findUnique({ where: { key }, select: { expiration: true } });
  return !!row && row.expiration > now();
}

export async function cachePut(key: string, value: string, seconds: number) {
  const expiration = now() + seconds;
  await prisma.cacheEntry.upsert({ where: { key }, create: { key, value, expiration }, update: { value, expiration } });
}

export const cacheForever = (key: string, value: string) => cachePut(key, value, FOREVER_SECONDS);

export async function cacheForget(key: string) {
  await prisma.cacheEntry.deleteMany({ where: { key } });
}
