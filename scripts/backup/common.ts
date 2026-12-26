// Bagian bersama backup.ts dan restore.ts (SPEC § 9.2).
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export type DbConfig = { host: string; port: number; user: string; password: string; database: string };

export function parseDatabaseUrl(raw: string | undefined): DbConfig {
  if (!raw) throw new Error("DATABASE_URL belum diisi di .env");
  const url = new URL(raw);
  return {
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
  };
}

/** Nama folder backup: jastip_china_next_2026-11-12_14-30-05 (tanggal dan jam lokal). */
export const BACKUP_PATTERN = /^(.+)_(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})$/;
export const KEEP_BACKUPS = 30;

export function backupName(database: string, date: Date) {
  const two = (value: number) => String(value).padStart(2, "0");
  return (
    `${database}_${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}_` +
    `${two(date.getHours())}-${two(date.getMinutes())}-${two(date.getSeconds())}`
  );
}

/** Folder backup lama yang dihapus supaya tinggal `keep` terbaru. Hanya folder bernama pola backup. */
export function backupsToRemove(names: string[], keep = KEEP_BACKUPS) {
  const backups = names.filter((name) => BACKUP_PATTERN.test(name)).sort();
  return backups.slice(0, Math.max(0, backups.length - keep));
}

/** Program MySQL (mysqldump/mysql): env, PATH, atau Laragon (versi terbaru). */
export function findMysqlTool(tool: "mysqldump" | "mysql") {
  const fromEnv = process.env[tool === "mysqldump" ? "MYSQLDUMP" : "MYSQL"];
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const exe = process.platform === "win32" ? `${tool}.exe` : tool;
  const laragon = "C:\\laragon\\bin\\mysql";
  if (existsSync(laragon)) {
    const versions = readdirSync(laragon).sort().reverse();
    for (const version of versions) {
      const candidate = path.join(laragon, version, "bin", exe);
      if (existsSync(candidate)) return candidate;
    }
  }
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    const candidate = path.join(dir, exe);
    if (dir && existsSync(candidate)) return candidate;
  }
  throw new Error(`${tool} tidak ditemukan. Pastikan Laragon terpasang, atau isi env ${tool.toUpperCase()} dengan path-nya.`);
}

/**
 * Jalankan mysqldump/mysql dengan password lewat file opsi sementara, bukan argumen,
 * supaya tidak terlihat di daftar proses, layar, atau log. File itu dihapus setelahnya.
 */
export async function runMysqlTool(
  program: string,
  db: DbConfig,
  args: string[],
  io: { stdinFile?: string } = {},
): Promise<{ code: number; stderr: string }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "jastip-db-"));
  const optionFile = path.join(dir, "my.cnf");
  const escape = (value: string) => value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  await writeFile(
    optionFile,
    `[client]\nhost="${escape(db.host)}"\nport=${db.port}\nuser="${escape(db.user)}"\npassword="${escape(db.password)}"\n`,
    { mode: 0o600 },
  );
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn(program, [`--defaults-extra-file=${optionFile}`, ...args], {
        stdio: [io.stdinFile ? "pipe" : "ignore", "ignore", "pipe"],
        windowsHide: true,
      });
      let stderr = "";
      child.stderr?.on("data", (chunk) => {
        stderr += chunk;
      });
      child.on("error", reject);
      child.on("close", (code) => resolve({ code: code ?? 1, stderr: stderr.replaceAll(db.password || "\u0000", "***") }));
      if (io.stdinFile && child.stdin) {
        import("node:fs").then(({ createReadStream }) => createReadStream(io.stdinFile!).pipe(child.stdin!));
      }
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function uploadDir() {
  return path.resolve(process.env.UPLOAD_DIR || path.join("storage", "uploads"));
}

export function countFiles(dir: string): number {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    total += entry.isDirectory() ? countFiles(path.join(dir, entry.name)) : 1;
  }
  return total;
}
