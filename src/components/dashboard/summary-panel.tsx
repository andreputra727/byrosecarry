import Decimal from "decimal.js";
import { InfoTip } from "@/components/ui/info-tip";
import { type RingkasanKolom, RingkasanPanel } from "@/components/ui/summary-panel";
import type { SummaryAdmin, SummaryTim } from "@/lib/dashboard";
import { formatIdr, formatInt, formatYuan } from "@/lib/format";
import { Sparkline } from "./sparkline";

// Panel ringkasan Dashboard (SPEC § 11.14): admin 5 kolom, tim 4 (tanpa Profit; nilainya tidak pernah dikirim
// ke tim). Angka pendukung semuanya dihitung dari data asli.

type Point = { label: string; value: number };

export type SummaryPanelProps = {
  summary: SummaryTim | SummaryAdmin;
  /** Uang masuk per bulan, 6 bulan terakhir. */
  incomeSeries: Point[];
  /** Kurs saat ini (string Decimal) atau null bila belum ada. */
  rate: string | null;
  newCustomers: number;
  /** Khusus admin: profit per bulan, 6 bulan terakhir. */
  profitSeries?: Point[];
  /** Urutan kemunculan bertahap di Dashboard (data-reveal). */
  reveal?: number;
};

const describe = (name: string, series: Point[]) =>
  `${name} 6 bulan terakhir: ${series.map((p) => `${p.label} ${formatIdr(p.value)}`).join(", ")}.`;

export function SummaryPanel({
  summary,
  incomeSeries,
  rate,
  newCustomers,
  profitSeries,
  reveal = 0,
}: SummaryPanelProps) {
  const admin = "profit" in summary && profitSeries !== undefined;

  const columns: RingkasanKolom[] = [
    {
      key: "uang-masuk",
      label: "Uang masuk",
      besar: true,
      info: (
        <InfoTip label="Keterangan Uang masuk">
          Uang yang sudah diterima: tagihan pesanan Lunas penuh ditambah nominal DP. Belum Lunas, Dibatalkan, dan
          Refunded tidak dihitung.
        </InfoTip>
      ),
      value: formatIdr(summary.pendapatan),
      count: { value: summary.pendapatan.toNumber(), format: "idr" },
      note: `${formatIdr(incomeSeries.at(-1)?.value ?? 0)} bulan ini`,
      extra: (
        <Sparkline
          id="spark-uang-masuk"
          tone="caramel"
          values={incomeSeries.map((p) => p.value)}
          description={describe("Uang masuk", incomeSeries)}
        />
      ),
    },
  ];

  if (admin) {
    const s = summary as SummaryAdmin;
    columns.push({
      key: "profit",
      label: "Profit",
      besar: true,
      info: (
        <InfoTip label="Keterangan Profit">
          Estimasi dari semua pesanan aktif (Belum Lunas, DP, Lunas), termasuk yang belum lunas: tagihan dikurangi
          modal × kurs saat pesanan dan ongkir.
        </InfoTip>
      ),
      value: formatIdr(s.profit),
      count: { value: s.profit.toNumber(), format: "idr" },
      note: `${formatIdr(profitSeries.at(-1)?.value ?? 0)} bulan ini`,
      extra: (
        <Sparkline
          id="spark-profit"
          tone="pinkmist"
          values={profitSeries.map((p) => p.value)}
          description={describe("Profit", profitSeries)}
        />
      ),
    });
  }

  columns.push(
    {
      key: "modal",
      label: "Modal di China",
      value: formatYuan(summary.perputaranYuan),
      count: { value: summary.perputaranYuan.toNumber(), format: "yuan" },
      note: rate
        ? `≈ ${formatIdr(summary.perputaranYuan.times(new Decimal(rate)).toDecimalPlaces(0, Decimal.ROUND_HALF_UP))} di kurs hari ini`
        : "Kurs hari ini belum tersedia",
    },
    {
      key: "pesanan",
      label: "Pesanan aktif",
      value: formatInt(summary.jumlahLunasDp),
      count: { value: summary.jumlahLunasDp, format: "int" },
      note: `${summary.lunas} lunas · ${summary.dp} DP`,
    },
    {
      key: "pelanggan",
      label: "Pelanggan",
      value: formatInt(summary.pelanggan),
      count: { value: summary.pelanggan, format: "int" },
      note: `${newCustomers} baru bulan ini`,
      href: "/customers",
      hrefLabel: "buka Daftar Pelanggan",
    },
  );

  return (
    <RingkasanPanel
      columns={columns}
      lebar={admin ? [1.45, 1.45, 1, 1, 1] : [1.6, 1, 1, 1]}
      firstFull={!admin}
      reveal={reveal}
    />
  );
}
