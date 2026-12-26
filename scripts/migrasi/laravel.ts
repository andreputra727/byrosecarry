// Inti migrasi data dari database Laravel (jastip_china) ke database Next.js (jastip_china_next).
// Dipakai oleh scripts/migrasi-laravel.ts (perintah terminal) dan tests/server/migrasi-laravel.test.ts.
//
// Jaminan:
// - Database Laravel hanya dibaca: koneksinya READ ONLY (MySQL menolak semua perintah tulis), dan checksum
//   tabel sumber dibandingkan sebelum dan sesudah. Folder foto Laravel hanya dibaca.
// - Nilai disalin apa adanya (id, kode, invoice_token, kurs_snapshot, total, tanggal, status, created_at),
//   tidak dihitung ulang. Desimal dan tanggal dibaca sebagai teks, jadi tidak ada pembulatan float atau
//   pergeseran zona waktu.
// - Aman dijalankan ulang: baris dicocokkan per id. Baris yang sama dilewati, yang berubah diperbarui.
// - Data demo (pelanggan berawalan "Demo ", aturan sama dengan `php artisan demo:clear`) tidak ikut.
// - Semua tulisan database dalam satu transaksi: gagal di tengah berarti tidak ada yang berubah.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Connection, createConnection } from "mariadb";
import sharp from "sharp";
import { PHOTO_EXTENSION, reencodeImage, sniffImage } from "../../src/lib/photo-clean";

export const DEMO_PREFIX = "Demo ";
/** Baris di tabel cache Next.js yang menandai database ini hasil migrasi (dipakai saat dijalankan ulang). */
export const MARKER_KEY = "migrasi-laravel";
/** Sama dengan `Customer::where('nama', 'like', 'Demo %')` di Laravel (collation tidak membedakan huruf besar). */
const DEMO_CUSTOMERS = `SELECT id FROM customers WHERE nama LIKE 'Demo %'`;

/** Path foto yang sah di aplikasi Next.js (sama dengan STORED di src/lib/photo.ts). */
const STORED_PHOTO = /^(katalog|pabrik)\/([A-Za-z0-9][A-Za-z0-9_-]{0,200})\.(jpg|jpeg|png|webp)$/;

type Row = Record<string, unknown>;
/** Kolom yang kosong di Laravel lalu diisi waktu pengganti (bukan kolom tabel, tidak ikut ditulis). */
const FILLED = "__diisi";

type TableSpec = {
  table: string;
  /** Kolom di database Next.js, urutan sama dengan hasil `select`. */
  columns: string[];
  /** SELECT di database Laravel, kolomnya sudah diberi nama kolom Next.js. */
  select: string;
  /** Kolom yang wajib terisi di Next.js tetapi boleh kosong di Laravel. */
  required?: string[];
};

const TABLES: TableSpec[] = [
  {
    table: "users",
    columns: ["id", "name", "email", "role", "is_active", "email_verified", "created_at", "updated_at"],
    select: `SELECT id, name, email, role, is_active, (email_verified_at IS NOT NULL) AS email_verified,
             created_at, updated_at FROM users`,
    required: ["created_at", "updated_at"],
  },
  {
    table: "customers",
    columns: ["id", "nama", "whatsapp", "alamat", "catatan", "created_at", "updated_at"],
    select: `SELECT id, nama, whatsapp, alamat, catatan, created_at, updated_at FROM customers
             WHERE id NOT IN (${DEMO_CUSTOMERS})`,
  },
  {
    table: "exchange_rates",
    columns: ["id", "rate", "source", "provider", "created_by", "fetched_at", "created_at", "updated_at"],
    select: `SELECT id, rate, source, provider, created_by, fetched_at, created_at, updated_at FROM exchange_rates`,
  },
  {
    table: "orders",
    columns: [
      "id", "kode", "invoice_token", "customer_id", "tanggal", "kurs_snapshot", "total_modal_yuan", "total_tagihan",
      "status_bayar", "nominal_dp", "status_kirim", "resi_lokal", "catatan", "created_by", "created_at", "updated_at",
    ],
    select: `SELECT id, kode, invoice_token, customer_id, tanggal, kurs_snapshot, total_modal_yuan, total_tagihan,
             status_bayar, nominal_dp, status_kirim, resi_lokal, catatan, created_by, created_at, updated_at
             FROM orders WHERE customer_id NOT IN (${DEMO_CUSTOMERS})`,
  },
  {
    table: "order_items",
    columns: [
      "id", "order_id", "nama_barang", "harga_yuan", "qty", "fee_persen", "ongkir_idr", "harga_satuan_idr",
      "subtotal_idr", "created_at", "updated_at",
    ],
    select: `SELECT id, order_id, nama_barang, harga_yuan, qty, fee_persen, ongkir_idr, harga_satuan_idr,
             subtotal_idr, created_at, updated_at FROM order_items
             WHERE order_id IN (SELECT id FROM orders WHERE customer_id NOT IN (${DEMO_CUSTOMERS}))`,
  },
  {
    table: "catalog_items",
    columns: [
      "id", "foto", "kategori", "judul", "supplier", "wechat", "harga_modal_yuan", "harga_jual_idr", "link_china",
      "created_at", "updated_at",
    ],
    select: `SELECT id, foto, kategori, judul, supplier, wechat, harga_modal_yuan, harga_jual_idr, link_china,
             created_at, updated_at FROM catalog_items`,
  },
  {
    table: "factory_visits",
    columns: [
      "id", "foto", "kategori_industri", "status_negosiasi", "nama_pabrik", "wechat", "tanggal_visit", "pic_user_id",
      "alamat", "moq", "catatan", "created_at", "updated_at",
    ],
    select: `SELECT id, foto, kategori_industri, status_negosiasi, nama_pabrik, wechat, tanggal_visit, pic_user_id,
             alamat, moq, catatan, created_at, updated_at FROM factory_visits`,
  },
];

