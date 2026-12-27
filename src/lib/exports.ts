import "server-only";
import { type CustomerRow, type CustomerStatus, exportCustomers } from "@/lib/customers";
import type { SheetSpec } from "@/lib/excel";
import { type VisitFilters, type VisitRow, exportVisits } from "@/lib/factory-visits";
import { formatBerat, formatIdr, formatInt, ymd } from "@/lib/format";
import { type OrderFilters, type OrderRow, exportOrders } from "@/lib/order/queries";
import { STATUS_BAYAR, STATUS_KIRIM, sisaTagihan } from "@/lib/order/status";
import { statusNegosiasiLabel } from "@/lib/validation/catalog";

// Isi file ekspor untuk admin dan tim (SPEC § 7.3). Tidak ada kolom profit di sini; rekap keuangan terpisah dan khusus admin.

export function ordersSheet(orders: OrderRow[]): SheetSpec {
  return {
    title: "Pesanan",
    headings: [
      "Kode",
      "Tanggal",
      "Pelanggan",
      "WhatsApp",
      "Barang",
      "Jumlah Item",
      "Kurs (Rp/¥)",
      "Total Modal (¥)",
      "Total Tagihan (Rp)",
      "Status Bayar",
      "Nominal DP (Rp)",
      "Sisa Tagihan (Rp)",
      "Status Kirim",
      "Resi Lokal",
      "Catatan",
    ],
    rows: orders.map((order) => [
      order.kode,
      ymd(order.tanggal),
      order.customer.nama,
      order.customer.whatsapp,
      order.tipePesanan === "JASTIP"
        ? `Rincian Jastip (${formatInt(order.jastipQty ?? 0)} pcs, ${formatBerat(order.jastipBeratKg)}, HC ${formatIdr(order.hcRateSnapshot)}/kg)`
        : order.items.map((item) => `${item.namaBarang} x${item.qty}`).join("; "),
      order.tipePesanan === "JASTIP"
        ? (order.jastipQty ?? 0)
        : order.items.reduce((sum, item) => sum + item.qty, 0),
      order.kursSnapshot.toNumber(),
      order.totalModalYuan.toNumber(),
      order.totalTagihan.toNumber(),
      STATUS_BAYAR[order.statusBayar],
      order.nominalDp?.toNumber() ?? null,
      sisaTagihan(order.statusBayar, order.totalTagihan.toFixed(2), order.nominalDp?.toFixed(2) ?? null).toNumber(),
      STATUS_KIRIM[order.statusKirim],
      order.resiLokal,
      order.catatan,
    ]),
    formats: { G: "#,##0.00", H: "#,##0.00", I: "#,##0", K: "#,##0", L: "#,##0" },
  };
}

export function customersSheet(customers: CustomerRow[]): SheetSpec {
  return {
    title: "Pelanggan",
    headings: ["Nama", "WhatsApp", "Alamat", "Catatan", "Jumlah Pesanan", "Total Belanja (Rp)", "Pesanan Terakhir"],
    rows: customers.map((c) => [
      c.nama,
      c.whatsapp,
      c.alamat,
      c.catatan,
      c.jumlahPesanan,
      c.totalBelanja.toNumber(),
      c.pesananTerakhir,
    ]),
    // Nomor WA sebagai teks agar tidak menjadi angka ilmiah.
    formats: { B: "@", F: "#,##0" },
  };
}

export function visitsSheet(visits: VisitRow[]): SheetSpec {
  return {
    title: "Kunjungan Pabrik",
    headings: [
      "Tanggal Visit",
      "Nama Pabrik",
      "Kategori Industri",
      "Status Negosiasi",
      "WeChat",
      "PIC",
      "MOQ",
      "Alamat",
      "Catatan Survei",
    ],
    rows: visits.map((v) => [
      ymd(v.tanggalVisit),
      v.namaPabrik,
      v.kategoriIndustri,
      statusNegosiasiLabel(v.statusNegosiasi),
      v.wechat,
      v.pic?.name ?? null,
      v.moq,
      v.alamat,
      v.catatan,
    ]),
  };
}

export const ordersExport = async (filters: OrderFilters) => ordersSheet(await exportOrders(filters));
export const customersExport = async (q: string | null, status: CustomerStatus = "aktif") =>
  customersSheet(await exportCustomers(q, status));
export const visitsExport = async (filters: VisitFilters) => visitsSheet(await exportVisits(filters));
