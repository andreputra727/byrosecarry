import type { Metadata } from "next";
import type { ReactNode } from "react";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  BuildingOffice2Icon,
  CalendarIcon,
  CubeIcon,
  MagnifyingGlassIcon,
  PencilIcon,
  PlusIcon,
  UserCircleIcon,
  UsersIcon,
} from "@heroicons/react/24/outline";
import { AppShell } from "@/components/layout/app-shell";
import { PageBody } from "@/components/layout/page-body";
import { DeleteButton } from "@/components/catalog/card-actions";
import { ClampText } from "@/components/catalog/clamp-text";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { DownloadButton } from "@/components/ui/download-button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterPills } from "@/components/ui/filter-pills";
import { ICON_BUTTON } from "@/components/ui/icon-button";
import { Pagination } from "@/components/ui/pagination";
import { VISIT_PER_PAGE, listVisits, parseVisitFilters, statusCounts } from "@/lib/factory-visits";
import { formatTanggal } from "@/lib/format";
import { pageNumber } from "@/lib/order/queries";
import { photoUrl } from "@/lib/photo";
import { requireUser } from "@/lib/session";
import { STATUS_NEGOSIASI, statusNegosiasiLabel } from "@/lib/validation/catalog";
import { deleteFactoryVisit } from "./actions";

export const metadata: Metadata = { title: "Direktori Kunjungan Pabrik" };

// Status negosiasi = titik warna + teks, sama dengan status di tabel (SPEC § 11.14).
const BADGE: Record<string, BadgeVariant> = {
  DEAL: "success",
  NEGOSIASI: "jasmine",
  TIDAK_LANJUT: "neutral",
};

const query = (params: Record<string, string | null>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  const text = search.toString();
  return text ? `?${text}` : "";
};

