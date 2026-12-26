import type { ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import { EditCustomerButton } from "@/components/customers/customer-actions";
import { AppShell } from "@/components/layout/app-shell";
import { PageBody } from "@/components/layout/page-body";
import { CopyLink } from "@/components/orders/copy-link";
import { InvoiceCard } from "@/components/orders/invoice-card";
import {
  DeleteButton,
  EditButton,
  OrderActionsProvider,
  PayButton,
  ShipButton,
} from "@/components/orders/order-actions";
import { BayarBadge, KirimBadge } from "@/components/orders/status-badge";
import { Card } from "@/components/ui/card";
import { WhatsAppButton } from "@/components/ui/whatsapp-icon";
import {
  formatBerat,
  formatIdr,
  formatInt,
  formatKurs,
  formatPersen,
  formatTanggal,
  formatTanggalPanjang,
  formatWaktu,
  formatYuan,
} from "@/lib/format";
import { requestOrigin } from "@/lib/invoice";
import { loadOrderDetail } from "@/lib/order/detail";
import { orderIdFrom } from "@/lib/order/queries";
import { orderLinks, toPopup } from "@/lib/order/view";
import { requireUser } from "@/lib/session";

async function load(rawId: string) {
  const user = await requireUser();
  const id = orderIdFrom(rawId);
  const detail = id && (await loadOrderDetail(id, user.role));
  if (!detail) notFound();
  return { user, detail };
}

export async function generateMetadata({ params }: PageProps<"/orders/[id]">): Promise<Metadata> {
  const { detail } = await load((await params).id);
  return { title: `Pesanan ${detail.order.kode}` };
}

/** Detail Pesanan (internal). Rincian profit hanya dihitung dan dirender di server untuk admin (SPEC § 4.1). */
export default async function OrderDetailPage({ params }: PageProps<"/orders/[id]">) {
  const { user, detail } = await load((await params).id);
  const { order } = detail;
  const links = await orderLinks(order, await requestOrigin());
  const popup = toPopup(order);

  const row = (label: string, value: ReactNode, muted = false) => (
    <div className="flex justify-between gap-2">
      <dt className="text-gray-600">{label}</dt>
      <dd className={`text-end ${muted ? "text-gray-600" : "text-gray-900"}`}>{value}</dd>
    </div>
  );

  return (
    <AppShell
      user={user}
      title={`Pesanan ${order.kode}`}
      back="/orders"
      backLabel="Tabel Pesanan"
      actions={
        <a href={links.invoice} target="_blank" rel="noopener" className="btn-secondary rounded-full px-4.5">
          Lihat sebagai Pelanggan
          <ArrowTopRightOnSquareIcon className="h-4 w-4" aria-hidden />
        </a>
      }
    >
      <OrderActionsProvider afterDelete="/orders">
        <PageBody>
            {/* Satu-satunya tempat status bayar & kirim di halaman ini, dekat tombol yang mengubahnya */}
            <section
              className="card card-pekat flex flex-wrap items-center justify-between gap-3"
              aria-label="Status dan aksi"
            >
              <dl className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                <div className="flex items-center gap-2">
                  <dt className="text-gray-600">Pembayaran</dt>
                  <dd>
                    <BayarBadge status={order.statusBayar} nominalDp={order.nominalDp} />
                  </dd>
                </div>
                <div className="flex items-center gap-2">
                  <dt className="text-gray-600">Pengiriman</dt>
                  <dd>
                    <KirimBadge status={order.statusKirim} />
                  </dd>
                </div>
                <div className="flex items-center gap-2">
                  <dt className="text-gray-600">Dipesan</dt>
                  <dd className="text-gray-900">{formatTanggalPanjang(order.tanggal)}</dd>
                </div>
              </dl>
              <div className="flex flex-wrap gap-2">
                <WhatsAppButton href={links.wa} label="Kirim tagihan via WhatsApp" size="md" />
                <PayButton order={popup} size="md" />
                <ShipButton order={popup} />
                <EditButton order={popup} />
                {user.role === "admin" && <DeleteButton order={popup} />}
              </div>
            </section>

            <div className="halaman-grid lg:grid-cols-3">
              <div className="min-w-0 space-y-4 sm:space-y-6 lg:col-span-2">
                <InvoiceCard order={order} preview />

                <section className="card card-pekat">
                  <label htmlFor="invoice-link" className="card-title block">
                    Link invoice untuk pelanggan
                  </label>
                  <p className="card-subtitle">
                    Ikut terkirim di pesan WA. Hanya bisa dibuka dari perangkat yang bisa mengakses web ini.
                  </p>
                  <CopyLink url={links.invoice} />
                </section>
              </div>

              <div className="min-w-0 space-y-4 sm:space-y-6">
                <Card title="Pengiriman" pekat>
                  <dl className="space-y-3 text-sm">
                    {row("Resi lokal", order.resiLokal || "Belum diisi", !order.resiLokal)}
                    {order.catatan && (
                      <div>
                        <dt className="text-gray-600">Catatan</dt>
                        <dd className="mt-1 rounded-xl bg-blush/50 p-3 whitespace-pre-line text-gray-800">{order.catatan}</dd>
                      </div>
                    )}
                  </dl>
                </Card>

                <Card title="Pelanggan" pekat>
                  <dl className="space-y-2 text-sm">
                    {row("Nama", order.customer.nama)}
                    {row("WhatsApp", order.customer.whatsapp)}
                    {row("Alamat", order.customer.alamat || "Belum diisi", !order.customer.alamat)}
                  </dl>
                  <div className="mt-3">
                    <EditCustomerButton
                      customer={{
                        id: String(order.customer.id),
                        nama: order.customer.nama,
                        whatsapp: order.customer.whatsapp,
                        alamat: order.customer.alamat,
                        catatan: order.customer.catatan,
                      }}
                    />
                  </div>
                </Card>

                <Card title="Rincian Internal" pekat>
                  <dl className="space-y-2 text-sm">
                    {row("Tanggal", formatTanggal(order.tanggal))}
                    {row("Dibuat oleh", order.creator?.name ?? "Belum diisi")}
                    {order.updater &&
                      row(
                        "Terakhir diubah",
                        `oleh ${order.updater.name}, ${order.updatedAt ? formatWaktu(order.updatedAt) : ""}`,
                      )}
                    {row("Jenis rincian", order.tipePesanan === "JASTIP" ? "Rincian Jastip" : "Rincian Barang")}
                    {row("Kurs saat dipesan", `¥1 = ${formatKurs(order.kursSnapshot)}`)}
                    {row("Total modal", <span className="font-semibold">{formatYuan(order.totalModalYuan)}</span>)}
                    {order.tipePesanan === "JASTIP" && (
                      <>
                        {row("Total barang", `${formatInt(order.jastipQty ?? 0)} pcs`)}
                        {row("Total berat", formatBerat(order.jastipBeratKg))}
                        {row("Tarif HC (saat dipesan)", `${formatIdr(order.hcRateSnapshot)}/kg`)}
                        {row("Biaya HC", <span className="font-semibold">{formatIdr(order.biayaHcIdr)}</span>)}
                      </>
                    )}
                  </dl>
                  {order.tipePesanan !== "JASTIP" && (
                    <table className="mt-3 w-full text-xs">
                      <thead>
                        <tr className="border-b border-ink/10 text-ink-muted">
                          <th className="py-1.5 text-start font-medium">Barang</th>
                          <th className="py-1.5 text-end font-medium">Harga ¥</th>
                          <th className="py-1.5 text-end font-medium">Fee</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ink/5">
                        {order.items.map((item, i) => (
                          <tr key={i}>
                            <td className="py-1.5 pe-2">
                              {item.namaBarang} ×{item.qty}
                            </td>
                            <td className="py-1.5 text-end">{formatYuan(item.hargaYuan)}</td>
                            <td className="py-1.5 text-end">{formatPersen(item.feePersen)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </Card>

                {/* KHUSUS ADMIN: untuk tim datanya tidak dihitung dan blok ini tidak dirender sama sekali. */}
                {detail.keuangan && (
                  <section className="kartu-berry p-4 text-white sm:p-6">
                    <div className="mb-4">
                      <h2 className="text-[1.0625rem] leading-6 font-bold tracking-tight">Rincian Profit</h2>
                      <p className="mt-0.5 text-[0.8125rem] leading-5 text-white">Khusus admin</p>
                    </div>
                    <dl className="space-y-2 text-sm">
                      <div className="flex justify-between gap-2">
                        <dt>Total tagihan</dt>
                        <dd>{formatIdr(order.totalTagihan)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt>− Modal ({formatYuan(order.totalModalYuan)} × kurs)</dt>
                        <dd>{formatIdr(detail.keuangan.modalIdr)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt>− Ongkir</dt>
                        <dd>{formatIdr(detail.keuangan.ongkir)}</dd>
                      </div>
                      <div className="flex justify-between gap-2 border-t border-white/30 pt-2 text-base font-bold">
                        <dt>Profit</dt>
                        <dd>{formatIdr(detail.keuangan.profit)}</dd>
                      </div>
                    </dl>
                  </section>
                )}
              </div>
            </div>
        </PageBody>
      </OrderActionsProvider>
    </AppShell>
  );
}