/** Tabel Laravel yang sengaja tidak dipindahkan. */
export const SKIPPED_TABLES = {
  sessions: "sesi login lama; semua orang login ulang sekali",
  cache: "cache kurs dan batas percobaan, dibuat ulang otomatis",
  "cache_locks, jobs, job_batches, failed_jobs": "antrian Laravel, tidak dipakai",
  password_reset_tokens: "fitur lupa password lewat email tidak ada",
  migrations: "riwayat migrasi Laravel; Next.js memakai _prisma_migrations",
} as const;

export type DbTarget = { host: string; port: number; user: string; password: string; database: string };

export function parseDatabaseUrl(raw: string): DbTarget {
  const url = new URL(raw);
  return {
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
  };
}

export type MigrationOptions = {
  source: DbTarget;
  target: DbTarget;
  /** Folder storage/app/public milik Laravel. */
  sourcePhotoDir: string;
  /** Folder foto Next.js (UPLOAD_DIR). */
  targetPhotoDir: string;
  dryRun: boolean;
  /** Waktu pengganti untuk kolom wajib yang kosong di Laravel (bawaan: sekarang). */
  now?: Date;
};

export type TableReport = {
  table: string;
  source: number;
  targetBefore: number;
  insert: number;
  update: number;
  same: number;
};

export type PhotoReport = {
  path: string;
  status: "disalin" | "sudah-ada" | "file-sumber-tidak-ada" | "path-tidak-sah" | "gagal";
  hadMetadata?: boolean;
  detail?: string;
};

export type Summary = {
  rows: Record<string, number>;
  totalTagihan: string;
  totalModalYuan: string;
  totalProfit: string;
  totalNominalDp: string;
  statusBayar: Record<string, number>;
  statusKirim: Record<string, number>;
  checksums: Record<string, string>;
};

export type MigrationReport = {
  dryRun: boolean;
  source: string;
  target: string;
  demo: { customers: number; orders: number; orderItems: number };
  tables: TableReport[];
  accounts: { insert: number; update: number; same: number };
  filledTimestamps: number;
  photos: PhotoReport[];
  /** Baris di database tujuan yang tidak berasal dari Laravel. Migrasi ditolak bila ada. */
  foreignRows: Record<string, number>;
  autoIncrement: Record<string, number>;
  sourceUnchanged: boolean;
  verification?: { source: Summary; target: Summary; equal: boolean; differences: string[] };
  aborted?: string;
};

