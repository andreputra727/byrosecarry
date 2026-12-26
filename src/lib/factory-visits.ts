import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { escapeLike } from "@/lib/search";
import { STATUS_NEGOSIASI_KODE, type StatusNegosiasi } from "@/lib/validation/catalog";

// Direktori Kunjungan Pabrik (SPEC § 1.2): q (nama, WeChat, kategori, alamat, catatan) dan status negosiasi,
// 12 kartu per halaman, tanggal visit lalu id terbaru. Filter yang sama dipakai ekspor.

export const VISIT_PER_PAGE = 12;

export type VisitFilters = { q: string | null; status_negosiasi: StatusNegosiasi | null };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const cleanParam = (value: string | string[] | undefined) => {
  const text = one(value)?.trim();
  return text ? text : null;
};

/** `q` maks. 100, status harus salah satu kode (SPEC § 3.6). Null bila tidak sah. */
export function parseVisitFilters(params: Record<string, string | string[] | undefined>): VisitFilters | null {
  const q = cleanParam(params.q);
  const status = cleanParam(params.status_negosiasi);
  if (q && [...q].length > 100) return null;
  if (status && !STATUS_NEGOSIASI_KODE.includes(status as StatusNegosiasi)) return null;
  return { q, status_negosiasi: status as StatusNegosiasi | null };
}

const like = (text: string) => `%${escapeLike(text)}%`;

function whereSql({ q, status_negosiasi }: Partial<VisitFilters>) {
  const parts: Prisma.Sql[] = [];
  if (q) {
    const pattern = like(q);
    parts.push(Prisma.sql`(nama_pabrik LIKE ${pattern} ESCAPE '\\\\' OR wechat LIKE ${pattern} ESCAPE '\\\\'
      OR kategori_industri LIKE ${pattern} ESCAPE '\\\\' OR alamat LIKE ${pattern} ESCAPE '\\\\'
      OR catatan LIKE ${pattern} ESCAPE '\\\\')`);
  }
  if (status_negosiasi) parts.push(Prisma.sql`status_negosiasi = ${status_negosiasi}`);
  return parts.length ? Prisma.sql`WHERE ${Prisma.join(parts, " AND ")}` : Prisma.empty;
}

const VISIT_SELECT = {
  id: true,
  foto: true,
  kategoriIndustri: true,
  statusNegosiasi: true,
  namaPabrik: true,
  wechat: true,
  tanggalVisit: true,
  alamat: true,
  moq: true,
  catatan: true,
  pic: { select: { name: true } },
} as const;

async function visitsByIds(ids: bigint[]) {
  const visits = await prisma.factoryVisit.findMany({ where: { id: { in: ids } }, select: VISIT_SELECT });
  const byId = new Map(visits.map((visit) => [visit.id, visit]));
  return ids.map((id) => byId.get(id)!).filter(Boolean);
}

export async function listVisits(filters: VisitFilters, page: number) {
  const where = whereSql(filters);
  const offset = (page - 1) * VISIT_PER_PAGE;
  const [ids, count] = await Promise.all([
    prisma.$queryRaw<{ id: bigint }[]>`
      SELECT id FROM factory_visits ${where} ORDER BY tanggal_visit DESC, id DESC LIMIT ${VISIT_PER_PAGE} OFFSET ${offset}`,
    prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM factory_visits ${where}`,
  ]);
  return { rows: await visitsByIds(ids.map((row) => row.id)), total: Number(count[0].n) };
}

export type VisitRow = Awaited<ReturnType<typeof listVisits>>["rows"][number];

/** Semua baris untuk ekspor, urutan sama dengan halaman. */
export async function exportVisits(filters: VisitFilters) {
  const ids = await prisma.$queryRaw<{ id: bigint }[]>`
    SELECT id FROM factory_visits ${whereSql(filters)} ORDER BY tanggal_visit DESC, id DESC`;
  return visitsByIds(ids.map((row) => row.id));
}

/** Pil status: jumlah per status mengikuti pencarian, status tanpa data tetap tampil 0. */
export async function statusCounts(q: string | null) {
  const rows = await prisma.$queryRaw<{ status: string; n: bigint }[]>`
    SELECT status_negosiasi AS status, COUNT(*) AS n FROM factory_visits ${whereSql({ q })} GROUP BY status_negosiasi`;
  const counts = new Map(rows.map((row) => [row.status, Number(row.n)]));
  return {
    total: rows.reduce((sum, row) => sum + Number(row.n), 0),
    perStatus: STATUS_NEGOSIASI_KODE.map((status) => ({ status, count: counts.get(status) ?? 0 })),
  };
}

export async function kategoriIndustriList() {
  const rows = await prisma.factoryVisit.findMany({
    distinct: ["kategoriIndustri"],
    select: { kategoriIndustri: true },
    orderBy: { kategoriIndustri: "asc" },
  });
  return rows.map((row) => row.kategoriIndustri);
}

/** Pilihan PIC: semua pengguna urut nama, hanya id dan nama. */
export function picOptions() {
  return prisma.user.findMany({ select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }] });
}
