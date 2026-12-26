import type { Metadata } from "next";
import { TrashIcon } from "@heroicons/react/24/outline";
import { AppShell } from "@/components/layout/app-shell";
import { PageBody } from "@/components/layout/page-body";
import { RestoreButton } from "@/components/orders/restore-button";
import { BayarBadge, KirimBadge } from "@/components/orders/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Pagination } from "@/components/ui/pagination";
import { formatIdr, formatTanggalPendek, formatWaktu } from "@/lib/format";
import { PER_PAGE, listDeletedOrders, pageNumber } from "@/lib/order/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Pesanan Terhapus" };

/** Pesanan yang dihapus (KHUSUS ADMIN, SPEC § 11.3). Tim mendapat 403 dari requireAdmin(). */
export default async function DeletedOrdersPage({ searchParams }: PageProps<"/orders/terhapus">) {
  const user = await requireAdmin();
  const page = pageNumber(await searchParams);
  const { rows, total } = await listDeletedOrders(page);

  return (
    <AppShell user={user} title="Pesanan Terhapus" back="/orders" backLabel="Tabel Pesanan">
      <PageBody>
          <section className="card">
            <div>
              <h2 className="card-title">Pesanan yang dihapus</h2>
              <p className="card-subtitle max-w-3xl">
                Tidak dihitung di dashboard, grafik, ekspor, dan Rekap Keuangan, dan link invoice-nya tidak bisa
                dibuka. Pulihkan untuk mengembalikannya seperti semula, dengan kode yang sama.
              </p>
            </div>

            <div className="mt-4">
              <table className="tabel">
                <thead className="table-head">
                  <tr>
                    <th scope="col" className="w-auto md:w-36">
                      Kode pesanan
                    </th>
                    <th scope="col" className="hidden md:table-cell">
                      Pelanggan
                    </th>
                    <th scope="col" className="hidden w-36 text-end! lg:table-cell">
                      Tagihan IDR
                    </th>
                    <th scope="col" className="hidden w-44 min-[1440px]:table-cell">
                      Status
                    </th>
                    <th scope="col" className="hidden w-52 sm:table-cell">
                      Dihapus
                    </th>
                    <th scope="col" className="w-32 text-end!">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="table-body">
                  {rows.map((order) => (
                    <tr key={String(order.id)} className="table-row">
                      <td>
                        <p className="font-semibold whitespace-nowrap text-gray-900">{order.kode}</p>
                        <p className="text-xs text-gray-600">{formatTanggalPendek(order.tanggal)}</p>
                        <p className="mt-1 truncate text-xs text-gray-600 md:hidden">{order.customer.nama}</p>
                      </td>
                      <td className="hidden md:table-cell">
                        <p className="truncate font-medium text-gray-900">{order.customer.nama}</p>
                        <p className="text-xs text-gray-600">{order.customer.whatsapp}</p>
                      </td>
                      <td className="hidden text-end font-semibold whitespace-nowrap text-gray-900 lg:table-cell">
                        {formatIdr(order.totalTagihan)}
                      </td>
                      <td className="hidden min-[1440px]:table-cell">
                        <div className="flex flex-col items-start gap-1">
                          <BayarBadge status={order.statusBayar} nominalDp={order.nominalDp} />
                          <KirimBadge status={order.statusKirim} />
                        </div>
                      </td>
                      <td className="hidden text-gray-700 sm:table-cell">
                        <p>{order.deletedAt ? formatWaktu(order.deletedAt) : ""}</p>
                        <p className="text-xs text-gray-600">oleh {order.deleter?.name ?? "akun yang sudah dihapus"}</p>
                      </td>
                      <td className="text-end">
                        <RestoreButton orderId={String(order.id)} kode={order.kode} />
                      </td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={6}>
                        <EmptyState icon={TrashIcon} title="Tidak ada pesanan yang dihapus" />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <Pagination path="/orders/terhapus" params={{}} page={page} perPage={PER_PAGE} total={total} count={rows.length} />
          </section>
      </PageBody>
    </AppShell>
  );
}
