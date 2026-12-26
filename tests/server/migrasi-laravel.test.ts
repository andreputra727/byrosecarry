import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import { type Connection, createConnection } from "mariadb";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { login } from "@/app/login/actions";
import { prisma } from "@/lib/db";
import { type DbTarget, migrate, parseDatabaseUrl } from "../../scripts/migrasi/laravel";
import { navigationOf } from "../helpers/session";

// Langkah 9: migrasi data Laravel → Next.js. Sumbernya database tiruan berstruktur sama dengan Laravel
// (bukan database jastip_china asli), diisi data sintetis termasuk pelanggan demo.

const SOURCE_DB = "jastip_china_sumber_test";
const target: DbTarget = parseDatabaseUrl(process.env.DATABASE_URL!);
const source: DbTarget = { ...target, database: SOURCE_DB };
const PASSWORD_LAMA = "password-lama-123";
const PHOTO = "katalog/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd.jpg";

// Struktur tabel Laravel (database/migrations), cukup kolom dan kunci yang dipakai migrasi.
const LARAVEL_DDL = [
  `CREATE TABLE users (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE, role ENUM('admin','tim') NOT NULL DEFAULT 'tim', is_active TINYINT(1) NOT NULL DEFAULT 1,
    email_verified_at TIMESTAMP NULL, password VARCHAR(255) NOT NULL, remember_token VARCHAR(100) NULL,
    created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL)`,
  `CREATE TABLE customers (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, nama VARCHAR(255) NOT NULL,
    whatsapp VARCHAR(20) NOT NULL UNIQUE, alamat TEXT NULL, catatan TEXT NULL, created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL)`,
  `CREATE TABLE exchange_rates (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, rate DECIMAL(12,4) NOT NULL,
    source ENUM('api','manual') NOT NULL, provider VARCHAR(255) NULL, created_by BIGINT UNSIGNED NULL,
    fetched_at TIMESTAMP NOT NULL, created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL)`,
  `CREATE TABLE orders (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, kode VARCHAR(20) NOT NULL UNIQUE,
    invoice_token VARCHAR(64) NULL UNIQUE, customer_id BIGINT UNSIGNED NOT NULL, tanggal DATE NOT NULL,
    kurs_snapshot DECIMAL(12,4) NOT NULL, total_modal_yuan DECIMAL(14,2) NOT NULL DEFAULT 0, total_tagihan DECIMAL(15,2) NOT NULL DEFAULT 0,
    status_bayar ENUM('BELUM_LUNAS','DP','LUNAS','DIBATALKAN','REFUNDED') NOT NULL DEFAULT 'BELUM_LUNAS', nominal_dp DECIMAL(15,2) NULL,
    status_kirim ENUM('PENDING_SOURCING','BARANG_DIAMANKAN','MASUK_KOPER','TIBA_DI_INDONESIA','KIRIM_KE_KURIR_LOKAL','SELESAI') NOT NULL DEFAULT 'PENDING_SOURCING',
    resi_lokal VARCHAR(255) NULL, catatan TEXT NULL, created_by BIGINT UNSIGNED NULL, created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL)`,
  `CREATE TABLE order_items (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, order_id BIGINT UNSIGNED NOT NULL,
    nama_barang VARCHAR(255) NOT NULL, harga_yuan DECIMAL(12,2) NOT NULL, qty INT UNSIGNED NOT NULL, fee_persen DECIMAL(5,2) NOT NULL,
    ongkir_idr DECIMAL(15,2) NOT NULL DEFAULT 0, harga_satuan_idr DECIMAL(15,2) NOT NULL, subtotal_idr DECIMAL(15,2) NOT NULL,
    created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL)`,
  `CREATE TABLE catalog_items (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, foto VARCHAR(255) NULL, kategori VARCHAR(255) NOT NULL,
    judul VARCHAR(255) NOT NULL, supplier VARCHAR(255) NULL, wechat VARCHAR(255) NULL, harga_modal_yuan DECIMAL(12,2) NOT NULL,
    harga_jual_idr DECIMAL(15,2) NULL, link_china TEXT NULL, created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL)`,
  `CREATE TABLE factory_visits (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, foto VARCHAR(255) NULL,
    kategori_industri VARCHAR(255) NOT NULL, status_negosiasi VARCHAR(30) NOT NULL, nama_pabrik VARCHAR(255) NOT NULL,
    wechat VARCHAR(255) NULL, tanggal_visit DATE NOT NULL, pic_user_id BIGINT UNSIGNED NULL, alamat TEXT NULL, moq VARCHAR(255) NULL,
    catatan TEXT NULL, created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL)`,
];

