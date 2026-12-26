import "server-only";
import Decimal from "decimal.js";
import { KET_OMSET_PROFIT, type MonthlyRow, monthlyRecap } from "@/lib/dashboard";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import type { SheetSpec } from "@/lib/excel";
import { ymd } from "@/lib/format";
import { orderProfit } from "@/lib/order/profit";
import { STATUS_BAYAR, STATUS_BAYAR_AKTIF, type StatusBayar } from "@/lib/order/status";

// Rekap Keuangan .xlsx, KHUSUS ADMIN karena memuat profit (SPEC § 7.3). Route-nya memanggil requireAdmin().

const KETERANGAN = `Keterangan: ${KET_OMSET_PROFIT}`;
const round2 = (value: Decimal) => value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const total = (rows: MonthlyRow[], pick: (r: MonthlyRow) => Decimal) =>
  rows.reduce((sum, r) => sum.plus(pick(r)), new Decimal(0));

/** Sheet "Rekap Bulanan": hanya bulan yang punya data (§ 0.2 no. 10), baris TOTAL tebal, lalu Keterangan. */
export function monthlySheet(rows: MonthlyRow[]): SheetSpec {
  return {
    title: "Rekap Bulanan",
    headings: [
      "Bulan",
      "Jumlah Pesanan",
      "Omset - nilai pesanan (Rp)",
      "Modal (¥)",
      "Modal (Rp)",
      "Ongkir (Rp)",
      "Profit - estimasi (Rp)",
    ],
    rows: [
      ...rows.map((r) => [
        r.label,
        r.jumlah,
        r.omset.toNumber(),
        r.modalYuan.toNumber(),
        r.modalIdr.toNumber(),
        r.ongkir.toNumber(),
        r.profit.toNumber(),
      ]),
      [
        "TOTAL",
        rows.reduce((sum, r) => sum + r.jumlah, 0),
        total(rows, (r) => r.omset).toNumber(),
        round2(total(rows, (r) => r.modalYuan)).toNumber(),
        round2(total(rows, (r) => r.modalIdr)).toNumber(),
        total(rows, (r) => r.ongkir).toNumber(),
        round2(total(rows, (r) => r.profit)).toNumber(),
      ],
    ],
    formats: { C: "#,##0", D: "#,##0.00", E: "#,##0", F: "#,##0", G: "#,##0" },
    boldRows: [rows.length],
    note: KETERANGAN,
  };
}

/** Sheet "Profit per Pesanan": pesanan aktif urut tanggal lalu id naik, lalu Keterangan. */
export async function ordersProfitSheet(): Promise<SheetSpec> {
  // Satu query SQL (pesanan + nama pelanggan + Σ ongkir), bukan satu objek Prisma per pesanan (SPEC § 11.6).
  const orders = await prisma.$queryRaw<
    {
      kode: string;
      tanggal: Date | string;
      status_bayar: StatusBayar;
      kurs_snapshot: unknown;
      total_modal_yuan: unknown;
      total_tagihan: unknown;
      nama: string;
      ongkir: unknown;
    }[]
  >`
    SELECT o.kode, o.tanggal, o.status_bayar, o.kurs_snapshot, o.total_modal_yuan, o.total_tagihan, c.nama,
      COALESCE(i.ongkir, 0) AS ongkir
    FROM orders o
    JOIN customers c ON c.id = o.customer_id
    LEFT JOIN (SELECT order_id, SUM(ongkir_idr) AS ongkir FROM order_items GROUP BY order_id) i ON i.order_id = o.id
    WHERE o.deleted_at IS NULL AND o.status_bayar IN (${Prisma.join(STATUS_BAYAR_AKTIF)})
    ORDER BY o.tanggal ASC, o.id ASC`;

  return {
    title: "Profit per Pesanan",
    headings: [
      "Kode",
      "Tanggal",
      "Pelanggan",
      "Status Bayar",
      "Kurs (Rp/¥)",
      "Modal (¥)",
      "Modal (Rp)",
      "Ongkir (Rp)",
      "Total Tagihan (Rp)",
      "Profit - estimasi (Rp)",
    ],
    rows: orders.map((o) => {
      const kurs = new Decimal(String(o.kurs_snapshot));
      const modalYuan = new Decimal(String(o.total_modal_yuan));
      const ongkir = new Decimal(String(o.ongkir));
      return [
        o.kode,
        ymd(o.tanggal),
        o.nama,
        STATUS_BAYAR[o.status_bayar],
        kurs.toNumber(),
        modalYuan.toNumber(),
        round2(modalYuan.times(kurs)).toNumber(),
        ongkir.toNumber(),
        new Decimal(String(o.total_tagihan)).toNumber(),
        orderProfit(String(o.total_tagihan), modalYuan, kurs, ongkir).toNumber(),
      ];
    }),
    formats: { E: "#,##0.00", F: "#,##0.00", G: "#,##0", H: "#,##0", I: "#,##0", J: "#,##0" },
    note: KETERANGAN,
  };
}

export async function rekapKeuanganSheets(): Promise<SheetSpec[]> {
  return [monthlySheet(await monthlyRecap(null)), await ordersProfitSheet()];
}
