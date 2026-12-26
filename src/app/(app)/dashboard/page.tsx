import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { ArrowTopRightOnSquareIcon, ChartBarIcon, ShoppingBagIcon } from "@heroicons/react/24/outline";
import { isEmptySeries } from "@/components/dashboard/chart-axes";
import { OmsetChart } from "@/components/dashboard/omset-chart";
import { RevealOnce } from "@/components/dashboard/reveal-once";
import { StatusBayarBar } from "@/components/dashboard/status-bayar";
import { SummaryPanel } from "@/components/dashboard/summary-panel";
import { AppShell } from "@/components/layout/app-shell";
import { PageBody } from "@/components/layout/page-body";
import { Splash } from "@/components/layout/splash";
import { ClampedName } from "@/components/orders/clamped-name";
import { HighlightRow, OrderActionsProvider, PayButton } from "@/components/orders/order-actions";
import { BayarBadge } from "@/components/orders/status-badge";
import { Card } from "@/components/ui/card";
import { DownloadButton } from "@/components/ui/download-button";
import { EmptyState } from "@/components/ui/empty-state";
import { WhatsAppButton } from "@/components/ui/whatsapp-icon";
import {
  dashboardSummary,
  latestOrders,
  monthlyPendapatan,
  monthlyRecap,
  pelangganBaruBulanIni,
  statusBayarRingkasan,
} from "@/lib/dashboard";
import { formatIdr, formatTanggal } from "@/lib/format";
import { getKursView } from "@/lib/kurs/current";
import { requestOrigin } from "@/lib/invoice";
import { orderLinks, toPopup } from "@/lib/order/view";
import { requireUser } from "@/lib/session";
import { SPLASH_COOKIE } from "@/lib/splash";

export const metadata: Metadata = { title: "Dashboard" };

/**
 * Dashboard (SPEC § 1.2, § 2.3, § 11.14). Data dibentuk per peran di server (§ 4.1): untuk tim, profit dan data
 * grafik bulanan tidak dihitung sama sekali, jadi tidak ada di HTML maupun payload RSC.
 */
