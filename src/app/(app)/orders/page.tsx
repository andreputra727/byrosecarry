import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MagnifyingGlassIcon, ShoppingBagIcon, TrashIcon } from "@heroicons/react/24/outline";
import { AppShell } from "@/components/layout/app-shell";
import { PageBody } from "@/components/layout/page-body";
import { ClampedName } from "@/components/orders/clamped-name";
import { KirimFilter } from "@/components/orders/kirim-filter";
import { NewOrderNotice } from "@/components/orders/new-order-notice";
import { HighlightRow, OrderActionsProvider, PayButton, RowMenu } from "@/components/orders/order-actions";
import { OrderTabs } from "@/components/orders/order-tabs";
import { BayarBadge, KirimBadge } from "@/components/orders/status-badge";
import { DownloadButton } from "@/components/ui/download-button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterPills, type PillItem } from "@/components/ui/filter-pills";
import { RefreshButton } from "@/components/ui/refresh-button";
import { Pagination } from "@/components/ui/pagination";
import { RingkasanPanel, Tren } from "@/components/ui/summary-panel";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { WhatsAppButton } from "@/components/ui/whatsapp-icon";
import { formatBerat, formatIdr, formatInt, formatTanggalPendek, formatYuan } from "@/lib/format";
import { requestOrigin } from "@/lib/invoice";
import {
  PER_PAGE,
  kirimValue,
  listOrders,
  orderCounts,
  orderParams,
  pageNumber,
  parseOrderFilters,
} from "@/lib/order/queries";
import { monthLabel, orderPeriodStats } from "@/lib/order/stats";
import { STATUS_BAYAR, STATUS_BAYAR_KODE, sisaTagihan } from "@/lib/order/status";
import { orderLinks, toPopup } from "@/lib/order/view";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Pesanan & Pelanggan" };

const query = (params: Record<string, string | null>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  const text = search.toString();
  return text ? `?${text}` : "";
};

