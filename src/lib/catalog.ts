import "server-only";
import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { photoUrl } from "@/lib/photo";
import { escapeLike } from "@/lib/search";
import { recordIdSchema } from "@/lib/validation/rules";

// Katalog Barang (SPEC § 1.2): q (judul, supplier, WeChat) dan kategori, 12 kartu per halaman, terbaru dulu.

export const CATALOG_PER_PAGE = 12;

export type CatalogFilters = { q: string | null; kategori: string | null };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const cleanParam = (value: string | string[] | undefined) => {
  const text = one(value)?.trim();
  return text ? text : null;
};

/** Filter halaman dan ekspor (SPEC § 3.6): `q` dan `kategori` maks. 100 karakter. Null bila tidak sah. */
export function parseCatalogFilters(params: Record<string, string | string[] | undefined>): CatalogFilters | null {
  const q = cleanParam(params.q);
  const kategori = cleanParam(params.kategori);
  if ((q && [...q].length > 100) || (kategori && [...kategori].length > 100)) return null;
  return { q, kategori };
}

const like = (text: string) => `%${escapeLike(text)}%`;

function whereSql({ q, kategori }: CatalogFilters) {
  const parts: Prisma.Sql[] = [];
  if (q) {
    parts.push(
      Prisma.sql`(judul LIKE ${like(q)} ESCAPE '\\\\' OR supplier LIKE ${like(q)} ESCAPE '\\\\' OR wechat LIKE ${like(q)} ESCAPE '\\\\')`,
    );
  }
  if (kategori) parts.push(Prisma.sql`kategori = ${kategori}`);
  return parts.length ? Prisma.sql`WHERE ${Prisma.join(parts, " AND ")}` : Prisma.empty;
}

/** Kolom yang dikirim ke halaman Katalog. */
export const CATALOG_SELECT = {
  id: true,
  foto: true,
  kategori: true,
  judul: true,
  supplier: true,
  wechat: true,
  hargaModalYuan: true,
  hargaJualIdr: true,
  linkChina: true,
} as const;

export async function listCatalog(filters: CatalogFilters, page: number) {
  const where = whereSql(filters);
  const offset = (page - 1) * CATALOG_PER_PAGE;
  const [ids, count] = await Promise.all([
    prisma.$queryRaw<{ id: bigint }[]>`
      SELECT id FROM catalog_items ${where} ORDER BY created_at DESC, id DESC LIMIT ${CATALOG_PER_PAGE} OFFSET ${offset}`,
    prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) AS n FROM catalog_items ${where}`,
  ]);
  const items = await prisma.catalogItem.findMany({
    where: { id: { in: ids.map((row) => row.id) } },
    select: CATALOG_SELECT,
  });
  const byId = new Map(items.map((item) => [item.id, item]));
  return { rows: ids.map((row) => byId.get(row.id)!).filter(Boolean), total: Number(count[0].n) };
}

/** Pil kategori: jumlah barang per kategori, urut nama, tidak ikut pencarian (sama dengan Laravel). */
export async function kategoriCounts() {
  const rows = await prisma.catalogItem.groupBy({
    by: ["kategori"],
    _count: { _all: true },
    orderBy: { kategori: "asc" },
  });
  return rows.map((row) => ({ kategori: row.kategori, count: row._count._all }));
}

/** Saran isian kategori di form (datalist). */
export async function kategoriList() {
  const rows = await prisma.catalogItem.findMany({
    distinct: ["kategori"],
    select: { kategori: true },
    orderBy: { kategori: "asc" },
  });
  return rows.map((row) => row.kategori);
}

/** Id dari URL atau argumen server action: angka positif saja (skema Zod), selain itu dianggap tidak ditemukan. */
export function recordId(value: unknown) {
  const parsed = recordIdSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Barang katalog untuk panel "Katalog" di modal Buat/Edit Pesanan (SPEC § 11.8). Hanya kolom ini yang dikirim:
 * tidak ada profit, WeChat, atau tautan supplier. Harga dikirim sebagai teks supaya tidak lewat float.
 */
export type CatalogOption = {
  id: string;
  judul: string;
  kategori: string;
  supplier: string | null;
  harga_modal_yuan: string;
  harga_jual_idr: string | null;
  foto_url: string | null;
};

export const CATALOG_SEARCH_LIMIT = 20;

/** Cari judul, kategori, atau supplier; maksimal 20 barang, terbaru dulu. Kata kunci maks. 100 karakter. */
export async function searchCatalog(rawQuery: string): Promise<CatalogOption[]> {
  const q = [...rawQuery.trim()].slice(0, 100).join("");
  const where = q
    ? Prisma.sql`WHERE (judul LIKE ${like(q)} ESCAPE '\\\\' OR kategori LIKE ${like(q)} ESCAPE '\\\\' OR supplier LIKE ${like(q)} ESCAPE '\\\\')`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<
    {
      id: bigint;
      judul: string;
      kategori: string;
      supplier: string | null;
      harga_modal_yuan: Prisma.Decimal;
      harga_jual_idr: Prisma.Decimal | null;
      foto: string | null;
    }[]
  >`SELECT id, judul, kategori, supplier, harga_modal_yuan, harga_jual_idr, foto FROM catalog_items ${where}
    ORDER BY created_at DESC, id DESC LIMIT ${CATALOG_SEARCH_LIMIT}`;
  return rows.map((row) => ({
    id: String(row.id),
    judul: row.judul,
    kategori: row.kategori,
    supplier: row.supplier,
    harga_modal_yuan: new Decimal(String(row.harga_modal_yuan)).toFixed(),
    harga_jual_idr: row.harga_jual_idr === null ? null : new Decimal(String(row.harga_jual_idr)).toFixed(),
    foto_url: photoUrl(row.foto),
  }));
}
