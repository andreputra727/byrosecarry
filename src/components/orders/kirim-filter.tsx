"use client";

import { formatInt } from "@/lib/format";
import { STATUS_KIRIM, type StatusKirim } from "@/lib/order/status";

/**
 * Dropdown status kirim (SPEC § 11.4): form pencarian langsung dikirim saat pilihan berubah.
 * Paling atas pilihan tampilan (bawaan Belum selesai = pesanan Lunas + Selesai disembunyikan), lalu status kirim
 * satu per satu. Nilai: "" (Belum selesai), "semua", "selesai", atau kode status kirim.
 */
export function KirimFilter({
  value,
  counts,
}: {
  value: string;
  counts: { berjalan: number; selesai: number; semua: number };
}) {
  return (
    <>
      <label htmlFor="f-kirim" className="sr-only">
        Status kirim
      </label>
      <select
        key={value}
        id="f-kirim"
        name="status_kirim"
        defaultValue={value}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="field min-w-0 flex-1 md:w-auto md:flex-none"
      >
        <option value="">Belum selesai ({formatInt(counts.berjalan)})</option>
        <option value="semua">Semua ({formatInt(counts.semua)})</option>
        <option value="selesai">Selesai ({formatInt(counts.selesai)})</option>
        <optgroup label="Status kirim">
          {(Object.keys(STATUS_KIRIM) as StatusKirim[]).map((kode) => (
            <option key={kode} value={kode}>
              {STATUS_KIRIM[kode]}
            </option>
          ))}
        </optgroup>
      </select>
    </>
  );
}