export default async function DashboardPage() {
  const user = await requireUser();
  const isAdmin = user.role === "admin";

  const [summary, monthly, statusRows, latest, origin, income, newCustomers, kurs] = await Promise.all([
    isAdmin ? dashboardSummary(true) : dashboardSummary(false),
    isAdmin ? monthlyRecap(6) : Promise.resolve(null),
    statusBayarRingkasan(),
    latestOrders(5),
    requestOrigin(),
    monthlyPendapatan(6),
    pelangganBaruBulanIni(),
    getKursView(),
  ]);
  const chartPoints = monthly?.map((m) => ({ label: m.label, omset: m.omset.toNumber(), profit: m.profit.toNumber() }));
  const links = await Promise.all(latest.map((order) => orderLinks(order, origin)));
  const splash = (await cookies()).has(SPLASH_COOKIE);
  const totalStatus = statusRows.reduce((sum, row) => sum + row.jumlah, 0);

  return (
    <AppShell
      user={user}
      title="Dashboard"
      actions={
        isAdmin && <DownloadButton href="/export/rekap-keuangan">Ekspor Rekap Keuangan</DownloadButton>
      }
    >
      {splash && <Splash />}
      <RevealOnce />
      <OrderActionsProvider>
        <PageBody>
          {/* Panel ringkasan (SPEC § 11.14). Data profit hanya ditambahkan untuk admin; tim tidak menerima kuncinya. */}
          <SummaryPanel
            summary={summary}
            incomeSeries={income.map((m) => ({ label: m.label, value: m.pendapatan.toNumber() }))}
            rate={kurs.rate}
            newCustomers={newCustomers}
            reveal={0}
            {...(monthly && { profitSeries: monthly.map((m) => ({ label: m.label, value: m.profit.toNumber() })) })}
          />

          {/* Admin: grafik (2/3) + status pembayaran (1/3), lalu Pesanan Terbaru selebar penuh.
              Tim: status pembayaran (1/3) + Pesanan Terbaru (2/3). Kartu sebaris sama tinggi. */}
          <div className="halaman-grid lg:grid-cols-3">
            {monthly && (
              <Card
                title="Omset vs Profit per Bulan"
                subtitle="6 bulan terakhir, dari semua pesanan aktif (Belum Lunas, DP, Lunas) termasuk yang belum lunas"
                className="flex min-w-0 flex-col lg:col-span-2"
                angkat
                reveal={1}
              >
                {chartPoints && isEmptySeries(chartPoints) ? (
                  <div className="flex flex-1 items-center justify-center">
                    <EmptyState icon={ChartBarIcon} title="Belum ada data pesanan">
                      Grafik terisi setelah ada pesanan Belum Lunas, DP, atau Lunas dalam 6 bulan terakhir.
                    </EmptyState>
                  </div>
                ) : (
                  <OmsetChart
                    data={chartPoints ?? []}
                    label={`Grafik garis omset (nilai pesanan) dan profit (estimasi) per bulan, satu sumbu Rupiah: ${monthly
                      .map((m) => `${m.label} omset ${formatIdr(m.omset)}, profit ${formatIdr(m.profit)}`)
                      .join("; ")}`}
                  />
                )}
              </Card>
            )}

            <Card
              title="Status Pembayaran"
              subtitle="Semua pesanan"
              className="flex min-w-0 flex-col"
              angkat
              reveal={2}
            >
              <StatusBayarBar rows={statusRows} total={totalStatus} />
            </Card>

            <Card
              title="Pesanan Terbaru"
              subtitle="5 pesanan terakhir"
              className={`min-w-0 ${isAdmin ? "lg:col-span-3" : "lg:col-span-2"}`}
              reveal={3}
              actions={
                <Link href="/orders" className="btn-ghost btn-sm">
                  Lihat semua
                  <ArrowTopRightOnSquareIcon className="h-4 w-4" aria-hidden />
                </Link>
              }
            >
              <table className="tabel">
                <thead className="table-head">
                  <tr>
                    <th scope="col">Pesanan</th>
                    <th scope="col" className="hidden md:table-cell">
                      Pelanggan
                    </th>
                    <th scope="col" className="hidden w-36 text-end! sm:table-cell">
                      Total Tagihan
                    </th>
                    <th scope="col" className="hidden w-40 md:table-cell">
                      Status Bayar
                    </th>
                    <th scope="col" className="w-28 text-end! sm:w-36">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="table-body">
                  {latest.map((order, i) => {
                    const popup = toPopup(order);
                    return (
                      <HighlightRow key={popup.id} id={popup.id} className="table-row">
                        <td>
                          <Link
                            href={`/orders/${order.id}`}
                            className="tautan-sentuh font-semibold whitespace-nowrap text-gray-900 hover:text-berry-700"
                          >
                            {order.kode}
                          </Link>
                          <p className="text-xs text-gray-600">{formatTanggal(order.tanggal)}</p>
                          <div className="mt-1 space-y-1 md:hidden">
                            <ClampedName name={order.customer.nama} />
                            <p className="font-semibold whitespace-nowrap text-gray-900 sm:hidden">
                              {formatIdr(order.totalTagihan)}
                            </p>
                            <BayarBadge status={order.statusBayar} nominalDp={order.nominalDp} />
                          </div>
                        </td>
                        <td className="hidden md:table-cell">
                          <ClampedName name={order.customer.nama} />
                          <p className="text-xs text-gray-600">{order.customer.whatsapp}</p>
                        </td>
                        <td className="hidden text-end font-semibold whitespace-nowrap text-gray-900 sm:table-cell">
                          {formatIdr(order.totalTagihan)}
                        </td>
                        <td className="hidden md:table-cell">
                          <BayarBadge status={order.statusBayar} nominalDp={order.nominalDp} />
                        </td>
                        <td>
                          <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:justify-end">
                            <WhatsAppButton href={links[i].wa} label={`Kirim tagihan ${order.kode} via WhatsApp`} />
                            <PayButton order={popup} />
                          </div>
                        </td>
                      </HighlightRow>
                    );
                  })}
                  {latest.length === 0 && (
                    <tr>
                      <td colSpan={5}>
                        <EmptyState icon={ShoppingBagIcon} title="Belum ada pesanan">
                          Klik <span className="font-semibold text-berry-700">Buat Pesanan</span> di bagian atas untuk
                          mulai.
                        </EmptyState>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
          </div>
        </PageBody>
      </OrderActionsProvider>
    </AppShell>
  );
}
