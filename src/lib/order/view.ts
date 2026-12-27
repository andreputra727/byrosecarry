import "server-only";
import type { PopupOrder } from "@/components/orders/order-actions";
import { ensureInvoiceToken, invoiceUrl } from "@/lib/invoice";
import { orderWaUrl } from "@/lib/whatsapp-message";
import type { OrderRow } from "./queries";

/** Data popup Bayar dan Status Kirim: hanya kolom yang diizinkan SPEC § 4.1, tanpa token, modal, atau profit. */
export function toPopup(order: OrderRow): PopupOrder {
  return {
    id: String(order.id),
    kode: order.kode,
    pelanggan: order.customer.nama,
    total_tagihan: order.totalTagihan.toFixed(2),
    status_bayar: order.statusBayar,
    nominal_dp: order.nominalDp === null ? null : order.nominalDp.toFixed(2),
    status_kirim: order.statusKirim,
    resi_lokal: order.resiLokal,
    catatan: order.catatan,
  };
}

/** Link invoice dan link WhatsApp pesanan: alamat tim dari INVOICE_BASE_URL, atau alamat yang sedang dibuka. */
export async function orderLinks(order: OrderRow, origin: string) {
  const invoice = invoiceUrl(origin, await ensureInvoiceToken(order));
  const wa = orderWaUrl(
    {
      kode: order.kode,
      tipePesanan: order.tipePesanan,
      jastipQty: order.jastipQty,
      jastipBeratKg: order.jastipBeratKg?.toFixed(2) ?? null,
      hcRateSnapshot: order.hcRateSnapshot?.toFixed(2) ?? null,
      biayaHcIdr: order.biayaHcIdr?.toFixed(2) ?? null,
      statusBayar: order.statusBayar,
      totalTagihan: order.totalTagihan.toFixed(2),
      nominalDp: order.nominalDp?.toFixed(2) ?? null,
      customer: order.customer,
      items: order.items.map((item) => ({
        namaBarang: item.namaBarang,
        qty: item.qty,
        subtotalIdr: item.subtotalIdr.toFixed(2),
      })),
    },
    invoice,
  );
  return { invoice, wa };
}