const quoteId = (name: string) => "`" + name.replace(/`/g, "``") + "`";

async function connect(db: DbTarget, readOnly: boolean): Promise<Connection> {
  const connection = await createConnection({
    host: db.host,
    port: db.port,
    user: db.user,
    password: db.password,
    database: db.database,
    // Desimal sebagai teks (bawaan konektor 3.x) dan tanggal sebagai teks: disalin persis tanpa konversi.
    dateStrings: true,
    multipleStatements: false,
  });
  // Kolom TIMESTAMP dibaca dan ditulis dalam UTC di kedua sisi, sama dengan src/lib/db.ts.
  await connection.query("SET time_zone = '+00:00'");
  if (readOnly) {
    await connection.query("SET SESSION TRANSACTION READ ONLY");
    // Satu snapshot yang konsisten untuk semua tabel sumber.
    await connection.query("START TRANSACTION READ ONLY");
  }
  return connection;
}

/** Nilai kanonik untuk dibandingkan: semua angka, desimal, tanggal, dan boolean menjadi teks. */
const canonical = (value: unknown) => (value === null || value === undefined ? null : String(value));
const rowKey = (row: Row, columns: string[]) => JSON.stringify(columns.map((column) => canonical(row[column])));

function checksum(rows: Row[], columns: string[]) {
  const lines = rows.map((row) => rowKey(row, columns)).sort();
  return createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 16);
}

async function sourceTableChecksums(connection: Connection) {
  const rows: Row[] = await connection.query(
    "CHECKSUM TABLE users, customers, exchange_rates, orders, order_items, catalog_items, factory_visits",
  );
  return JSON.stringify(rows.map((row) => [row.Table, canonical(row.Checksum)]));
}

async function autoIncrementOf(connection: Connection, table: string) {
  const [row]: Row[] = await connection.query(`SHOW CREATE TABLE ${quoteId(table)}`);
  const match = /AUTO_INCREMENT=(\d+)/.exec(String(row["Create Table"]));
  return match ? Number(match[1]) : 1;
}

/** Ringkasan untuk laporan verifikasi, dari baris yang sudah dipilih (sisi Laravel: tanpa data demo). */
async function summarize(connection: Connection, rowsByTable: Record<string, Row[]>): Promise<Summary> {
  const orders = rowsByTable.orders;
  // Hitung dengan desimal MySQL (bukan float JS) supaya hasilnya persis.
  const ids = orders.map((order) => String(order.id));
  let totals: Row = { tagihan: "0.00", modal: "0.00", profit: "0.00", dp: "0.00" };
  if (ids.length > 0) {
    const placeholders = ids.map(() => "?").join(",");
    [totals] = await connection.query(
      `SELECT COALESCE(SUM(o.total_tagihan), 0) AS tagihan,
              COALESCE(SUM(o.total_modal_yuan), 0) AS modal,
              COALESCE(SUM(o.total_tagihan - o.total_modal_yuan * o.kurs_snapshot
                - COALESCE((SELECT SUM(i.ongkir_idr) FROM order_items i WHERE i.order_id = o.id), 0)), 0) AS profit,
              COALESCE(SUM(CASE WHEN o.status_bayar = 'DP' THEN o.nominal_dp ELSE 0 END), 0) AS dp
       FROM orders o WHERE o.id IN (${placeholders})`,
      ids,
    );
  }
  const count = (key: string) =>
    orders.reduce<Record<string, number>>((acc, order) => {
      const value = String(order[key]);
      acc[value] = (acc[value] ?? 0) + 1;
      return acc;
    }, {});
  const sortKeys = (record: Record<string, number>) =>
    Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));

  return {
    rows: Object.fromEntries(Object.entries(rowsByTable).map(([table, rows]) => [table, rows.length])),
    totalTagihan: canonical(totals.tagihan)!,
    totalModalYuan: canonical(totals.modal)!,
    totalProfit: canonical(totals.profit)!,
    totalNominalDp: canonical(totals.dp)!,
    statusBayar: sortKeys(count("status_bayar")),
    statusKirim: sortKeys(count("status_kirim")),
    checksums: Object.fromEntries(
      Object.entries(rowsByTable).map(([table, rows]) => [
        table,
        checksum(rows, table === "accounts" ? ACCOUNT_COLUMNS : TABLES.find((spec) => spec.table === table)!.columns),
      ]),
    ),
  } satisfies Summary;
}

const ACCOUNT_COLUMNS = ["user_id", "provider_id", "account_id", "password"];

async function readTarget(connection: Connection, spec: TableSpec) {
  return (await connection.query(
    `SELECT ${spec.columns.map(quoteId).join(", ")} FROM ${quoteId(spec.table)}`,
  )) as Row[];
}

async function readTargetAccounts(connection: Connection) {
  return (await connection.query(
    `SELECT id, user_id, provider_id, account_id, password FROM accounts WHERE provider_id = 'credential'`,
  )) as Row[];
}

