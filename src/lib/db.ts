import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@/generated/prisma/client";

function createClient() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL belum diisi di .env");

  const url = new URL(raw);
  const adapter = new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    connectionLimit: 5,
    // Adapter selalu mengirim dan membaca waktu sebagai UTC. Sesi harus UTC juga, supaya kolom TIMESTAMP
    // menyimpan waktu yang benar dan tetap terbaca WIB oleh klien MySQL dan data lama dari Laravel.
    initSql: "SET time_zone = '+00:00'",
  });

  return new PrismaClient({ adapter });
}

// Dev server memuat ulang modul berkali-kali; simpan satu client agar koneksi tidak menumpuk.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
