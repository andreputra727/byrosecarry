// Restore backup hasil backup.bat (SPEC § 9.2).
//
//   npm run backup:restore -- backup\<nama-backup>                         ke database & folder foto kerja
//   npm run backup:restore -- backup\<nama-backup> --database=coba_restore --foto=storage\coba-foto
//
// Pilihan:
//   --database=nama   database tujuan (bawaan: database di DATABASE_URL). Dibuat bila belum ada.
//   --foto=folder     folder foto tujuan (bawaan: UPLOAD_DIR). --tanpa-foto untuk melewati foto.
//   --timpa           wajib bila database tujuan sudah berisi tabel atau folder foto tujuan sudah berisi file.
//                     Sebelum ditimpa, database lama dibackup otomatis dan folder foto lama diganti nama
//                     menjadi <folder>.sebelum-restore-<tanggal>, jadi tidak ada yang hilang.
import "dotenv/config";
import { existsSync } from "node:fs";
import { cp, mkdir, rename } from "node:fs/promises";
import path from "node:path";
import { createConnection } from "mariadb";
import { createBackup } from "./backup";
import { backupName, countFiles, type DbConfig, findMysqlTool, parseDatabaseUrl, runMysqlTool, uploadDir } from "./backup/common";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);

const quoteId = (name: string) => "`" + name.replace(/`/g, "``") + "`";

async function server(db: DbConfig) {
  return createConnection({ host: db.host, port: db.port, user: db.user, password: db.password });
}

async function tableCounts(db: DbConfig) {
  const connection = await server(db);
  try {
    const tables: { name: string }[] = await connection.query(
      "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE' ORDER BY table_name",
      [db.database],
    );
    const counts: Record<string, number> = {};
    for (const { name } of tables) {
      const [row] = await connection.query(`SELECT COUNT(*) AS n FROM ${quoteId(db.database)}.${quoteId(name)}`);
      counts[name] = Number(row.n);
    }
    return counts;
  } finally {
    await connection.end();
  }
}

async function main() {
  const folder = args.find((arg) => !arg.startsWith("--"));
  if (!folder) {
    console.error("Pemakaian: npm run backup:restore -- backup\\<nama-backup> [--database=nama] [--foto=folder] [--timpa]");
    return 1;
  }
  const source = path.resolve(folder);
  const sqlFile = path.join(source, "database.sql");
  if (!existsSync(sqlFile)) {
    console.error(`database.sql tidak ditemukan di ${source}. Pilih folder di dalam backup\\.`);
    return 1;
  }

  const base = parseDatabaseUrl(process.env.DATABASE_URL);
  const db = { ...base, database: value("database") ?? base.database };
  if (!/^[A-Za-z0-9_]+$/.test(db.database)) {
    console.error("Nama database hanya boleh huruf, angka, dan garis bawah.");
    return 1;
  }
  const withPhotos = !flag("tanpa-foto");
  const photoTarget = path.resolve(value("foto") ?? uploadDir());
  const overwrite = flag("timpa");

  const existing = await tableCounts(db);
  const hasTables = Object.keys(existing).length > 0;
  const hasPhotos = withPhotos && countFiles(photoTarget) > 0;
  if ((hasTables || hasPhotos) && !overwrite) {
    if (hasTables) console.error(`Database ${db.database} sudah berisi ${Object.keys(existing).length} tabel.`);
    if (hasPhotos) console.error(`Folder foto ${photoTarget} sudah berisi file.`);
    console.error("Tidak ada yang diubah. Tambahkan --timpa untuk menimpa (data lama dibackup dulu otomatis).");
    return 1;
  }

  if (hasTables) {
    const backupRoot = path.resolve(process.env.BACKUP_DIR || "backup");
    await mkdir(backupRoot, { recursive: true });
    const safety = await createBackup({ db, backupRoot, photoDir: withPhotos ? photoTarget : path.join(source, "__tidak_ada__") });
    console.log(`Backup otomatis isi lama sebelum ditimpa: ${safety.folder}`);
  }

  const connection = await server(db);
  try {
    if (hasTables) await connection.query(`DROP DATABASE ${quoteId(db.database)}`);
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS ${quoteId(db.database)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    await connection.end();
  }

  const { code, stderr } = await runMysqlTool(
    findMysqlTool("mysql"),
    db,
    ["--default-character-set=utf8mb4", db.database],
    { stdinFile: sqlFile },
  );
  if (code !== 0) {
    console.error(`RESTORE GAGAL (kode ${code}): ${stderr.trim() || "tanpa pesan"}`);
    return 1;
  }

  let photos = 0;
  if (withPhotos) {
    const photoSource = path.join(source, "uploads");
    if (hasPhotos) {
      const aside = `${photoTarget}.sebelum-restore-${backupName("foto", new Date()).slice(5)}`;
      await rename(photoTarget, aside);
      console.log(`Folder foto lama dipindah ke ${aside}`);
    }
    await mkdir(photoTarget, { recursive: true });
    if (existsSync(photoSource)) await cp(photoSource, photoTarget, { recursive: true });
    photos = countFiles(photoTarget);
  }

  console.log(`Restore berhasil ke database ${db.database}${withPhotos ? ` dan folder foto ${photoTarget}` : ""}.`);
  for (const [table, count] of Object.entries(await tableCounts(db))) console.log(`  ${table.padEnd(22)} ${count} baris`);
  if (withPhotos) console.log(`  foto                   ${photos} file`);
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: Error) => {
    console.error(`RESTORE GAGAL: ${error.message}`);
    process.exitCode = 1;
  });
