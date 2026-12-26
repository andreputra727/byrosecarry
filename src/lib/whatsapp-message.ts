import type Decimal from "decimal.js";
import { formatBerat, formatIdr, formatInt } from "@/lib/format";
import { normalizeWhatsApp } from "@/lib/order/parse";
import { type StatusBayar, sisaTagihan } from "@/lib/order/status";

/** Data pesanan yang dipakai untuk pesan tagihan WhatsApp. Tidak memuat modal atau profit. */
export type WaOrder = {
  kode: string;
  tipePesanan?: "BARANG" | "JASTIP";
  jastipQty?: number | null;
  jastipBeratKg?: Decimal.Value | null;
  hcRateSnapshot?: Decimal.Value | null;
  biayaHcIdr?: Decimal.Value | null;
  statusBayar: StatusBayar;
  totalTagihan: Decimal.Value;
  nominalDp: Decimal.Value | null;
  customer: { nama: string; whatsapp: string };
  items: { namaBarang: string; qty: number; subtotalIdr: Decimal.Value }[];
};

/** Seperti rawurlencode PHP: juga menyandikan ! ' ( ) * yang dibiarkan encodeURIComponent. */
export const rawurlencode = (text: string) =>
  encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Isi pesan tagihan (SPEC § 2.9). */
export function orderWaText(order: WaOrder, invoiceUrl: string) {
  const detailLines =
    order.tipePesanan === "JASTIP"
      ? [
          "Ringkasan Jastip:",
          `- Total barang: ${formatInt(order.jastipQty ?? 0)} pcs`,
          `- Total berat: ${formatBerat(order.jastipBeratKg)} (Tarif ${formatIdr(order.hcRateSnapshot)}/kg)`,
          `- Biaya HC: ${formatIdr(order.biayaHcIdr)}`,
        ]
      : [
          "Barang:",
          ...order.items.map((item, i) => `${i + 1}. ${item.namaBarang} x${item.qty} = ${formatIdr(item.subtotalIdr)}`),
        ];

  const lines = [
    `Halo ${order.customer.nama}, berikut tagihan pesanan BYROSECARRY:`,
    "",
    `Kode: ${order.kode}`,
    ...detailLines,
    "",
    `Total tagihan: ${formatIdr(order.totalTagihan)}`,
  ];

  if (order.statusBayar === "DP" && order.nominalDp !== null) {
    lines.push(`Sudah DP: ${formatIdr(order.nominalDp)}`);
    lines.push(`Sisa pelunasan: ${formatIdr(sisaTagihan(order.statusBayar, order.totalTagihan, order.nominalDp))}`);
  } else if (order.statusBayar === "LUNAS") {
    lines.push("Status: LUNAS. Terima kasih!");
  }

  lines.push("", `Invoice: ${invoiceUrl}`);
  return lines.join("\n");
}

/** Link wa.me berisi pesan tagihan, atau null bila nomor WA pelanggan tidak valid (tombol dinonaktifkan). */
export function orderWaUrl(order: WaOrder, invoiceUrl: string) {
  const nomor = normalizeWhatsApp(order.customer.whatsapp);
  return nomor ? `https://wa.me/${nomor}?text=${rawurlencode(orderWaText(order, invoiceUrl))}` : null;
}