function Info({ icon: Icon, label, children, wide = false }: {
  icon: typeof CalendarIcon;
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={`flex min-w-0 items-start gap-2 ${wide ? "col-span-2" : ""}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" aria-hidden />
      <div className="min-w-0">
        <dt className="text-xs text-gray-600">{label}</dt>
        <dd className="wrap-break-word text-gray-900">{children}</dd>
      </div>
    </div>
  );
}

export default async function FactoryVisitsPage({ searchParams }: PageProps<"/factory-visits">) {
  const user = await requireUser();
  const params = await searchParams;
  const filters = parseVisitFilters(params);
  if (!filters) redirect("/factory-visits");
  const page = pageNumber(params);

  const [{ rows, total }, counts] = await Promise.all([listVisits(filters, page), statusCounts(filters.q)]);
  const filtered = Boolean(filters.q || filters.status_negosiasi);

  const pills = [
    {
      label: "Semua",
      count: counts.total,
      href: `/factory-visits${query({ q: filters.q })}`,
      active: !filters.status_negosiasi,
    },
    ...counts.perStatus.map(({ status, count }) => ({
      label: STATUS_NEGOSIASI[status],
      count,
      href: `/factory-visits${query({ q: filters.q, status_negosiasi: status })}`,
      active: filters.status_negosiasi === status,
    })),
  ];

  return (
    <AppShell
      user={user}
      title="Direktori Kunjungan Pabrik"
      actions={
        <>
          <DownloadButton href={`/export/kunjungan-pabrik${query(filters)}`}>Ekspor Excel</DownloadButton>
          <Link href="/factory-visits/create" className="btn-primary">
            <PlusIcon className="h-4 w-4" aria-hidden /> Catat Kunjungan Baru
          </Link>
        </>
      }
    >
      <PageBody>
          <section className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="card-title">Pabrik & Supplier Rekanan</h2>
                <p className="card-subtitle">Hasil survei, kontak WeChat, dan batas minimum pemesanan (MOQ).</p>
              </div>
              <Form
                key={`${filters.q ?? ""}|${filters.status_negosiasi ?? ""}`}
                action="/factory-visits"
                className="flex w-full gap-2 md:w-auto"
              >
                {filters.status_negosiasi && (
                  <input type="hidden" name="status_negosiasi" value={filters.status_negosiasi} />
                )}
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
                    placeholder="Cari pabrik, WeChat, catatan…"
                    className="field ps-9"
                  />
                </div>
                <button type="submit" className="btn-primary">
                  Cari
                </button>
                {filtered && (
                  <Link href="/factory-visits" className="btn-ghost">
                    Reset
                  </Link>
                )}
              </Form>
            </div>

            <FilterPills items={pills} label="Filter status negosiasi" />

            {rows.length === 0 ? (
              filtered ? (
                <EmptyState icon={MagnifyingGlassIcon} title="Tidak ada kunjungan yang cocok">
                  Coba kata kunci lain atau{" "}
                  <Link href="/factory-visits" className="font-semibold text-berry-700 hover:underline">
                    reset filter
                  </Link>
                  .
                </EmptyState>
              ) : (
                <EmptyState icon={BuildingOffice2Icon} title="Belum ada catatan kunjungan">
                  <Link href="/factory-visits/create" className="btn-primary mt-2">
                    <PlusIcon className="h-4 w-4" aria-hidden /> Catat Kunjungan Baru
                  </Link>
                </EmptyState>
              )
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {rows.map((visit) => {
                  const id = String(visit.id);
                  const foto = photoUrl(visit.foto);
                  return (
                    <article
                      key={id}
                      className="card-inner card-lift flex flex-col overflow-hidden p-0 sm:flex-row"
                    >
                      <div className="aspect-4/3 bg-blush sm:aspect-auto sm:w-40 sm:shrink-0">
                        {foto ? (
                          // eslint-disable-next-line @next/next/no-img-element -- foto lokal di balik login, bukan untuk next/image
                          <img
                            src={foto}
                            alt={`Dokumentasi ${visit.namaPabrik}`}
                            width={400}
                            height={300}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full min-h-24 items-center justify-center text-berry/50">
                            <BuildingOffice2Icon className="h-10 w-10" aria-hidden />
                          </div>
                        )}
                      </div>

                      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="font-semibold wrap-break-word text-gray-900">{visit.namaPabrik}</h3>
                            <p className="text-sm wrap-break-word text-gray-600">{visit.kategoriIndustri}</p>
                          </div>
                          <Badge variant={BADGE[visit.statusNegosiasi] ?? "berry"}>
                            {statusNegosiasiLabel(visit.statusNegosiasi)}
                          </Badge>
                        </div>

                        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                          <Info icon={CalendarIcon} label="Tanggal visit">
                            {formatTanggal(visit.tanggalVisit)}
                          </Info>
                          <Info icon={UserCircleIcon} label="PIC">
                            {visit.pic?.name ?? "Belum diisi"}
                          </Info>
                          <Info icon={UsersIcon} label="WeChat">
                            <span className="break-all">{visit.wechat || "Belum diisi"}</span>
                          </Info>
                          <Info icon={CubeIcon} label="MOQ">
                            {visit.moq || "Belum diisi"}
                          </Info>
                          {visit.alamat && (
                            <Info icon={BuildingOffice2Icon} label="Alamat" wide>
                              {visit.alamat}
                            </Info>
                          )}
                        </dl>

                        {visit.catatan && (
                          <div className="border-t border-ink/10 pt-3 text-sm text-gray-700">
                            <p className="text-xs text-gray-600">Catatan survei</p>
                            <ClampText text={visit.catatan} />
                          </div>
                        )}

                        <div className="mt-auto flex justify-end gap-1 pt-1">
                          <Link
                            href={`/factory-visits/${id}/edit`}
                            aria-label={`Ubah kunjungan ${visit.namaPabrik}`}
                            title={`Ubah kunjungan ${visit.namaPabrik}`}
                            className={ICON_BUTTON.ghost}
                          >
                            <PencilIcon className="h-4 w-4" aria-hidden />
                          </Link>
                          <DeleteButton
                            action={deleteFactoryVisit.bind(null, id)}
                            label={`Hapus kunjungan ${visit.namaPabrik}`}
                            confirmText={`Hapus catatan kunjungan ${visit.namaPabrik}?`}
                          />
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <Pagination
              path="/factory-visits"
              params={filters}
              page={page}
              perPage={VISIT_PER_PAGE}
              total={total}
              count={rows.length}
            />
          </section>
      </PageBody>
    </AppShell>
  );
}
