import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MagnifyingGlassIcon, UsersIcon } from "@heroicons/react/24/outline";
import {
  ArchiveCustomerButton,
  DeleteCustomerButton,
  EditCustomerButton,
} from "@/components/customers/customer-actions";
import { AppShell } from "@/components/layout/app-shell";
import { PageBody } from "@/components/layout/page-body";
import { OrderTabs } from "@/components/orders/order-tabs";
import { Badge } from "@/components/ui/badge";
import { DownloadButton } from "@/components/ui/download-button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterPills } from "@/components/ui/filter-pills";
import { RefreshButton } from "@/components/ui/refresh-button";
import { Pagination } from "@/components/ui/pagination";
import { RingkasanPanel, Tren } from "@/components/ui/summary-panel";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { PER_PAGE, customerStatusCounts, listCustomers } from "@/lib/customers";
import { formatIdr, formatInt, formatTanggal } from "@/lib/format";
import { normalizeWhatsApp } from "@/lib/order/parse";
import { pageNumber, parseQuery } from "@/lib/order/queries";
import { customerStats, monthLabel } from "@/lib/order/stats";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Pesanan & Pelanggan" };

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  const user = await requireUser();
  const params = await searchParams;
  const filters = parseQuery(params);
  if (!filters) redirect("/customers");
  const page = pageNumber(params);
  const renderedAt = new Date().toISOString();

  const archived = filters.status === "arsip";
  const [{ rows, total }, stats, statusCounts] = await Promise.all([
    listCustomers(filters.q, page, archived ? "arsip" : "aktif"),
    customerStats(),
    customerStatusCounts(filters.q),
  ]);
  const search = (params: Record<string, string | null>) => {
    const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1])));
    return query.size ? `?${query}` : "";
  };
  const exportHref = `/export/pelanggan${search(filters)}`;
  // Pelanggan diarsipkan (SPEC § 11.5): tidak tampil di daftar bawaan dan pencarian CRM.
  const statusPills = [
    { label: "Aktif", count: statusCounts.aktif, href: `/customers${search({ q: filters.q })}`, active: !archived },
    {
      label: "Diarsipkan",
      count: statusCounts.arsip,
      href: `/customers${search({ q: filters.q, status: "arsip" })}`,
      active: archived,
    },
  ];

  return (
    <AppShell
      user={user}
      title="Pesanan & Pelanggan"
      actions={<DownloadButton href={exportHref}>Ekspor Excel</DownloadButton>}
    >
      <PageBody>
          {/* Pola panel ringkasan yang sama dengan Dashboard (SPEC § 11.14): tanpa kotak ikon dan tanpa pil. */}
          <RingkasanPanel
            columns={[
              {
                key: "total",
                label: "Total pelanggan",
                value: formatInt(stats.total),
                note: "Otomatis masuk dari pesanan",
              },
              {
                key: "baru",
                label: "Pelanggan baru bulan ini",
                value: formatInt(stats.baruIni),
                note:
                  stats.baruTrend === null ? (
                    monthLabel(stats.bulan)
                  ) : (
                    <Tren persen={stats.baruTrend} />
                  ),
              },
              { key: "repeat", label: "Repeat order", value: formatInt(stats.repeat), note: "≥ 2 pesanan" },
            ]}
          />

          <section className="card" data-muat-tabel>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <OrderTabs active="customers" />

              <Form key={filters.q ?? ""} action="/customers" className="flex w-full gap-2 md:w-auto">
                {archived && <input type="hidden" name="status" value="arsip" />}
                <div className="relative min-w-0 flex-1 md:w-72 md:flex-none">
                  <MagnifyingGlassIcon
                    className="pointer-events-none absolute inset-s-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
                    aria-hidden
                  />
                  <label htmlFor="q" className="sr-only">
                    Cari pelanggan
                  </label>
                  <input
                    id="q"
                    type="search"
                    name="q"
                    defaultValue={filters.q ?? ""}
                    placeholder="Nama atau nomor WA"
                    className="field ps-9"
                  />
                </div>
                <button type="submit" className="btn-primary">
                  Cari
                </button>
                {(filters.q || archived) && (
                  <Link href="/customers" className="btn-ghost">
                    Reset
                  </Link>
                )}
                <RefreshButton renderedAt={renderedAt} />
              </Form>
            </div>

            <FilterPills items={statusPills} label="Filter status pelanggan" className="mt-4" />

            <div data-tabel className="relative mt-4">
              <TableSkeleton />
              <table className="tabel">
                <thead className="table-head">
                  <tr>
                    <th scope="col">Pelanggan</th>
                    <th scope="col" className="hidden xl:table-cell">
                      Alamat
                    </th>
                    <th scope="col" className="hidden w-20 text-end! md:table-cell">
                      Pesanan
                    </th>
                    <th scope="col" className="hidden w-36 text-end! sm:table-cell">
                      Total Belanja
                    </th>
                    {/* 1024–1279px (sidebar tampil, kartu sempit): kolom ini disembunyikan supaya nama dan nomor WA muat. */}
                    <th scope="col" className="hidden w-36 md:table-cell lg:hidden xl:table-cell">
                      Pesanan Terakhir
                    </th>
                    <th scope="col" className="w-36 text-end!">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="table-body">
                  {rows.map((customer) => {
                    const wa = normalizeWhatsApp(customer.whatsapp);
                    const editable = {
                      id: String(customer.id),
                      nama: customer.nama,
                      whatsapp: customer.whatsapp,
                      alamat: customer.alamat,
                      catatan: customer.catatan,
                    };
                    return (
                      <tr key={customer.id} className="table-row">
                        <td>
                          <div className="flex items-center gap-3">
                            <span
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-caramel/40 text-sm font-bold text-gray-900"
                              aria-hidden
                            >
                              {[...customer.nama][0]?.toLocaleUpperCase("id")}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-medium text-gray-900" title={customer.nama}>
                                {customer.nama}
                              </p>
                              <p className="text-xs text-gray-600">{customer.whatsapp}</p>
                              {customer.archived && (
                                <Badge variant="neutral" className="mt-1">
                                  Diarsipkan
                                </Badge>
                              )}
                              <p className="text-xs text-gray-600 sm:hidden">
                                {customer.jumlahPesanan} pesanan, {formatIdr(customer.totalBelanja)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td
                          className="hidden truncate text-gray-600 xl:table-cell"
                          title={customer.alamat ?? undefined}
                        >
                          {customer.alamat || "Belum diisi"}
                        </td>
                        <td className="hidden text-end md:table-cell">
                          <Link
                            href={`/orders?${new URLSearchParams({ q: customer.whatsapp })}`}
                            className="font-semibold text-berry-700 hover:underline"
                          >
                            {customer.jumlahPesanan}
                          </Link>
                        </td>
                        <td className="hidden text-end font-semibold whitespace-nowrap text-gray-900 sm:table-cell">
                          {formatIdr(customer.totalBelanja)}
                        </td>
                        <td className="hidden whitespace-nowrap text-gray-600 md:table-cell lg:hidden xl:table-cell">
                          {customer.pesananTerakhir ? formatTanggal(customer.pesananTerakhir) : "Belum ada pesanan"}
                        </td>
                        <td className="text-end">
                          <div className="flex items-center justify-end gap-1">
                          <EditCustomerButton customer={editable} compact />
                          <ArchiveCustomerButton customer={editable} archived={customer.archived} />
                          {customer.semuaPesanan === 0 && <DeleteCustomerButton customer={editable} />}
                          {wa ? (
                            <a
                              href={`https://wa.me/${wa}`}
                              target="_blank"
                              rel="noopener"
                              title={`Chat WhatsApp dengan ${customer.nama}`}
                              aria-label={`Chat WhatsApp dengan ${customer.nama}`}
                              className="btn btn-sm h-8 w-8 shrink-0 bg-success-700 p-0 text-white hover:bg-success-700/90"
                            >
                              <WhatsAppIcon className="h-4 w-4" />
                            </a>
                          ) : (
                            <Badge variant="danger">Format WA salah</Badge>
                          )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={6}>
                        {archived && !filters.q ? (
                          <EmptyState icon={UsersIcon} title="Belum ada pelanggan yang diarsipkan" />
                        ) : filters.q ? (
                          <EmptyState icon={MagnifyingGlassIcon} title="Tidak ada pelanggan yang cocok" />
                        ) : (
                          <EmptyState icon={UsersIcon} title="Belum ada pelanggan">
                            Pelanggan otomatis masuk saat pesanan dibuat.
                          </EmptyState>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              path="/customers"
              params={filters}
              page={page}
              perPage={PER_PAGE}
              total={total}
              count={rows.length}
            />
            <p className="card-subtitle mt-4">
              Total belanja hanya menghitung pesanan Belum Lunas, DP, dan Lunas (tidak termasuk Dibatalkan/Refunded).
            </p>
          </section>
      </PageBody>
    </AppShell>
  );
}
