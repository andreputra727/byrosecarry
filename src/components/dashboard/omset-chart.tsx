"use client";

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import type { MonthlyPoint } from "./omset-chart-impl";
import { useLazyChart } from "./use-lazy-chart";

const load = () => import("./omset-chart-impl");
const SKELETON = [40, 65, 50, 80, 55, 90];

/**
 * Grafik garis Omset & Profit per bulan (satu sumbu Rupiah), KHUSUS ADMIN, dengan skeleton seukuran grafik dan
 * status gagal + Muat ulang (§ 7.8). Legenda kecil selalu tampil.
 */
export function OmsetChart({ data, label }: { data: MonthlyPoint[]; label: string }) {
  const { module, failed, retry } = useLazyChart(load);
  const Impl = module?.default;

  return (
    <div className="grafik">
      <ul className="grafik-legenda" aria-label="Keterangan grafik">
        <li>
          <span className="grafik-kunci-omset" aria-hidden />
          Omset<span className="sr-only"> (nilai pesanan), garis utuh</span>
        </li>
        <li>
          <span className="grafik-kunci-profit" aria-hidden />
          Profit<span className="sr-only"> (estimasi), garis putus-putus</span>
        </li>
      </ul>
      <div className="relative min-h-64 flex-1">
        {!Impl && !failed && (
          <div className="absolute inset-0 flex items-end gap-3 px-8 pb-6" aria-hidden data-chart-skeleton>
            {SKELETON.map((height, i) => (
              <div key={i} className="skeleton flex-1 rounded-md" style={{ height: `${height}%` }} />
            ))}
          </div>
        )}
        {failed && (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-gray-700">Grafik gagal dimuat. Periksa koneksi, lalu muat ulang halaman.</p>
            <button type="button" onClick={retry} className="btn-secondary btn-sm">
              <ArrowPathIcon className="h-4 w-4" aria-hidden />
              Muat ulang
            </button>
          </div>
        )}
        {Impl && <Impl data={data} label={label} />}
      </div>
    </div>
  );
}