let server: Connection;
let sourcePhotoDir: string;
let targetPhotoDir: string;
let tempRoot: string;

async function sourceQuery(sql: string, values?: unknown[]) {
  return server.query(sql.replaceAll("{s}", `\`${SOURCE_DB}\``), values);
}

async function seedSource() {
  for (const table of ["order_items", "orders", "customers", "exchange_rates", "catalog_items", "factory_visits", "users"]) {
    await sourceQuery(`DELETE FROM {s}.${table}`);
  }
  await sourceQuery("SET time_zone = '+00:00'");
  // Hash buatan Laravel memakai awalan $2y$.
  const hash = (await bcrypt.hash(PASSWORD_LAMA, 4)).replace(/^\$2b\$/, "$2y$");
  await sourceQuery(
    `INSERT INTO {s}.users VALUES
      (22, 'Pemilik', 'admin@contoh.test', 'admin', 1, '2026-01-01 00:00:00', ?, NULL, '2026-01-01 00:00:00', '2026-01-02 00:00:00'),
      (23, 'Staf', 'staf@contoh.test', 'tim', 0, NULL, ?, NULL, NULL, NULL)`,
    [hash, hash],
  );
  await sourceQuery(
    `INSERT INTO {s}.customers VALUES
      (1, 'Pelanggan Asli', '6281200000001', 'Jl. Contoh', NULL, '2026-02-01 03:00:00', '2026-02-01 03:00:00'),
      (2, 'Demo Satu', '6281200000002', NULL, NULL, NULL, NULL),
      (3, 'demo dua', '6281200000003', NULL, NULL, NULL, NULL),
      (4, 'Demonstran Bukan Demo', '6281200000004', NULL, NULL, NULL, NULL)`,
  );
  await sourceQuery(
    `INSERT INTO {s}.exchange_rates VALUES
      (5, 2250.1234, 'api', 'open.er-api.com', NULL, '2026-03-01 07:00:00', '2026-03-01 07:00:00', '2026-03-01 07:00:00'),
      (6, 2300.0000, 'manual', NULL, 22, '2026-03-02 08:00:00', '2026-03-02 08:00:00', '2026-03-02 08:00:00')`,
  );
  await sourceQuery(
    `INSERT INTO {s}.orders VALUES
      (1, 'JST-CN-0001', 'tokenasli0001', 1, '2026-03-31', 2250.1234, 10.50, 30000.25, 'DP', 10000.00, 'MASUK_KOPER', NULL, 'catatan', 22, '2026-03-31 16:59:59', '2026-04-01 01:00:00'),
      (2, 'JST-CN-0002', 'tokendemo0002', 2, '2026-04-01', 2250.0000, 5.00, 15000.00, 'LUNAS', NULL, 'SELESAI', 'RESI1', NULL, 22, '2026-04-01 00:00:00', '2026-04-01 00:00:00'),
      (3, 'JST-CN-0003', 'tokendemo0003', 3, '2026-04-02', 2250.0000, 5.00, 15000.00, 'LUNAS', NULL, 'SELESAI', NULL, NULL, 22, NULL, NULL),
      (4, 'JST-CN-0004', NULL, 4, '2026-04-03', 2300.0000, 1.00, 2848.00, 'LUNAS', NULL, 'SELESAI', NULL, NULL, 23, NULL, NULL)`,
  );
  await sourceQuery(
    `INSERT INTO {s}.order_items VALUES
      (1, 1, 'Tas', 10.50, 1, 10.00, 4000.00, 26000.25, 30000.25, NULL, NULL),
      (2, 2, 'Demo barang', 5.00, 1, 0.00, 0.00, 15000.00, 15000.00, NULL, NULL),
      (3, 3, 'Demo barang', 5.00, 1, 0.00, 0.00, 15000.00, 15000.00, NULL, NULL),
      (4, 4, 'Sepatu', 1.00, 1, 0.00, 548.00, 2300.00, 2848.00, NULL, NULL)`,
  );
  await sourceQuery(
    `INSERT INTO {s}.catalog_items VALUES (7, ?, 'Tas', 'Tas kulit', 'Supplier', 'wx1', 50.00, 250000.00, 'https://contoh.test', NULL, NULL)`,
    [PHOTO],
  );
  await sourceQuery(
    `INSERT INTO {s}.factory_visits VALUES (3, NULL, 'Tekstil', 'NEGOSIASI', 'Pabrik A', NULL, '2026-05-05', 23, NULL, '100 pcs', NULL, NULL, NULL)`,
  );
  // Laravel pernah memakai id sampai 30 (data yang sudah dihapus): nomor pesanan baru harus melanjutkannya.
  await sourceQuery("ALTER TABLE {s}.orders AUTO_INCREMENT = 31");
}

