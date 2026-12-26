// Isi database uji performa (SPEC § 11.6) dengan data palsu: 5.000 pelanggan, 50.000 pesanan, 1–3 barang per pesanan.
// HANYA untuk database yang namanya berakhiran _perf. Lalu ukur dengan playwright.perf.config.ts (lihat SPEC § 11.6):
//   DATABASE_URL=mysql://root@127.0.0.1:3306/jastip_china_next_perf PERF_PASSWORD=... npx tsx tests/perf/seed-perf.ts
import { createConnection } from "mariadb";
import { hashPassword } from "../../src/lib/password";

const CUSTOMERS = Number(process.env.PERF_CUSTOMERS ?? 5000);
const ORDERS = Number(process.env.PERF_ORDERS ?? 50000);
const BATCH = 2000;

const url = new URL(process.env.DATABASE_URL ?? "");
const database = url.pathname.slice(1);
if (!database.endsWith("_perf")) throw new Error(`Dibatalkan: ${database} bukan database uji performa (_perf).`);
const password = process.env.PERF_PASSWORD ?? "";
if (password.length < 8) throw new Error("Isi PERF_PASSWORD (min. 8 karakter) untuk akun admin uji.");

// Pseudo-acak yang bisa diulang: hasil sama setiap kali dijalankan.
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)];

const BAYAR = ["BELUM_LUNAS", "DP", "LUNAS", "LUNAS", "LUNAS", "DIBATALKAN", "REFUNDED"] as const;
const KIRIM = ["PENDING_SOURCING", "BARANG_DIAMANKAN", "MASUK_KOPER", "TIBA_DI_INDONESIA", "KIRIM_KE_KURIR_LOKAL", "SELESAI"] as const;
const BARANG = ["Tas Kulit", "Sepatu Lari", "Jaket Hoodie", "Casing HP", "Lipstik", "Botol Minum", "Mainan Anak", "Kaos Polos"];
const NAMA = ["Siti", "Budi", "Citra", "Dewi", "Eko", "Fajar", "Gita", "Hana", "Indra", "Joko", "Kiki", "Lina"];

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

async function main() {
  const db = await createConnection({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database,
  });
  await db.query("SET time_zone = '+00:00'");
  for (const table of ["order_items", "orders", "customers", "sessions", "accounts", "exchange_rates", "users", "cache"]) {
    await db.query(`DELETE FROM ${table}`);
  }

  const [admin] = [await db.query("INSERT INTO users (name, email, role, is_active, email_verified, created_at, updated_at) VALUES ('Admin Uji', 'admin@perf.test', 'admin', 1, 1, NOW(), NOW())")];
  const adminId = Number(admin.insertId);
  await db.query(
    "INSERT INTO accounts (account_id, provider_id, user_id, password, created_at, updated_at) VALUES (?, 'credential', ?, ?, NOW(), NOW())",
    [String(adminId), adminId, await hashPassword(password)],
  );
  await db.query("INSERT INTO exchange_rates (rate, source, provider, fetched_at, created_at, updated_at) VALUES (2250, 'manual', NULL, NOW(), NOW(), NOW())");

  console.log(`Pelanggan: ${CUSTOMERS}`);
  for (let start = 1; start <= CUSTOMERS; start += BATCH) {
    const rows = [];
    for (let i = start; i < Math.min(start + BATCH, CUSTOMERS + 1); i++) {
      rows.push([i, `${pick(NAMA)} Uji ${pad(i, 5)}`, `62812${pad(i, 8)}`, `Jl. Contoh No. ${i}`, i % 10 === 0 ? new Date() : null]);
    }
    await db.batch("INSERT INTO customers (id, nama, whatsapp, alamat, archived_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NOW(), NOW())", rows);
  }

  console.log(`Pesanan: ${ORDERS}`);
  let itemId = 1;
  const now = new Date();
  for (let start = 1; start <= ORDERS; start += BATCH) {
    const orders = [];
    const items = [];
    for (let id = start; id < Math.min(start + BATCH, ORDERS + 1); id++) {
      const daysAgo = Math.floor(rand() * 730);
      const date = new Date(now.getTime() - daysAgo * 86400_000);
      const tanggal = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
      const bayar = pick(BAYAR);
      const kirim = bayar === "LUNAS" ? pick(KIRIM) : pick(KIRIM.slice(0, 4));
      const kurs = 2200 + Math.floor(rand() * 100);
      let tagihan = 0;
      let modal = 0;
      const count = 1 + Math.floor(rand() * 3);
      for (let n = 0; n < count; n++) {
        const yuan = 10 + Math.floor(rand() * 500);
        const qty = 1 + Math.floor(rand() * 3);
        const fee = pick([0, 5, 10, 15]);
        const ongkir = pick([0, 10000, 25000]);
        const satuan = Math.round(yuan * kurs * (1 + fee / 100));
        const subtotal = satuan * qty + ongkir;
        tagihan += subtotal;
        modal += yuan * qty;
        items.push([itemId++, id, pick(BARANG), yuan, qty, fee, ongkir, satuan, subtotal]);
      }
      const dp = bayar === "DP" ? Math.floor(tagihan / 2) : null;
      orders.push([
        id,
        `JST-CN-${pad(id, 4)}`,
        `perf${pad(id, 36)}`,
        1 + Math.floor(rand() * CUSTOMERS),
        tanggal,
        kurs,
        modal,
        tagihan,
        bayar,
        dp,
        kirim,
        adminId,
        id % 200 === 0 ? new Date() : null,
      ]);
    }
    await db.batch(
      `INSERT INTO orders (id, kode, invoice_token, customer_id, tanggal, kurs_snapshot, total_modal_yuan, total_tagihan,
        status_bayar, nominal_dp, status_kirim, created_by, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      orders,
    );
    await db.batch(
      `INSERT INTO order_items (id, order_id, nama_barang, harga_yuan, qty, fee_persen, ongkir_idr, harga_satuan_idr, subtotal_idr, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      items,
    );
    process.stdout.write(".");
  }
  await db.query("ANALYZE TABLE customers, orders, order_items");
  const [count] = await db.query("SELECT (SELECT COUNT(*) FROM orders) AS o, (SELECT COUNT(*) FROM order_items) AS i, (SELECT COUNT(*) FROM customers) AS c");
  console.log(`\nSelesai: ${count.o} pesanan, ${count.i} barang, ${count.c} pelanggan.`);
  await db.end();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
