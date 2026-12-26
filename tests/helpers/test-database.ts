import { execSync } from "node:child_process";
import { createConnection } from "mariadb";

export const TEST_DATABASE_URL = "mysql://root@127.0.0.1:3306/jastip_china_next_test";

export function assertTestDatabase(url = process.env.DATABASE_URL) {
  const name = new URL(url ?? "").pathname.slice(1);
  if (!name.endsWith("_test")) throw new Error(`Tes dibatalkan: database "${name}" bukan database tes`);
}

// Membuat database tes bila belum ada, lalu menerapkan migrasi. Tidak menghapus data apa pun;
// isi tabel dikosongkan oleh tes sendiri sebelum setiap kasus.
export async function prepareTestDatabase() {
  assertTestDatabase(TEST_DATABASE_URL);
  const url = new URL(TEST_DATABASE_URL);
  const database = url.pathname.slice(1);

  const connection = await createConnection({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
  });
  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    await connection.end();
  }

  execSync("npx prisma migrate deploy", {
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  });
}
