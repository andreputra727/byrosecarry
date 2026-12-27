import Decimal from "decimal.js";
import { formatBerat, formatIdr, formatInt, formatTanggalPanjang } from "@/lib/format";
import { sisaTagihan } from "@/lib/order/status";
import type { OrderRow } from "@/lib/order/queries";
import { BayarBadge } from "./status-badge";

/** Data invoice: sama untuk halaman pelanggan dan Detail Pesanan. Tidak memuat modal, kurs, atau profit. */
export type InvoiceData = Pick<OrderRow, "kode" | "tanggal" | "totalTagihan" | "statusBayar" | "nominalDp"> & {
  tipePesanan?: "BARANG" | "JASTIP";
  jastipQty?: number | null;
  jastipBeratKg?: OrderRow["jastipBeratKg"];
  hcRateSnapshot?: OrderRow["hcRateSnapshot"];
  biayaHcIdr?: OrderRow["biayaHcIdr"];
  customer: { nama: string; alamat: string | null };
  items: {
    namaBarang: string;
    qty: number;
    ongkirIdr: OrderRow["items"][number]["ongkirIdr"];
    hargaSatuanIdr: OrderRow["items"][number]["hargaSatuanIdr"];
    subtotalIdr: OrderRow["items"][number]["subtotalIdr"];
  }[];
};

/**
 * Isi invoice (SPEC § 1.2). `preview`: dipakai di Detail Pesanan internal, judul jadi h2 dan status bayar
 * tidak diulang karena sudah ada di bar aksi.
 */
export function InvoiceCard({ order, preview = false }: { order: InvoiceData; preview?: boolean }) {
  const Title = preview ? "h2" : "h1";
  return (
    <div className="invoice-kartu card card-pekat overflow-hidden p-0">
      <div className="flex items-start justify-between bg-linear-to-br from-berry to-berry-700 px-6 py-5 text-white">
        <div>
          <p className="text-sm text-white">BYROSECARRY</p>
          <Title className="text-2xl font-bold tracking-tight">Invoice</Title>
        </div>
        <div className="text-end">
          <p className="font-semibold">{order.kode}</p>
          <p className="text-sm text-white">{formatTanggalPanjang(order.tanggal)}</p>
        </div>
      </div>

      <div className="space-y-6 p-6">
        <div className="flex flex-wrap justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-ink-muted">Kepada</p>
            <p className="font-semibold">{order.customer.nama}</p>
            {order.customer.alamat && <p className="text-sm text-gray-600">{order.customer.alamat}</p>}
          </div>
          {!preview && (
            <div className="text-end">
              <p className="text-xs font-medium text-ink-muted">Status</p>
              <BayarBadge status={order.statusBayar} nominalDp={order.nominalDp} />
            </div>
          )}
        </div>

        {order.tipePesanan === "JASTIP" ? (() => {
          const biayaHc = new Decimal(String(order.biayaHcIdr ?? 0));
          const hargaBarang = new Decimal(String(order.totalTagihan)).minus(biayaHc);
          return (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink/10 text-start text-xs text-ink-muted">
                  <th className="py-2 pe-2 text-start font-medium">Ringkasan Belanja (Jastip)</th>
                  <th className="py-2 ps-2 text-end font-medium">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/5">
                <tr>
                  <td className="py-2 pe-2 align-top">
                    <span className="font-medium text-gray-900">Total Belanja Barang</span>
                    <span className="mt-0.5 block text-xs text-gray-600">
                      {formatInt(order.jastipQty ?? 0)} pcs
                    </span>
                  </td>
                  <td className="py-2 ps-2 text-end align-top font-medium whitespace-nowrap">
                    {formatIdr(hargaBarang)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pe-2 align-top">
                    <span className="font-medium text-gray-900">Biaya Hand Carry (Fee HC)</span>
                    <span className="mt-0.5 block text-xs text-gray-600">
                      {formatBerat(order.jastipBeratKg)} × {formatIdr(order.hcRateSnapshot)}/kg
                    </span>
                  </td>
                  <td className="py-2 ps-2 text-end align-top font-medium whitespace-nowrap">
                    {formatIdr(biayaHc)}
                  </td>
                </tr>
              </tbody>
            </table>
          );
        })() : (
          /* Di HP (< 640px) kolom Harga, Qty, dan Ongkir pindah ke baris kecil di bawah nama barang,
              jadi tabel hanya dua kolom dan Subtotal selalu terlihat tanpa geser. */
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-ink/10 text-start text-xs text-ink-muted">
                <th className="py-2 pe-2 text-start font-medium">Barang</th>
                <th className="hidden px-2 py-2 text-end font-medium sm:table-cell">Harga</th>
                <th className="hidden px-2 py-2 text-end font-medium sm:table-cell">Qty</th>
                <th className="hidden px-2 py-2 text-end font-medium sm:table-cell">Ongkir</th>
                <th className="py-2 ps-2 text-end font-medium">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/5">
              {order.items.map((item, i) => (
                <tr key={i}>
                  <td className="py-2 pe-2 align-top">
                    <span className="wrap-anywhere">{item.namaBarang}</span>
                    <span className="mt-0.5 block text-xs text-gray-600 sm:hidden">
                      <span className="whitespace-nowrap">
                        {formatIdr(item.hargaSatuanIdr)} × {item.qty}
                      </span>
                      {", "}
                      <span className="whitespace-nowrap">Ongkir {formatIdr(item.ongkirIdr)}</span>
                    </span>
                  </td>
                  <td className="hidden px-2 py-2 text-end align-top whitespace-nowrap sm:table-cell">
                    {formatIdr(item.hargaSatuanIdr)}
                  </td>
                  <td className="hidden px-2 py-2 text-end align-top sm:table-cell">{item.qty}</td>
                  <td className="hidden px-2 py-2 text-end align-top whitespace-nowrap sm:table-cell">
                    {formatIdr(item.ongkirIdr)}
                  </td>
                  <td className="py-2 ps-2 text-end align-top font-medium whitespace-nowrap">
                    {formatIdr(item.subtotalIdr)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <dl className="ms-auto max-w-xs space-y-1 text-sm">
          <div className="flex justify-between text-base font-bold">
            <dt>Total Tagihan</dt>
            <dd className="text-berry-700">{formatIdr(order.totalTagihan)}</dd>
          </div>
          {order.statusBayar === "DP" && (
            <>
              <div className="flex justify-between">
                <dt>Sudah DP</dt>
                <dd>{formatIdr(order.nominalDp)}</dd>
              </div>
              <div className="flex justify-between font-semibold">
                <dt>Sisa Pelunasan</dt>
                <dd>{formatIdr(sisaTagihan("DP", order.totalTagihan, order.nominalDp))}</dd>
              </div>
            </>
          )}
        </dl>
      </div>
    </div>
  );
}