/** Foto JPG dengan EXIF berisi lokasi GPS, seperti foto dari HP. */
async function photoWithGps() {
  return sharp({ create: { width: 40, height: 30, channels: 3, background: "#d5306d" } })
    .jpeg()
    .withExif({ IFD0: { Make: "HP Contoh" }, IFD3: { GPSLatitudeRef: "S", GPSLatitude: "6/1 10/1 0/1" } })
    .toBuffer();
}

const run = (dryRun = false) => migrate({ source, target, sourcePhotoDir, targetPhotoDir, dryRun });

async function sourceChecksum() {
  const rows = await sourceQuery(
    "CHECKSUM TABLE {s}.users, {s}.customers, {s}.exchange_rates, {s}.orders, {s}.order_items, {s}.catalog_items, {s}.factory_visits",
  );
  return JSON.stringify(rows.map((row: Record<string, unknown>) => String(row.Checksum)));
}

beforeAll(async () => {
  server = await createConnection({ host: target.host, port: target.port, user: target.user, password: target.password, dateStrings: true });
  await server.query(`DROP DATABASE IF EXISTS \`${SOURCE_DB}\``);
  await server.query(`CREATE DATABASE \`${SOURCE_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  for (const ddl of LARAVEL_DDL) await server.query(ddl.replace("CREATE TABLE ", `CREATE TABLE \`${SOURCE_DB}\`.`));
});

afterAll(async () => {
  await server.query(`DROP DATABASE IF EXISTS \`${SOURCE_DB}\``);
  await server.end();
});

beforeEach(async () => {
  await seedSource();
  tempRoot = await mkdtemp(path.join(os.tmpdir(), "jastip-migrasi-"));
  sourcePhotoDir = path.join(tempRoot, "laravel-public");
  targetPhotoDir = path.join(tempRoot, "uploads");
  await mkdir(path.join(sourcePhotoDir, "katalog"), { recursive: true });
  await writeFile(path.join(sourcePhotoDir, PHOTO), await photoWithGps());
  return () => rm(tempRoot, { recursive: true, force: true });
});

