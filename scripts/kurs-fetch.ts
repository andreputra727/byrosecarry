// Ambil kurs CNY → IDR dari API sekarang juga (padanan `php artisan kurs:fetch`, SPEC § 7.2).
//   npm run kurs:fetch
// Keluar dengan kode 0 bila berhasil, 1 bila semua API gagal (Mode Fallback aktif).
import "dotenv/config";
import { prisma } from "../src/lib/db";
import { runKursFetch } from "./kurs-task";

const code = await runKursFetch();
await prisma.$disconnect();
process.exit(code);
