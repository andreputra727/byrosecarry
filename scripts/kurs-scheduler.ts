// Pekerja berjadwal terpisah (padanan `php artisan schedule:work`, SPEC § 7.2):
// mengambil kurs setiap jam tepat (menit 0). Dijalankan bersama aplikasi oleh jalankan.bat.
//   npm run kurs:scheduler
// Tanpa pekerja ini pun kurs tetap diperbarui saat halaman dibuka (lihat currentKurs).
import "dotenv/config";
import cron from "node-cron";
import { prisma } from "../src/lib/db";
import { runKursFetch } from "./kurs-task";

const task = cron.schedule(
  "0 * * * *",
  async () => {
    try {
      await runKursFetch();
    } catch (error) {
      console.error("Kurs: scheduler gagal menjalankan pengambilan kurs.", error);
    }
  },
  { name: "kurs-fetch", timezone: "Asia/Jakarta", noOverlap: true },
);

console.log("Scheduler kurs berjalan: ambil kurs setiap jam tepat. Tekan Ctrl+C untuk berhenti.");

const stop = async () => {
  await task.stop();
  await prisma.$disconnect();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