function compareSummaries(source: Summary, target: Summary) {
  const differences: string[] = [];
  const flat = (summary: Summary) => ({
    ...Object.fromEntries(Object.entries(summary.rows).map(([k, v]) => [`baris ${k}`, v])),
    "total tagihan": summary.totalTagihan,
    "total modal yuan": summary.totalModalYuan,
    "total profit": summary.totalProfit,
    "total nominal DP": summary.totalNominalDp,
    ...Object.fromEntries(Object.entries(summary.statusBayar).map(([k, v]) => [`status bayar ${k}`, v])),
    ...Object.fromEntries(Object.entries(summary.statusKirim).map(([k, v]) => [`status kirim ${k}`, v])),
    ...Object.fromEntries(Object.entries(summary.checksums).map(([k, v]) => [`checksum ${k}`, v])),
  });
  const a = flat(source) as Record<string, unknown>;
  const b = flat(target) as Record<string, unknown>;
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (String(a[key] ?? "-") !== String(b[key] ?? "-")) differences.push(`${key}: Laravel ${a[key] ?? "-"}, Next.js ${b[key] ?? "-"}`);
  }
  return differences;
}

const toMysqlTimestamp = (date: Date) => date.toISOString().slice(0, 19).replace("T", " ");

/** Salin satu foto: dibersihkan dari EXIF/GPS. File sumber tidak diubah; file tujuan yang sudah ada tidak ditimpa. */
async function copyPhoto(relative: string, options: MigrationOptions): Promise<PhotoReport> {
  if (!STORED_PHOTO.test(relative)) return { path: relative, status: "path-tidak-sah" };
  const sourceFile = path.join(options.sourcePhotoDir, ...relative.split("/"));
  const targetFile = path.join(options.targetPhotoDir, ...relative.split("/"));
  if (!existsSync(sourceFile)) return { path: relative, status: "file-sumber-tidak-ada" };
  if (existsSync(targetFile)) return { path: relative, status: "sudah-ada" };

  try {
    const bytes = await readFile(sourceFile);
    const meta = await sharp(bytes).metadata();
    const hadMetadata = Boolean(meta.exif || meta.xmp || meta.iptc || meta.icc);
    const extension = relative.split(".").pop()!;
    const kind = extension === "png" ? "png" : extension === "webp" ? "webp" : "jpeg";
    if (!sniffImage(bytes) || !(sniffImage(bytes)! in PHOTO_EXTENSION)) {
      return { path: relative, status: "gagal", detail: "isi file bukan JPG/PNG/WEBP" };
    }
    const clean = await reencodeImage(bytes, kind);
    if (!options.dryRun) {
      await mkdir(path.dirname(targetFile), { recursive: true });
      await writeFile(targetFile, clean, { flag: "wx" });
    }
    return { path: relative, status: "disalin", hadMetadata };
  } catch (error) {
    return { path: relative, status: "gagal", detail: (error as Error).message };
  }
}

