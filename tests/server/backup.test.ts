import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createConnection } from "mariadb";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createBackup } from "../../scripts/backup";
import { backupName, backupsToRemove, KEEP_BACKUPS, parseDatabaseUrl } from "../../scripts/backup/common";
import { createUser } from "../helpers/factories";

// Langkah 9: backup database + foto dan restore (SPEC § 9.2).

const db = parseDatabaseUrl(process.env.DATABASE_URL);
const RESTORE_DB = "jastip_china_restore_test";
let root: string;

async function dropRestoreDb() {
  const connection = await createConnection({ host: db.host, port: db.port, user: db.user, password: db.password });
  await connection.query(`DROP DATABASE IF EXISTS \`${RESTORE_DB}\``);
  await connection.end();
}

function restore(folder: string, ...extra: string[]) {
  return spawnSync("npx", ["tsx", "scripts/restore.ts", folder, `--database=${RESTORE_DB}`, ...extra], {
    encoding: "utf8",
    shell: true,
    env: { ...process.env, BACKUP_DIR: path.join(root, "backup") },
  });
}

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "jastip-backup-"));
  return () => rm(root, { recursive: true, force: true });
});

afterAll(dropRestoreDb);

describe("Backup (SPEC § 9.2)", () => {
  it("nama folder memuat tanggal dan jam, jadi backup lama tidak tertimpa", () => {
    expect(backupName("jastip_china_next", new Date(2026, 10, 12, 9, 5, 7))).toBe("jastip_china_next_2026-11-12_09-05-07");
  });

  it("hanya 30 backup terbaru yang disimpan; folder lain di backup\\ tidak disentuh", () => {
    const names = Array.from({ length: 33 }, (_, i) => backupName("db", new Date(2026, 0, i + 1, 10, 0, 0)));
    const removed = backupsToRemove([...names, "catatan", "db_2026-01-01_10-00-00.sementara"]);
    expect(KEEP_BACKUPS).toBe(30);
    expect(removed).toEqual(names.slice(0, 3));
  });

  it("mysqldump + salinan foto; backup ke-31 menghapus yang paling lama", async () => {
    await createUser({ email: "backup@jastip.test" });
    const photos = path.join(root, "uploads");
    await mkdir(path.join(photos, "katalog"), { recursive: true });
    await writeFile(path.join(photos, "katalog", "foto.jpg"), "isi-foto");
    const backupRoot = path.join(root, "backup");
    await mkdir(backupRoot);
    for (let i = 1; i <= 30; i++) await mkdir(path.join(backupRoot, backupName(db.database, new Date(2026, 0, i, 1, 0, 0))));

    const result = await createBackup({ db, backupRoot, photoDir: photos, now: new Date(2026, 10, 12, 14, 30, 5) });

    expect(path.basename(result.folder)).toBe(`${db.database}_2026-11-12_14-30-05`);
    const sql = await readFile(path.join(result.folder, "database.sql"), "utf8");
    expect(sql).toContain("CREATE TABLE `orders`");
    expect(sql).toContain("backup@jastip.test");
    expect(sql).toMatch(/-- Dump completed/);
    // Tanpa CREATE DATABASE/USE: bisa direstore ke database bernama apa pun.
    expect(sql).not.toMatch(/^USE /m);
    expect(await readFile(path.join(result.folder, "uploads", "katalog", "foto.jpg"), "utf8")).toBe("isi-foto");
    expect(result.removed).toEqual([backupName(db.database, new Date(2026, 0, 1, 1, 0, 0))]);
    expect(readdirSync(backupRoot)).toHaveLength(30);
  });

  it("dump gagal: keluar dengan error, tidak ada folder backup setengah jadi", async () => {
    const backupRoot = path.join(root, "backup");
    await mkdir(backupRoot);
    await expect(
      createBackup({ db: { ...db, database: "database_yang_tidak_ada_test" }, backupRoot, photoDir: root }),
    ).rejects.toThrow(/mysqldump gagal/);
    expect(readdirSync(backupRoot)).toEqual([]);
  });

  it("backup.bat dan restore tidak memberi password lewat argumen", async () => {
    const common = await readFile(path.resolve("scripts/backup/common.ts"), "utf8");
    expect(common).toMatch(/--defaults-extra-file=/);
    expect(common).not.toMatch(/`--password|"-p"/);
    expect(await readFile(path.resolve("backup.bat"), "utf8")).not.toMatch(/password/i);
  });
});

describe("Restore", () => {
  it("restore ke database baru menghasilkan isi yang sama; tanpa --timpa tidak menimpa", async () => {
    await dropRestoreDb();
    const user = await createUser({ email: "restore@jastip.test" });
    const backupRoot = path.join(root, "backup");
    await mkdir(backupRoot);
    const backup = await createBackup({ db, backupRoot, photoDir: path.join(root, "tidak-ada") });

    const photoTarget = path.join(root, "foto-restore");
    const first = restore(backup.folder, `--foto=${photoTarget}`);
    expect(first.status, first.stderr).toBe(0);

    const restored = await createConnection({ ...db, database: RESTORE_DB });
    const [row] = await restored.query("SELECT email FROM users WHERE id = ?", [user.id]);
    const [count] = await restored.query("SELECT COUNT(*) AS n FROM users");
    await restored.end();
    expect(row.email).toBe("restore@jastip.test");
    expect(Number(count.n)).toBe(await prisma.user.count());

    const second = restore(backup.folder, `--foto=${photoTarget}`);
    expect(second.status).toBe(1);
    expect(second.stderr).toMatch(/--timpa/);

    const third = restore(backup.folder, `--foto=${photoTarget}`, "--timpa");
    expect(third.status, third.stderr).toBe(0);
    expect(third.stdout).toMatch(/Backup otomatis isi lama/);
    expect(existsSync(path.join(root, "backup"))).toBe(true);
  }, 120_000);
});
