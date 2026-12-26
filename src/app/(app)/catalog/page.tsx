import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import Decimal from "decimal.js";
import { ArrowTopRightOnSquareIcon, MagnifyingGlassIcon, PencilIcon, PlusIcon, TagIcon } from "@heroicons/react/24/outline";
import { AppShell } from "@/components/layout/app-shell";
import { PageBody } from "@/components/layout/page-body";
import { DeleteButton, HitungPesanButton } from "@/components/catalog/card-actions";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterPills } from "@/components/ui/filter-pills";
import { ICON_BUTTON } from "@/components/ui/icon-button";
import { Pagination } from "@/components/ui/pagination";
import { CATALOG_PER_PAGE, kategoriCounts, listCatalog, parseCatalogFilters } from "@/lib/catalog";
import { formatIdr, formatYuan } from "@/lib/format";
import { getKursView } from "@/lib/kurs/current";
import { pageNumber } from "@/lib/order/queries";
import { photoUrl } from "@/lib/photo";
import { requireUser } from "@/lib/session";
import { deleteCatalogItem } from "./actions";

export const metadata: Metadata = { title: "Katalog Barang" };

const href = (params: Record<string, string | null>) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `/catalog?${text}` : "/catalog";
};

export default async function CatalogPage({ searchParams }: PageProps<"/catalog">) {
  const user = await requireUser();
  const params = await searchParams;
  const filters = parseCatalogFilters(params);
  if (!filters) redirect("/catalog");
  const page = pageNumber(params);

  const [{ rows, total }, counts, kurs] = await Promise.all([
    listCatalog(filters, page),
    kategoriCounts(),
    getKursView(),
  ]);
  const filtered = Boolean(filters.q || filters.kategori);

  const pills = [
    {
      label: "Semua",
      count: counts.reduce((sum, row) => sum + row.count, 0),
      href: href({ q: filters.q }),
      active: !filters.kategori,
    },
    ...counts.map((row) => ({
      label: row.kategori,
      count: row.count,
      href: href({ q: filters.q, kategori: row.kategori }),
      active: filters.kategori === row.kategori,
    })),
  ];

  return (
    <AppShell
      user={user}
      title="Katalog Barang"
      actions={
        <Link href="/catalog/create" className="btn-primary">
          <PlusIcon className="h-4 w-4" aria-hidden /> Tambah Barang
        </Link>
      }
    >
      <PageBody>
          <section className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="card-title">Barang Jual Jastip</h2>
                <p className="card-subtitle">
                  Klik <span className="font-semibold text-berry-700">Hitung / Pesan</span> untuk langsung membuat
                  pesanan dari barang ini.
                </p>
              </div>
              <Form
                key={`${filters.q ?? ""}|${filters.kategori ?? ""}`}
                action="/catalog"
                className="flex w-full gap-2 md:w-auto"
              >
                {filters.kategori && <input type="hidden" name="kategori" value={filters.kategori} />}
                <div className="relative min-w-0 flex-1 md:w-72 md:flex-none">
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
                    placeholder="Judul, supplier, atau WeChat"
                    className="field ps-9"
                  />
                </div>
                <button type="submit" className="btn-primary">
                  Cari
                </button>
                {filtered && (
                  <Link href="/catalog" className="btn-ghost">
                    Reset
                  </Link>
                )}
              </Form>
            </div>

            {counts.length > 0 && <FilterPills items={pills} label="Filter kategori" />}

            {rows.length === 0 ? (
              filtered ? (
                <EmptyState icon={MagnifyingGlassIcon} title="Tidak ada barang yang cocok">
                  Coba kata kunci lain atau{" "}
                  <Link href="/catalog" className="font-semibold text-berry-700 hover:underline">
                    reset filter
                  </Link>
                  .
                </EmptyState>
              ) : (
                <EmptyState icon={TagIcon} title="Katalog masih kosong">
                  <Link href="/catalog/create" className="btn-primary mt-2">
                    <PlusIcon className="h-4 w-4" aria-hidden /> Tambah Barang
                  </Link>
                </EmptyState>
              )
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {rows.map((item) => {
                  const id = String(item.id);
                  const foto = photoUrl(item.foto);
                  return (
                    <article key={id} className="card-inner card-lift flex flex-col overflow-hidden p-0">
                      <div className="relative aspect-4/3 bg-blush">
                        {foto ? (
                          // eslint-disable-next-line @next/next/no-img-element -- foto lokal di balik login, bukan untuk next/image
                          <img
                            src={foto}
                            alt={item.judul}
                            width={400}
                            height={300}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-berry/50">
                            <TagIcon className="h-10 w-10" aria-hidden />
                          </div>
                        )}
                        <span className="absolute inset-s-3 top-3 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-berry-700 shadow-sm">
                          {item.kategori}
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col gap-3 p-4">
                        <div className="min-w-0">
                          <h3 className="font-semibold wrap-break-word text-gray-900">{item.judul}</h3>
                          {(item.supplier || item.wechat) && (
                            <p className="text-sm wrap-break-word text-gray-600">
                              {item.supplier}
                              {item.wechat && (
                                <span className="block text-xs text-gray-600">WeChat: {item.wechat}</span>
                              )}
                            </p>
                          )}
                        </div>

                        <dl className="grid grid-cols-2 gap-2 border-y border-ink/10 py-3 text-sm">
                          <div>
                            <dt className="text-xs text-gray-600">Modal</dt>
                            <dd className="font-semibold whitespace-nowrap text-gray-900">
                              {formatYuan(item.hargaModalYuan)}
                            </dd>
                            {kurs.rate && (
                              <dd className="text-xs whitespace-nowrap text-gray-600">
                                ≈ {formatIdr(new Decimal(String(item.hargaModalYuan)).times(kurs.rate))}
                              </dd>
                            )}
                          </div>
                          <div>
                            <dt className="text-xs text-gray-600">Rekomendasi jual</dt>
                            <dd className="font-semibold whitespace-nowrap text-berry-700">
                              {item.hargaJualIdr && !item.hargaJualIdr.isZero()
                                ? formatIdr(item.hargaJualIdr)
                                : "Belum diisi"}
                            </dd>
                          </div>
                        </dl>

                        <div className="mt-auto flex flex-wrap gap-2 pt-1">
                          <HitungPesanButton namaBarang={item.judul} hargaYuan={Number(item.hargaModalYuan)} />
                          {item.linkChina && (
                            <a
                              href={item.linkChina}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-outline btn-sm"
                            >
                              Tautan China <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" aria-hidden />
                            </a>
                          )}
                        </div>
                        <div className="flex justify-end gap-1">
                          <Link
                            href={`/catalog/${id}/edit`}
                            aria-label={`Ubah ${item.judul}`}
                            title={`Ubah ${item.judul}`}
                            className={ICON_BUTTON.ghost}
                          >
                            <PencilIcon className="h-4 w-4" aria-hidden />
                          </Link>
                          <DeleteButton
                            action={deleteCatalogItem.bind(null, id)}
                            label={`Hapus ${item.judul}`}
                            confirmText={`Hapus ${item.judul} dari katalog?`}
                          />
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <Pagination
              path="/catalog"
              params={filters}
              page={page}
              perPage={CATALOG_PER_PAGE}
              total={total}
              count={rows.length}
            />
          </section>
      </PageBody>
    </AppShell>
  );
}
