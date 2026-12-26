// Backup database + foto upload (SPEC § 9.2). Dijalankan lewat backup.bat atau `npm run backup`.
//
// Hasil: backup\<database>_<tanggal>_<jam>\
//          database.sql   hasil mysqldump (struktur + isi, bisa direstore ke database bernama apa pun)
//          uploads\       salinan folder foto (UPLOAD_DIR)
// Hanya 30 backup terbaru yang disimpan. Folder backup\ tidak boleh masuk git (berisi data pelanggan).
// Password database diambil dari DATABASE_URL di .env dan tidak pernah tampil di layar atau log.
import "dotenv/config";
import { existsSync, readdirSync } from "node:fs";
import { cp, mkdir, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  backupName,
  backupsToRemove,
  countFiles,
  type DbConfig,
  findMysqlTool,
  KEEP_BACKUPS,
  parseDatabaseUrl,
  runMysqlTool,
  uploadDir,
} from "./backup/common";

export type BackupResult = { folder: string; sqlBytes: number; photos: number; removed: string[] };

export async function createBackup(options: {
  db: DbConfig;
  backupRoot: string;
  photoDir: string;
  now?: Date;
  keep?: number;
}): Promise<BackupResult> {
  const name = backupName(options.db.database, options.now ?? new Date());
  const folder = path.join(options.backupRoot, name);
  if (existsSync(folder)) throw new Error(`Folder backup ${name} sudah ada. Tunggu satu detik lalu coba lagi.`);
  // Ditulis ke folder sementara dulu; baru diberi nama akhir bila semua langkah berhasil.
  const working = `${folder}.sementara`;
  await rm(working, { recursive: true, force: true });
  await mkdir(working, { recursive: true });

  try {
    const sqlFile = path.join(working, "database.sql");
    const { code, stderr } = await runMysqlTool(findMysqlTool("mysqldump"), options.db, [
      "--single-transaction",
      "--quick",
      "--routines",
      "--triggers",
      "--no-tablespaces",
      "--hex-blob",
      "--default-character-set=utf8mb4",
      `--result-file=${sqlFile}`,
      options.db.database,
    ]);
    if (code !== 0) throw new Error(`mysqldump gagal (kode ${code}): ${stderr.trim() || "tanpa pesan"}`);
    const sql = await readFile(sqlFile, "utf8");
    if (!/-- Dump completed/.test(sql.slice(-200))) throw new Error("Hasil mysqldump tidak lengkap.");

    const photosTarget = path.join(working, "uploads");
    if (existsSync(options.photoDir)) await cp(options.photoDir, photosTarget, { recursive: true });
    else await mkdir(photosTarget);

    await rename(working, folder);
  } catch (error) {
    await rm(working, { recursive: true, force: true });
    throw error;
  }

  const removed = backupsToRemove(readdirSync(options.backupRoot), options.keep ?? KEEP_BACKUPS);
  for (const old of removed) await rm(path.join(options.backupRoot, old), { recursive: true, force: true });

  return {
    folder,
    sqlBytes: (await stat(path.join(folder, "database.sql"))).size,
    photos: countFiles(path.join(folder, "uploads")),
    removed,
  };
}

async function main() {
  const db = parseDatabaseUrl(process.env.DATABASE_URL);
  const backupRoot = path.resolve(process.env.BACKUP_DIR || "backup");
  await mkdir(backupRoot, { recursive: true });
  console.log(`Backup database ${db.database} dan foto ${uploadDir()} ...`);
  const result = await createBackup({ db, backupRoot, photoDir: uploadDir() });
  console.log(`Berhasil: ${result.folder}`);
  console.log(`  database.sql : ${(result.sqlBytes / 1024).toFixed(1)} KB`);
  console.log(`  uploads\\     : ${result.photos} file foto`);
  if (result.removed.length > 0) console.log(`  Backup lama dihapus (disimpan ${KEEP_BACKUPS} terbaru): ${result.removed.join(", ")}`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: Error) => {
      console.error(`BACKUP GAGAL: ${error.message}`);
      process.exitCode = 1;
    });
}
