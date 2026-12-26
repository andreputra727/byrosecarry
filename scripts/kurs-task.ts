// Satu kali ambil kurs, dipakai bersama oleh `npm run kurs:fetch` dan scheduler.
import Decimal from "decimal.js";
import { currentKurs, fetchKurs } from "../src/lib/kurs/engine";

/** @returns 0 bila kurs baru tersimpan, 1 bila semua API gagal. */
export async function runKursFetch(): Promise<0 | 1> {
  const row = await fetchKurs();

  if (row) {
    console.log(`Kurs tersimpan: ¥1 = Rp ${row.rate.toFixed(4)} (sumber: ${row.provider})`);
    return 0;
  }

  const last = (await currentKurs({ refreshIfStale: false })).rate;
  console.warn(
    "Semua API kurs gagal. Mode Fallback aktif" +
      (last ? `, memakai kurs terakhir Rp ${new Decimal(last).toString()}.` : ", dan belum ada kurs tersimpan."),
  );
  return 1;
}
