// Pindahkan data dari aplikasi Laravel (database jastip_china + foto storage/app/public) ke aplikasi Next.js.
// Database dan folder Laravel hanya dibaca. Lihat docs/PERPINDAHAN.md untuk urutan lengkapnya.
//
//   npm run migrasi:laravel -- --dry-run                      hanya laporan, tidak menulis apa pun
//   npm run migrasi:laravel -- --tujuan=jastip_china_next     migrasi sungguhan (nama tujuan wajib ditulis)
//
// Pilihan lain:
//   --sumber=jastip_china              database Laravel (server MySQL sama dengan DATABASE_URL)
//   --sumber-url=mysql://...           database Laravel di server lain
//   --folder-laravel=C:\laragon\www\jastip-china   folder proyek Laravel (foto di storage\app\public)
//   --folder-foto=storage/uploads      folder foto Next.js (bawaan UPLOAD_DIR)
import "dotenv/config";
import path from "node:path";
import { type MigrationReport, migrate, parseDatabaseUrl, SKIPPED_TABLES, sourceSummary, type Summary } from "./migrasi/laravel";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);

const LABEL: Record<string, string> = {
  users: "Pengguna (users)",
  accounts: "Password login (accounts)",
  customers: "Pelanggan (customers)",
  exchange_rates: "Riwayat kurs (exchange_rates)",
  orders: "Pesanan (orders)",
  order_items: "Barang pesanan (order_items)",
  catalog_items: "Katalog (catalog_items)",
  factory_visits: "Kunjungan pabrik (factory_visits)",
};

const pad = (text: string | number, width: number) => String(text).padEnd(width);
const padLeft = (text: string | number, width: number) => String(text).padStart(width);
const rupiah = (value: string) => {
  const [whole, fraction = "00"] = value.split(".");
  const negative = whole.startsWith("-");
  const digits = negative ? whole.slice(1) : whole;
  return `${negative ? "-" : ""}${digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${fraction.padEnd(2, "0").slice(0, 2)}`;
};

function printSummary(title: string, summary: Summary) {
  console.log(`\n${title}`);
  console.log(`  Total tagihan      : Rp ${rupiah(summary.totalTagihan)}`);
  console.log(`  Total modal (Yuan) : ¥ ${rupiah(summary.totalModalYuan)}`);
  console.log(`  Total profit       : Rp ${rupiah(summary.totalProfit)}`);
  console.log(`  Total nominal DP   : Rp ${rupiah(summary.totalNominalDp)}`);
  console.log(`  Status bayar       : ${Object.entries(summary.statusBayar).map(([k, v]) => `${k} ${v}`).join(", ") || "-"}`);
  console.log(`  Status kirim       : ${Object.entries(summary.statusKirim).map(([k, v]) => `${k} ${v}`).join(", ") || "-"}`);
}