export async function migrate(options: MigrationOptions): Promise<MigrationReport> {
  if (options.source.host === options.target.host && options.source.port === options.target.port &&
      options.source.database === options.target.database) {
    throw new Error("Database sumber dan tujuan sama. Migrasi dibatalkan.");
  }
  const source = await connect(options.source, true);
  let target: Connection | undefined;
  try {
    target = await connect(options.target, false);
    const checksumBefore = await sourceTableChecksums(source);

    const [demo]: Row[] = await source.query(
      `SELECT (SELECT COUNT(*) FROM customers WHERE id IN (${DEMO_CUSTOMERS})) AS customers,
              (SELECT COUNT(*) FROM orders WHERE customer_id IN (${DEMO_CUSTOMERS})) AS orders,
              (SELECT COUNT(*) FROM order_items WHERE order_id IN
                 (SELECT id FROM orders WHERE customer_id IN (${DEMO_CUSTOMERS}))) AS orderItems`,
    );

    const now = toMysqlTimestamp(options.now ?? new Date());
    let filledTimestamps = 0;
    const sourceRows: Record<string, Row[]> = {};
    for (const spec of TABLES) {
      const rows: Row[] = await source.query(spec.select);
      for (const row of rows) {
        for (const column of spec.required ?? []) {
          if (row[column] === null) {
            row[column] = row.created_at ?? row.updated_at ?? now;
            row[FILLED] = [...((row[FILLED] as string[] | undefined) ?? []), column];
            filledTimestamps++;
          }
        }
      }
      sourceRows[spec.table] = rows;
    }
    const users: Row[] = await source.query("SELECT id, password FROM users");
    const passwords = new Map(users.map((user) => [String(user.id), String(user.password)]));
    for (const user of sourceRows.users) {
      if (Number(user.id) > 4294967295) throw new Error(`users.id ${user.id} terlalu besar untuk Next.js (INT UNSIGNED).`);
    }

    // Penanda bahwa database tujuan pernah diisi skrip ini. Tanpa penanda, semua baris yang sudah ada dianggap
    // bukan dari Laravel (mis. akun seeder atau kurs yang diambil Next.js), walau id-nya kebetulan sama.
    const [marker]: Row[] = await target.query("SELECT value FROM cache WHERE `key` = ?", [MARKER_KEY]);
    const migratedBefore = Boolean(marker);

    // Rencana per tabel + baris asing di tujuan.
    const tables: TableReport[] = [];
    const foreignRows: Record<string, number> = {};
    const writes: { spec: TableSpec; rows: Row[] }[] = [];
    for (const spec of TABLES) {
      const existing = await readTarget(target, spec);
      const existingById = new Map(existing.map((row) => [String(row.id), row]));
      // Waktu pengganti yang dulu diisi dipertahankan, jadi menjalankan ulang tidak mengubah apa pun.
      for (const row of sourceRows[spec.table]) {
        const previous = existingById.get(String(row.id));
        for (const column of (row[FILLED] as string[] | undefined) ?? []) {
          if (previous && previous[column] !== null) row[column] = previous[column];
        }
      }
      const byId = new Map(existing.map((row) => [String(row.id), rowKey(row, spec.columns)]));
      const sourceIds = new Set(sourceRows[spec.table].map((row) => String(row.id)));
      const foreign = migratedBefore
        ? existing.filter((row) => !sourceIds.has(String(row.id))).length
        : existing.length;
      if (foreign > 0) foreignRows[spec.table] = foreign;

      const pending: Row[] = [];
      let insert = 0;
      let update = 0;
      let same = 0;
      for (const row of sourceRows[spec.table]) {
        const current = byId.get(String(row.id));
        if (current === undefined) {
          insert++;
          pending.push(row);
        } else if (current !== rowKey(row, spec.columns)) {
          update++;
          pending.push(row);
        } else same++;
      }
      tables.push({ table: spec.table, source: sourceRows[spec.table].length, targetBefore: existing.length, insert, update, same });
      writes.push({ spec, rows: pending });
    }

    const existingAccounts = await readTargetAccounts(target);
    const accountsByUser = new Map(existingAccounts.map((row) => [String(row.user_id), row]));
    const migratedUserIds = new Set(sourceRows.users.map((row) => String(row.id)));
    const foreignAccounts = migratedBefore
      ? existingAccounts.filter((row) => !migratedUserIds.has(String(row.user_id))).length
      : existingAccounts.length;
    if (foreignAccounts > 0) foreignRows.accounts = foreignAccounts;
    const accounts = { insert: 0, update: 0, same: 0 };
    const accountWrites: { userId: string; existingId?: unknown }[] = [];
    for (const user of sourceRows.users) {
      const id = String(user.id);
      const current = accountsByUser.get(id);
      if (!current) {
        accounts.insert++;
        accountWrites.push({ userId: id });
      } else if (current.password !== passwords.get(id) || current.account_id !== id) {
        accounts.update++;
        accountWrites.push({ userId: id, existingId: current.id });
      } else accounts.same++;
    }

    // Foto katalog dan kunjungan pabrik.
    const photoPaths = [...sourceRows.catalog_items, ...sourceRows.factory_visits]
      .map((row) => row.foto)
      .filter((foto): foto is string => typeof foto === "string" && foto !== "");

    const report: MigrationReport = {
      dryRun: options.dryRun,
      source: options.source.database,
      target: options.target.database,
      demo: { customers: Number(demo.customers), orders: Number(demo.orders), orderItems: Number(demo.orderItems) },
      tables,
      accounts,
      filledTimestamps,
      photos: [],
      foreignRows,
      autoIncrement: {},
      sourceUnchanged: true,
    };

    if (Object.keys(foreignRows).length > 0) {
      report.aborted =
        "Database tujuan berisi data yang tidak berasal dari Laravel. Kosongkan dulu (lihat docs/PERPINDAHAN.md), " +
        "supaya data tidak tercampur dan hasil verifikasi bisa dibandingkan.";
    }

    for (const relative of photoPaths) {
      report.photos.push(await copyPhoto(relative, { ...options, dryRun: options.dryRun || Boolean(report.aborted) }));
    }

    if (!options.dryRun && !report.aborted) {
      await target.beginTransaction();
      try {
        for (const { spec, rows } of writes) {
          if (rows.length === 0) continue;
          const columns = spec.columns.map(quoteId).join(", ");
          const placeholders = spec.columns.map(() => "?").join(", ");
          const updates = spec.columns
            .filter((column) => column !== "id")
            .map((column) => `${quoteId(column)} = VALUES(${quoteId(column)})`)
            .join(", ");
          await target.batch(
            `INSERT INTO ${quoteId(spec.table)} (${columns}) VALUES (${placeholders}) ON DUPLICATE KEY UPDATE ${updates}`,
            rows.map((row) => spec.columns.map((column) => row[column] ?? null)),
          );
        }
        for (const write of accountWrites) {
          const user = sourceRows.users.find((row) => String(row.id) === write.userId)!;
          const password = passwords.get(write.userId)!;
          if (write.existingId === undefined) {
            await target.query(
              `INSERT INTO accounts (account_id, provider_id, user_id, password, created_at, updated_at)
               VALUES (?, 'credential', ?, ?, ?, ?)`,
              [write.userId, write.userId, password, user.created_at, user.updated_at],
            );
          } else {
            await target.query("UPDATE accounts SET account_id = ?, password = ?, updated_at = ? WHERE id = ?", [
              write.userId,
              password,
              user.updated_at,
              write.existingId,
            ]);
          }
        }
        await target.query(
          "INSERT INTO cache (`key`, value, expiration) VALUES (?, ?, 2147483647) ON DUPLICATE KEY UPDATE value = VALUES(value)",
          [MARKER_KEY, JSON.stringify({ sumber: options.source.database, waktu: now })],
        );
        await target.commit();
      } catch (error) {
        await target.rollback();
        throw error;
      }

      // Nomor berikutnya melanjutkan Laravel, jadi id dan kode JST-CN yang pernah dipakai (termasuk pesanan
      // demo yang tidak dipindahkan) tidak dipakai ulang untuk pesanan baru.
      for (const spec of TABLES) {
        const next = Math.max(await autoIncrementOf(source, spec.table), await autoIncrementOf(target, spec.table));
        await target.query(`ALTER TABLE ${quoteId(spec.table)} AUTO_INCREMENT = ${next}`);
        report.autoIncrement[spec.table] = next;
      }
    }

    report.sourceUnchanged = checksumBefore === (await sourceTableChecksums(source));

    // Verifikasi: data Laravel di luar demo dibandingkan dengan isi database Next.js.
    if (!options.dryRun && !report.aborted) {
      const targetRows: Record<string, Row[]> = {};
      for (const spec of TABLES) targetRows[spec.table] = await readTarget(target, spec);
      targetRows.accounts = await readTargetAccounts(target);
      const sourceWithAccounts = {
        ...sourceRows,
        accounts: sourceRows.users.map((user) => ({
          user_id: user.id,
          provider_id: "credential",
          account_id: String(user.id),
          password: passwords.get(String(user.id)),
        })),
      };
      const sourceSummary = await summarizeOn(source, sourceWithAccounts);
      const targetSummary = await summarizeOn(target, targetRows);
      const differences = compareSummaries(sourceSummary, targetSummary);
      report.verification = { source: sourceSummary, target: targetSummary, equal: differences.length === 0, differences };
    }
    return report;
  } finally {
    await source.query("ROLLBACK").catch(() => undefined);
    await source.end();
    await target?.end();
  }
}

/** Ringkasan dari baris yang sudah dibaca; total dihitung oleh MySQL di database masing-masing. */
async function summarizeOn(connection: Connection, rows: Record<string, Row[]>) {
  return summarize(connection, rows);
}

/** Ringkasan sisi Laravel tanpa menulis apa pun, untuk laporan dry-run. */
export async function sourceSummary(db: DbTarget) {
  const connection = await connect(db, true);
  try {
    const rows: Record<string, Row[]> = {};
    for (const spec of TABLES) rows[spec.table] = await connection.query(spec.select);
    const users: Row[] = await connection.query("SELECT id, password FROM users");
    rows.accounts = users.map((user) => ({
      user_id: user.id,
      provider_id: "credential",
      account_id: String(user.id),
      password: user.password,
    }));
    return await summarize(connection, rows);
  } finally {
    await connection.query("ROLLBACK").catch(() => undefined);
    await connection.end();
  }
}