describe("Migrasi data Laravel (langkah 9)", () => {
  it("--dry-run hanya melapor: database dan folder foto Next.js tidak berubah", async () => {
    const report = await run(true);

    expect(report.tables.find((t) => t.table === "orders")).toMatchObject({ source: 2, insert: 2 });
    expect(report.photos).toEqual([expect.objectContaining({ path: PHOTO, status: "disalin", hadMetadata: true })]);
    expect(await prisma.order.count()).toBe(0);
    expect(await prisma.user.count()).toBe(0);
    await expect(readFile(path.join(targetPhotoDir, PHOTO))).rejects.toThrow();
  });

  it("menyalin id, kode, invoice_token, kurs_snapshot, total, tanggal, status, dan waktu apa adanya", async () => {
    const report = await run();

    expect(report.aborted).toBeUndefined();
    const order = await prisma.order.findUniqueOrThrow({ where: { id: BigInt(1) } });
    expect(order).toMatchObject({
      kode: "JST-CN-0001",
      invoiceToken: "tokenasli0001",
      statusBayar: "DP",
      statusKirim: "MASUK_KOPER",
      createdBy: 22,
    });
    expect(order.kursSnapshot.toString()).toBe("2250.1234");
    expect(order.totalTagihan.toString()).toBe("30000.25");
    expect(order.totalModalYuan.toString()).toBe("10.5");
    expect(order.nominalDp?.toString()).toBe("10000");
    expect(order.tanggal.toISOString().slice(0, 10)).toBe("2026-03-31");
    expect(order.createdAt?.toISOString()).toBe("2026-03-31T16:59:59.000Z");
    const item = await prisma.orderItem.findUniqueOrThrow({ where: { id: BigInt(1) } });
    expect(item.hargaSatuanIdr.toString()).toBe("26000.25");
    expect((await prisma.exchangeRate.findMany({ orderBy: { id: "asc" } })).map((r) => [r.id, r.rate.toString(), r.createdBy])).toEqual([
      [BigInt(5), "2250.1234", null],
      [BigInt(6), "2300", 22],
    ]);
    expect(await prisma.factoryVisit.findUniqueOrThrow({ where: { id: BigInt(3) } })).toMatchObject({ picUserId: 23 });
    const users = await prisma.user.findMany({ orderBy: { id: "asc" } });
    expect(users.map((u) => [u.id, u.role, u.isActive, u.emailVerified])).toEqual([
      [22, "admin", true, true],
      [23, "tim", false, false],
    ]);
    // Kolom wajib di Next.js yang kosong di Laravel diisi, bukan dibiarkan gagal.
    expect(users[1].createdAt).toBeInstanceOf(Date);
  });

  it("data demo tidak dipindahkan; nama seperti 'Demonstran Bukan Demo' tetap ikut", async () => {
    const report = await run();

    expect(report.demo).toEqual({ customers: 2, orders: 2, orderItems: 2 });
    expect((await prisma.customer.findMany({ orderBy: { id: "asc" } })).map((c) => c.nama)).toEqual([
      "Pelanggan Asli",
      "Demonstran Bukan Demo",
    ]);
    expect((await prisma.order.findMany({ orderBy: { id: "asc" } })).map((o) => o.kode)).toEqual(["JST-CN-0001", "JST-CN-0004"]);
    expect(await prisma.orderItem.count()).toBe(2);
  });

  it("password lama tetap bisa dipakai login; akun nonaktif tetap tidak bisa", async () => {
    await run();

    const account = await prisma.account.findFirstOrThrow({ where: { userId: 22, providerId: "credential" } });
    expect(account.password).toMatch(/^\$2y\$/);
    const nav = await navigationOf(() => login({ email: "admin@contoh.test", password: PASSWORD_LAMA, remember: false }));
    expect(nav).toEqual(expect.objectContaining({ kind: "redirect", url: "/dashboard" }));
    expect(await prisma.session.count({ where: { userId: 22 } })).toBe(1);

    await navigationOf(() => login({ email: "staf@contoh.test", password: PASSWORD_LAMA, remember: false }));
    expect(await prisma.session.count({ where: { userId: 23 } })).toBe(0);
  });

  it("aman dijalankan ulang: tidak dobel, perubahan di Laravel ikut diperbarui", async () => {
    await run();
    const second = await run();
    expect(second.tables.every((t) => t.insert === 0 && t.update === 0)).toBe(true);
    expect(second.accounts).toEqual({ insert: 0, update: 0, same: 2 });
    expect(second.photos[0].status).toBe("sudah-ada");
    expect(await prisma.order.count()).toBe(2);
    expect(await prisma.account.count()).toBe(2);

    await sourceQuery("UPDATE {s}.orders SET status_bayar = 'LUNAS', nominal_dp = NULL WHERE id = 1");
    const third = await run();
    expect(third.tables.find((t) => t.table === "orders")).toMatchObject({ update: 1, insert: 0 });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: BigInt(1) } })).statusBayar).toBe("LUNAS");
    expect(third.verification?.equal).toBe(true);
  });

  it("laporan verifikasi: jumlah baris, total tagihan, modal, profit, dan status sama di kedua database", async () => {
    const report = await run();

    expect(report.verification?.equal).toBe(true);
    expect(report.verification?.differences).toEqual([]);
    expect(report.verification?.source).toMatchObject({
      rows: { users: 2, customers: 2, orders: 2, order_items: 2, accounts: 2 },
      totalTagihan: "32848.25",
      totalModalYuan: "11.50",
      // (30000,25 − 10,5 × 2250,1234 − 4000) + (2848 − 1 × 2300 − 548)
      totalProfit: "2373.954300",
      statusBayar: { DP: 1, LUNAS: 1 },
      statusKirim: { MASUK_KOPER: 1, SELESAI: 1 },
    });
    expect(report.verification?.target.totalProfit).toBe("2373.954300");
  });

  it("database Laravel hanya dibaca: checksum sama, koneksi sumber menolak perintah tulis", async () => {
    const before = await sourceChecksum();
    const report = await run();
    expect(report.sourceUnchanged).toBe(true);
    expect(await sourceChecksum()).toBe(before);

    // Koneksi yang dipakai skrip: READ ONLY, jadi tulisan apa pun ditolak MySQL.
    const readOnly = await createConnection({ ...source });
    await readOnly.query("SET SESSION TRANSACTION READ ONLY");
    await readOnly.query("START TRANSACTION READ ONLY");
    await expect(readOnly.query("DELETE FROM customers")).rejects.toThrow(/READ ONLY/i);
    await readOnly.end();
  });

  it("foto disalin tanpa EXIF/GPS; file di folder Laravel tidak berubah", async () => {
    const original = await readFile(path.join(sourcePhotoDir, PHOTO));
    await run();

    const copy = await readFile(path.join(targetPhotoDir, PHOTO));
    const meta = await sharp(copy).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.width).toBe(40);
    expect((await sharp(original).metadata()).exif).toBeDefined();
    expect((await readFile(path.join(sourcePhotoDir, PHOTO))).equals(original)).toBe(true);
    expect((await prisma.catalogItem.findUniqueOrThrow({ where: { id: BigInt(7) } })).foto).toBe(PHOTO);
  });

  it("menolak bila database tujuan berisi data yang bukan dari Laravel; tidak ada yang ditulis", async () => {
    await prisma.user.create({ data: { id: 22, name: "Seeder", email: "admin@jastip.test", role: "admin" } });

    const report = await run();

    expect(report.aborted).toMatch(/tidak berasal dari Laravel/);
    expect(report.foreignRows).toEqual({ users: 1 });
    expect(await prisma.order.count()).toBe(0);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: 22 } })).email).toBe("admin@jastip.test");
    await expect(readFile(path.join(targetPhotoDir, PHOTO))).rejects.toThrow();
  });

  it("nomor pesanan baru melanjutkan nomor Laravel (id dan kode JST-CN tidak dipakai ulang)", async () => {
    const report = await run();
    expect(report.autoIncrement.orders).toBe(31);
    const [row] = await prisma.$queryRawUnsafe<{ "Create Table": string }[]>("SHOW CREATE TABLE orders");
    expect(row["Create Table"]).toMatch(/AUTO_INCREMENT=31\b/);
  });

  it("menolak sumber dan tujuan yang sama", async () => {
    await expect(migrate({ source: target, target, sourcePhotoDir, targetPhotoDir, dryRun: true })).rejects.toThrow(/sama/);
  });
});