function printReport(report: MigrationReport) {
  console.log("============================================================");
  console.log(` Migrasi data Laravel → Next.js ${report.dryRun ? "(DRY-RUN: tidak ada yang ditulis)" : "(SUNGGUHAN)"}`);
  console.log(` Sumber : ${report.source} (hanya dibaca)`);
  console.log(` Tujuan : ${report.target}`);
  console.log("============================================================");

  console.log(
    `\nData demo (pelanggan berawalan "Demo ") TIDAK dipindahkan: ${report.demo.customers} pelanggan, ` +
      `${report.demo.orders} pesanan, ${report.demo.orderItems} barang pesanan.`,
  );

  console.log(`\n${pad("Tabel", 36)}${padLeft("Laravel", 8)}${padLeft("Tujuan", 8)}${padLeft("Baru", 7)}${padLeft("Ubah", 7)}${padLeft("Sama", 7)}`);
  for (const table of report.tables) {
    console.log(
      `${pad(LABEL[table.table] ?? table.table, 36)}${padLeft(table.source, 8)}${padLeft(table.targetBefore, 8)}` +
        `${padLeft(table.insert, 7)}${padLeft(table.update, 7)}${padLeft(table.same, 7)}`,
    );
  }
  const users = report.tables.find((table) => table.table === "users")!;
  console.log(
    `${pad(LABEL.accounts, 36)}${padLeft(users.source, 8)}${padLeft("", 8)}${padLeft(report.accounts.insert, 7)}` +
      `${padLeft(report.accounts.update, 7)}${padLeft(report.accounts.same, 7)}`,
  );
  console.log("  (Tujuan = jumlah baris di database tujuan sebelum migrasi. Baru/Ubah/Sama dicocokkan per id.)");
  console.log("  Password disalin sebagai hash bcrypt apa adanya: password lama tetap bisa dipakai login.");
  if (report.filledTimestamps > 0) {
    console.log(`  ${report.filledTimestamps} tanggal kosong di users diisi dari created_at/updated_at atau waktu migrasi.`);
  }

  console.log("\nTidak dipindahkan:");
  for (const [table, reason] of Object.entries(SKIPPED_TABLES)) console.log(`  - ${table}: ${reason}`);

  console.log(`\nFoto (${report.photos.length}):`);
  if (report.photos.length === 0) console.log("  tidak ada foto");
  for (const photo of report.photos) {
    const status = {
      disalin: report.dryRun ? "akan disalin" : "disalin",
      "sudah-ada": "sudah ada di tujuan, dilewati",
      "file-sumber-tidak-ada": "PERINGATAN: file tidak ada di folder Laravel",
      "path-tidak-sah": "PERINGATAN: nama file tidak sah, tidak disalin",
      gagal: `GAGAL: ${photo.detail}`,
    }[photo.status];
    const metadata =
      photo.status === "disalin" ? (photo.hadMetadata ? ", metadata (EXIF/GPS) dibuang" : ", tanpa metadata") : "";
    console.log(`  - ${photo.path}: ${status}${metadata}`);
  }
  console.log("  Foto disimpan ulang tanpa EXIF/GPS hanya di salinannya; file di folder Laravel tidak diubah.");

  if (Object.keys(report.foreignRows).length > 0) {
    console.log("\nPERHATIAN: database tujuan berisi data yang bukan dari Laravel:");
    for (const [table, count] of Object.entries(report.foreignRows)) console.log(`  - ${LABEL[table] ?? table}: ${count} baris`);
  }
  if (report.aborted) console.log(`\nMIGRASI DITOLAK: ${report.aborted}`);

  if (Object.keys(report.autoIncrement).length > 0) {
    console.log(`\nNomor berikutnya melanjutkan Laravel: pesanan baru mulai id ${report.autoIncrement.orders} ` +
      `(JST-CN-${String(report.autoIncrement.orders).padStart(4, "0")}).`);
  }

  console.log(`\nDatabase Laravel tidak berubah (checksum sebelum = sesudah): ${report.sourceUnchanged ? "YA" : "TIDAK"}`);

  if (report.verification) {
    const { source, target, equal, differences } = report.verification;
    console.log("\n------------------------------------------------------------");
    console.log(" Laporan verifikasi (Laravel di luar data demo vs Next.js)");
    console.log("------------------------------------------------------------");
    console.log(`${pad("Tabel", 36)}${padLeft("Laravel", 9)}${padLeft("Next.js", 9)}  Checksum isi`);
    for (const table of Object.keys(source.rows)) {
      const same = source.checksums[table] === target.checksums[table];
      console.log(
        `${pad(LABEL[table] ?? table, 36)}${padLeft(source.rows[table], 9)}${padLeft(target.rows[table] ?? "-", 9)}  ` +
          `${same ? "sama" : "BEDA"} (${source.checksums[table]})`,
      );
    }
    printSummary("Laravel (tanpa demo):", source);
    printSummary("Next.js:", target);
    console.log(`\nHASIL VERIFIKASI: ${equal ? "SEMUA SAMA" : "ADA PERBEDAAN"}`);
    for (const difference of differences) console.log(`  - ${difference}`);
  }
}

async function main() {
  const dryRun = flag("dry-run");
  const targetUrl = process.env.DATABASE_URL;
  if (!targetUrl) throw new Error("DATABASE_URL belum diisi di .env");
  const base = parseDatabaseUrl(targetUrl);

  const targetName = value("tujuan");
  if (!dryRun && !targetName) {
    console.error("Migrasi sungguhan wajib menyebut database tujuan, mis. --tujuan=jastip_china_next.");
    console.error("Untuk melihat laporan tanpa menulis apa pun: npm run migrasi:laravel -- --dry-run");
    return 1;
  }
  const target = { ...base, database: targetName ?? base.database };
  const sourceUrl = value("sumber-url");
  const source = sourceUrl ? parseDatabaseUrl(sourceUrl) : { ...base, database: value("sumber") ?? "jastip_china" };
  const laravelDir = path.resolve(value("folder-laravel") ?? "C:\\laragon\\www\\jastip-china");
  const targetPhotoDir = path.resolve(value("folder-foto") ?? process.env.UPLOAD_DIR ?? path.join("storage", "uploads"));

  const report = await migrate({
    source,
    target,
    sourcePhotoDir: path.join(laravelDir, "storage", "app", "public"),
    targetPhotoDir,
    dryRun,
  });
  printReport(report);
  console.log(`\nFolder foto tujuan: ${targetPhotoDir}`);
  if (dryRun) printSummary("Yang akan dipindahkan (Laravel tanpa demo):", await sourceSummary(source));

  const photoProblem = report.photos.some((photo) => photo.status !== "disalin" && photo.status !== "sudah-ada");
  if (report.aborted || !report.sourceUnchanged || (report.verification && !report.verification.equal)) return 1;
  if (photoProblem) return 2;
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: Error) => {
    console.error(`Migrasi gagal: ${error.message}`);
    process.exitCode = 1;
  });