export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  const user = await requireUser();
  const params = await searchParams;
  const filters = parseOrderFilters(params);
  // Filter tidak sah (status karangan, kata kunci > 100 karakter) ditolak seperti validasi Laravel.
  if (!filters) redirect("/orders");
  const page = pageNumber(params);
  // Link lama dengan tab (?tampil=…, SPEC § 11.4) dialihkan ke filter dropdown yang setara.
  if (params.tampil !== undefined) {
    redirect(`/orders${query({ ...orderParams(filters), page: page > 1 ? String(page) : null })}`);
  }
  const renderedAt = new Date().toISOString();

  // Jumlah (total, pil, tab) dari satu query; daftar barisnya diambil bersamaan.
  const [{ rows }, { bayar: counts, views: filteredViews, total }, allViews, stats, origin] = await Promise.all([
    listOrders(filters, page, 0),
    orderCounts(filters),
    // Jumlah di dropdown tidak ikut menyempit saat satu status kirim dipilih.
    filters.status_kirim ? orderCounts({ ...filters, status_kirim: null }).then((c) => c.views) : null,
    orderPeriodStats(),
    requestOrigin(),
  ]);
  const views = allViews ?? filteredViews;
  const links = await Promise.all(rows.map((row) => orderLinks(row, origin)));

  const canonical = orderParams(filters);
  const base = { q: filters.q, status_kirim: canonical.status_kirim };
  // Tombol "Tampilkan" pesanan selesai yang disembunyikan: pindah ke "Semua" dengan kata kunci dan status bayar sama.
  const tampilkanSemua = `/orders${query({ q: filters.q, status_bayar: filters.status_bayar, status_kirim: "semua" })}`;
  const pills: PillItem[] = [
    {
      label: "Semua",
      count: Object.values(counts).reduce((a, b) => a + b, 0),
      href: `/orders${query(base)}`,
      active: !filters.status_bayar,
    },
    ...STATUS_BAYAR_KODE.map((kode) => ({
      label: STATUS_BAYAR[kode],
      count: counts[kode],
      href: `/orders${query({ ...base, status_bayar: kode })}`,
      active: filters.status_bayar === kode,
    })),
  ];
  const hasFilter = Boolean(filters.q || filters.status_bayar || filters.status_kirim || filters.tampil);
  // Bawaan "Belum selesai": jumlah pesanan selesai yang cocok tetapi disembunyikan.
  const disembunyikan = filters.tampil === null ? filteredViews.selesai : 0;

  return (
    <AppShell
      user={user}
      title="Pesanan & Pelanggan"
      actions={<DownloadButton href={`/export/pesanan${query(canonical)}`}>Ekspor Excel</DownloadButton>}
    >
      <OrderActionsProvider>
        <PageBody>
            {/* Kosong bila tidak tampil; wadah kosong tidak menambah jarak (.halaman-isi > :empty). */}
            <div>
              <NewOrderNotice />
            </div>

            {/* Pola panel ringkasan yang sama dengan Dashboard (SPEC § 11.14): tanpa kotak ikon dan tanpa pil. */}
            <RingkasanPanel
              columns={[
                {
                  key: "pesanan-bulan-ini",
                  label: "Pesanan bulan ini",
                  value: formatInt(stats.jumlahIni),
                  note:
                    stats.jumlahTrend === null ? (
                      monthLabel(stats.bulan)
                    ) : (
                      <Tren persen={stats.jumlahTrend} />
                    ),
                },
                {
                  key: "tagihan-bulan-ini",
                  label: "Tagihan bulan ini",
                  value: formatIdr(stats.tagihanIni),
                  note:
                    stats.tagihanTrend === null ? (
                      "Belum Lunas, DP & Lunas"
                    ) : (
                      <Tren persen={stats.tagihanTrend} />
                    ),
                },
                {
                  key: "dp",
                  label: "DP menunggu pelunasan",
                  value: formatInt(stats.dpJumlah),
                  note: `Sisa ${formatIdr(stats.dpSisa)}`,
                },
                {
                  key: "belum-lunas",
                  label: "Belum lunas",
                  value: formatInt(stats.belumJumlah),
                  note: formatIdr(stats.belumTotal),
                },
              ]}
            />

            <section className="card" data-muat-tabel>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <OrderTabs active="orders" />

                <Form
                  key={query(canonical)}
                  action="/orders"
                  className="flex w-full flex-wrap gap-2 md:flex-nowrap xl:w-auto"
                >
                  {filters.status_bayar && <input type="hidden" name="status_bayar" value={filters.status_bayar} />}
                  <div className="relative min-w-0 basis-full md:flex-1 md:basis-0 xl:w-72 xl:flex-none xl:basis-auto">
                    <MagnifyingGlassIcon
                      className="pointer-events-none absolute inset-s-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
                      aria-hidden
                    />
                    <label htmlFor="q" className="sr-only">
                      Cari
                    </label>
                    <input
                      id="q"
                      type="search"
                      name="q"
                      defaultValue={filters.q ?? ""}
                      placeholder="Kode, nama, nomor WA, barang"
                      className="field ps-9"
                    />
                  </div>
                  <KirimFilter value={kirimValue(filters)} counts={views} />
                  <button type="submit" className="btn-primary">
                    Cari
                  </button>
                  {hasFilter && (
                    <Link href="/orders" className="btn-ghost">
                      Reset
                    </Link>
                  )}
                  <RefreshButton renderedAt={renderedAt} />
                </Form>
              </div>

              <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
                <FilterPills items={pills} label="Filter status bayar" />
                {user.role === "admin" && (
                  <Link href="/orders/terhapus" className="btn-ghost btn-sm text-gray-700">
                    <TrashIcon className="h-4 w-4" aria-hidden /> Terhapus
                  </Link>
                )}
              </div>

              {/* Pencarian tetap memberi tahu bila ada pesanan selesai yang cocok tetapi disembunyikan. */}
              {filters.q && disembunyikan > 0 && (
                <p className="mt-3 text-sm text-gray-700" role="status">
                  {formatInt(disembunyikan)} pesanan selesai juga cocok.{" "}
                  <Link href={tampilkanSemua} className="font-semibold text-berry-700 hover:underline">
                    Tampilkan
                  </Link>
                </p>
              )}

              <div data-tabel className="relative mt-4">
                <TableSkeleton />
                <table className="tabel">
                  {/* Kolom digabung bertahap supaya tabel tidak pernah digeser ke samping (SPEC § 1.2):
                      ≥ 1440px semua terpisah; 1280–1439 tanggal di bawah kode dan Yuan di bawah tagihan;
                      768–1279 tagihan di bawah kode dan status jadi satu kolom; < 768 semua di kolom pertama. */}
                  <thead className="table-head">
                    <tr>
                      <th scope="col" className="w-auto md:w-36 min-[1440px]:w-32">
                        Kode pesanan
                      </th>
                      <th scope="col" className="hidden w-28 min-[1440px]:table-cell">
                        Tanggal
                      </th>
                      <th scope="col" className="hidden md:table-cell">
                        Pelanggan
                      </th>
                      <th scope="col" className="hidden w-28 text-end! min-[1440px]:table-cell">
                        Yuan
                      </th>
                      <th scope="col" className="hidden w-36 text-end! xl:table-cell">
                        Tagihan IDR
                      </th>
                      <th scope="col" className="hidden w-36 xl:table-cell">
                        Pembayaran
                      </th>
                      <th scope="col" className="hidden w-44 xl:table-cell min-[1440px]:w-40">
                        Pengiriman
                      </th>
                      <th scope="col" className="hidden w-44 md:table-cell xl:hidden">
                        Status
                      </th>
                      <th scope="col" className="w-36 text-end!">
                        Aksi
                      </th>
                    </tr>
                  </thead>
                  <tbody className="table-body">
                    {rows.map((order, i) => {
                      const popup = toPopup(order);
                      const detail = `/orders/${order.id}`;
                      const barang = order.items.map((item) => item.namaBarang);
                      return (
                        <HighlightRow key={popup.id} id={popup.id} className="table-row">
                          <td>
                            <Link
                              href={detail}
                              className="tautan-sentuh font-semibold whitespace-nowrap text-gray-900 hover:text-berry-700"
                            >
                              {order.kode}
                            </Link>
                            <p className="text-xs text-gray-600 min-[1440px]:hidden">
                              {formatTanggalPendek(order.tanggal)}
                            </p>
                            <div className="mt-2 space-y-1 md:hidden">
                              <ClampedName name={order.customer.nama} />
                              <p className="font-semibold text-gray-900">{formatIdr(order.totalTagihan)}</p>
                              <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                                <BayarBadge status={order.statusBayar} nominalDp={order.nominalDp} />
                                <KirimBadge status={order.statusKirim} />
                              </div>
                            </div>
                            <p className="mt-1 hidden font-semibold text-gray-900 md:block xl:hidden">
                              {formatIdr(order.totalTagihan)}
                            </p>
                          </td>

                          <td className="hidden whitespace-nowrap text-gray-700 min-[1440px]:table-cell">
                            {formatTanggalPendek(order.tanggal)}
                          </td>

                          <td className="hidden md:table-cell">
                            <ClampedName name={order.customer.nama} />
                            <p className="text-xs text-gray-600">{order.customer.whatsapp}</p>
                            {order.tipePesanan === "JASTIP" ? (
                              <p className="mt-1 truncate text-xs text-gray-600">
                                Rincian Jastip · {formatInt(order.jastipQty ?? 0)} pcs · {formatBerat(order.jastipBeratKg)}
                              </p>
                            ) : (
                              <p className="mt-1 truncate text-xs text-gray-600" title={barang.join(", ")}>
                                {barang.slice(0, 2).join(", ")}
                                {barang.length > 2 && (
                                  <span className="text-gray-600"> +{barang.length - 2} lainnya</span>
                                )}
                              </p>
                            )}
                          </td>

                          <td className="hidden text-end whitespace-nowrap text-gray-700 min-[1440px]:table-cell">
                            {formatYuan(order.totalModalYuan)}
                          </td>

                          <td className="hidden text-end xl:table-cell">
                            <span className="font-semibold whitespace-nowrap text-gray-900">
                              {formatIdr(order.totalTagihan)}
                            </span>
                            {order.statusBayar === "DP" && (
                              <p className="text-xs whitespace-nowrap text-gray-600">
                                Sisa {formatIdr(sisaTagihan("DP", order.totalTagihan, order.nominalDp))}
                              </p>
                            )}
                            <p className="text-xs whitespace-nowrap text-gray-600 min-[1440px]:hidden">
                              {formatYuan(order.totalModalYuan)}
                            </p>
                          </td>

                          <td className="hidden xl:table-cell">
                            <BayarBadge status={order.statusBayar} nominalDp={order.nominalDp} />
                          </td>

                          <td className="hidden xl:table-cell">
                            <KirimBadge status={order.statusKirim} />
                            {order.resiLokal && (
                              <p className="mt-1 truncate text-xs text-gray-600" title={`Resi ${order.resiLokal}`}>
                                Resi {order.resiLokal}
                              </p>
                            )}
                          </td>

                          <td className="hidden md:table-cell xl:hidden">
                            <div className="flex flex-col items-start gap-1">
                              <BayarBadge status={order.statusBayar} nominalDp={order.nominalDp} />
                              <KirimBadge status={order.statusKirim} />
                            </div>
                            {order.resiLokal && (
                              <p className="mt-1 truncate text-xs text-gray-600">Resi {order.resiLokal}</p>
                            )}
                          </td>

                          <td>
                            {/* WhatsApp dan Bayar selalu terlihat, aksi lain di menu ⋯ */}
                            <div className="flex items-center justify-end gap-1">
                              <WhatsAppButton href={links[i].wa} label={`Kirim tagihan ${order.kode} via WhatsApp`} />
                              <PayButton order={popup} />
                              <RowMenu order={popup} detailHref={detail} canDelete={user.role === "admin"} />
                            </div>
                          </td>
                        </HighlightRow>
                      );
                    })}
                    {rows.length === 0 && (
                      <tr>
                        <td colSpan={9}>
                          {!filters.tampil && !hasFilter && views.selesai > 0 ? (
                            <EmptyState icon={ShoppingBagIcon} title="Tidak ada pesanan yang belum selesai">
                              Semua pesanan sudah selesai.{" "}
                              <Link href={tampilkanSemua} className="font-semibold text-berry-700 hover:underline">
                                Tampilkan semua
                              </Link>
                              .
                            </EmptyState>
                          ) : hasFilter ? (
                            <EmptyState icon={MagnifyingGlassIcon} title="Tidak ada pesanan yang cocok">
                              Coba kata kunci lain atau{" "}
                              <Link href="/orders" className="font-semibold text-berry-700 hover:underline">
                                reset filter
                              </Link>
                              .
                            </EmptyState>
                          ) : (
                            <EmptyState icon={ShoppingBagIcon} title="Belum ada pesanan">
                              Klik <span className="font-semibold text-berry-700">Buat Pesanan</span> di bagian atas untuk
                              mulai.
                            </EmptyState>
                          )}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Bawaan "Belum selesai" menyembunyikan pesanan Lunas + Selesai (tetap dihitung di dashboard dan laporan). */}
              {disembunyikan > 0 && (
                <p className="mt-3 text-xs text-gray-600" data-testid="selesai-disembunyikan">
                  {formatInt(disembunyikan)} pesanan selesai disembunyikan ·{" "}
                  <Link href={tampilkanSemua} className="tautan-sentuh font-semibold text-berry-700 hover:underline">
                    Tampilkan
                  </Link>
                </p>
              )}

              <Pagination
                path="/orders"
                params={canonical}
                page={page}
                perPage={PER_PAGE}
                total={total}
                count={rows.length}
              />
            </section>
        </PageBody>
      </OrderActionsProvider>
    </AppShell>
  );
}
