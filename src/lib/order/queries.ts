import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { customerMatchSql } from "@/lib/customers";
import { prisma } from "@/lib/db";
import { escapeLike } from "@/lib/search";
import { STATUS_BAYAR_KODE, type StatusBayar, type StatusKirim, isStatusBayar, isStatusKirim } from "./status";

/**
 * Tampilan Tabel Pesanan (fitur baru setelah port, SPEC § 11.4): bawaan pesanan yang masih berjalan.
 * Pesanan selesai = LUNAS dan status kirim SELESAI.
 */
export const TAMPILAN = ["berjalan", "selesai", "semua"] as const;
export type Tampilan = (typeof TAMPILAN)[number];

export type OrderFilters = {
  q: string | null;
  status_bayar: StatusBayar | null;
  status_kirim: StatusKirim | null;
  /** null = berjalan (bawaan, tidak ditulis di URL). */
  tampil: Exclude<Tampilan, "berjalan"> | null;
};

/** Pesanan yang tidak dihapus. Dipakai SEMUA query pesanan selain halaman Terhapus (SPEC § 11.3). */
export const NOT_DELETED = { deletedAt: null } satisfies Prisma.OrderWhereInput;

/** Pesanan selesai (Prisma): LUNAS + SELESAI. */
export const SELESAI_WHERE = { statusBayar: "LUNAS", statusKirim: "SELESAI" } satisfies Prisma.OrderWhereInput;

type Params = Record<string, string | string[] | undefined>;

/** Teks query seperti Laravel: di-trim, kosong menjadi null, array ditolak. */
function text(value: string | string[] | undefined): string | null | undefined {
  if (Array.isArray(value)) return undefined;
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

/**
 * Filter Tabel Pesanan dan ekspor pesanan (SPEC § 3.6): `q` maks. 100 karakter, status harus salah satu kode.
 * Nilai yang tidak sah membuat seluruh filter ditolak (null).
 *
 * Dropdown status kirim (SPEC § 11.4) mengisi `status_kirim` dengan salah satu dari:
 * kosong = Belum selesai (bawaan), `semua`, `selesai`, atau satu kode status kirim (= Semua + status itu).
 * Parameter lama `tampil` (tab Berjalan/Selesai/Semua) masih diterima; halaman mengalihkannya ke URL baru.
 */
export function parseOrderFilters(params: Params): OrderFilters | null {
  const q = text(params.q);
  const bayar = text(params.status_bayar);
  const kirim = text(params.status_kirim);
  const tampil = text(params.tampil);
  if (q === undefined || bayar === undefined || kirim === undefined || tampil === undefined) return null;
  if (q !== null && [...q].length > 100) return null;
  if (bayar !== null && !isStatusBayar(bayar)) return null;
  if (kirim !== null && kirim !== "semua" && kirim !== "selesai" && !isStatusKirim(kirim)) return null;
  if (tampil !== null && !(TAMPILAN as readonly string[]).includes(tampil)) return null;

  const legacy = tampil === null || tampil === "berjalan" ? null : (tampil as "selesai" | "semua");
  if (kirim === "semua" || kirim === "selesai") return { q, status_bayar: bayar, status_kirim: null, tampil: kirim };
  // Satu status kirim dipilih: semua pesanan dengan status itu, termasuk yang sudah selesai.
  if (kirim !== null) return { q, status_bayar: bayar, status_kirim: kirim, tampil: "semua" };
  return { q, status_bayar: bayar, status_kirim: null, tampil: legacy };
}

/** Nilai dropdown status kirim: "" (Belum selesai), "semua", "selesai", atau kode status kirim. */
export const kirimValue = (filters: OrderFilters) => filters.status_kirim ?? filters.tampil ?? "";

/** Parameter URL kanonik Tabel Pesanan, ekspor, dan pagination (tanpa parameter lama `tampil`). */
export const orderParams = (filters: OrderFilters) => ({
  q: filters.q,
  status_bayar: filters.status_bayar,
  status_kirim: kirimValue(filters) || null,
});

/** Kata kunci saja (Daftar Pelanggan dan ekspornya). */
export function parseQuery(params: Params): { q: string | null; status: "arsip" | null } | null {
  const q = text(params.q);
  const status = text(params.status);
  if (q === undefined || (q !== null && [...q].length > 100)) return null;
  // Pelanggan diarsipkan (SPEC § 11.5): ?status=arsip. Bawaan (null) = pelanggan aktif.
  if (status === undefined || (status !== null && status !== "arsip")) return null;
  return { q, status };
}

/** Nomor halaman seperti paginator Laravel: bukan angka atau < 1 dianggap halaman 1. */
export function pageNumber(params: Params) {
  const raw = Array.isArray(params.page) ? undefined : params.page;
  const page = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(page) && page >= 1 && String(page) === raw?.trim() ? page : 1;
}

/** Filter pesanan (alias tabel `o`): kode, data pelanggan, nama barang (SPEC § 2.8, § 9.7). */
export function orderWhereSql(filters: OrderFilters) {
  const parts: Prisma.Sql[] = [Prisma.sql`o.deleted_at IS NULL`];
  if (filters.tampil === null) {
    parts.push(Prisma.sql`NOT (o.status_bayar = 'LUNAS' AND o.status_kirim = 'SELESAI')`);
  } else if (filters.tampil === "selesai") {
    parts.push(Prisma.sql`o.status_bayar = 'LUNAS' AND o.status_kirim = 'SELESAI'`);
  }
  if (filters.q) {
    const q = filters.q;
    // IN (subquery) dan bukan EXISTS per baris: MySQL mencari pelanggan dan barang yang cocok sekali saja,
    // ±4× lebih cepat dengan 50.000 pesanan (SPEC § 11.6). Hasilnya sama.
    parts.push(Prisma.sql`(
      o.kode LIKE ${`%${escapeLike(q)}%`} ESCAPE '\\\\'
      OR o.customer_id IN (SELECT c.id FROM customers c WHERE ${customerMatchSql(q, "c")})
      OR o.id IN (SELECT i.order_id FROM order_items i WHERE i.nama_barang LIKE ${`%${escapeLike(q)}%`} ESCAPE '\\\\')
    )`);
  }
  if (filters.status_bayar) parts.push(Prisma.sql`o.status_bayar = ${filters.status_bayar}`);
  if (filters.status_kirim) parts.push(Prisma.sql`o.status_kirim = ${filters.status_kirim}`);
  return Prisma.sql`WHERE ${Prisma.join(parts, " AND ")}`;
}

const MAX_ID = BigInt("18446744073709551615");

/** Id pesanan dari URL. Bukan angka bulat positif → null (404). */
export function orderIdFrom(raw: string) {
  if (!/^\d{1,20}$/.test(raw)) return null;
  const id = BigInt(raw);
  return id > BigInt(0) && id <= MAX_ID ? id : null;
}

export const PER_PAGE = 15;

/**
 * Kolom pesanan yang boleh dipakai Tabel Pesanan, Detail, dan ekspor, untuk admin maupun tim.
 * Profit tidak pernah ada di sini; rinciannya dihitung terpisah khusus admin (lib/order/detail.ts).
 */
export const ORDER_ROW_SELECT = {
  id: true,
  kode: true,
  invoiceToken: true,
  tanggal: true,
  tipePesanan: true,
  kursSnapshot: true,
  jastipQty: true,
  jastipBeratKg: true,
  hcRateSnapshot: true,
  biayaHcIdr: true,
  totalModalYuan: true,
  totalTagihan: true,
  statusBayar: true,
  nominalDp: true,
  statusKirim: true,
  resiLokal: true,
  catatan: true,
  customer: { select: { id: true, nama: true, whatsapp: true, alamat: true, catatan: true } },
  items: {
    select: {
      namaBarang: true,
      hargaYuan: true,
      qty: true,
      feePersen: true,
      ongkirIdr: true,
      hargaSatuanIdr: true,
      subtotalIdr: true,
    },
    orderBy: { id: "asc" },
  },
} satisfies Prisma.OrderSelect;

export type OrderRow = Prisma.OrderGetPayload<{ select: typeof ORDER_ROW_SELECT }>;

async function rowsByIds(ids: bigint[]) {
  if (!ids.length) return [];
  const rows = await prisma.order.findMany({ where: { id: { in: ids } }, select: ORDER_ROW_SELECT });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.map((id) => byId.get(id)!).filter(Boolean);
}

/** Tabel Pesanan: 15 baris per halaman, urut tanggal lalu id terbaru. */
export async function listOrders(filters: OrderFilters, page: number, total?: number) {
  const where = orderWhereSql(filters);
  const [ids, counted] = await Promise.all([
    prisma.$queryRaw<{ id: bigint }[]>`
      SELECT o.id FROM orders o ${where} ORDER BY o.tanggal DESC, o.id DESC LIMIT ${PER_PAGE} OFFSET ${(page - 1) * PER_PAGE}`,
    total ?? orderCounts(filters).then((counts) => counts.total),
  ]);
  return { rows: await rowsByIds(ids.map((row) => row.id)), total: counted };
}

/**
 * Semua angka Tabel Pesanan dari SATU query (SPEC § 11.6): jumlah per status bayar × selesai, untuk kata kunci
 * dan status kirim yang aktif. Dari sini diturunkan total baris, jumlah di pil status bayar (mengikuti tab),
 * dan jumlah di tab Berjalan/Selesai/Semua (mengikuti status bayar yang dipilih).
 */
export async function orderCounts(filters: OrderFilters) {
  const where = orderWhereSql({ ...filters, status_bayar: null, tampil: "semua" });
  const rows = await prisma.$queryRaw<{ status_bayar: StatusBayar; selesai: bigint | number; n: bigint }[]>`
    SELECT o.status_bayar, (o.status_bayar = 'LUNAS' AND o.status_kirim = 'SELESAI') AS selesai, COUNT(*) AS n
    FROM orders o ${where} GROUP BY o.status_bayar, selesai`;
  const inView = (selesai: boolean) =>
    filters.tampil === "semua" || (filters.tampil === "selesai" ? selesai : !selesai);

  const bayar = Object.fromEntries(STATUS_BAYAR_KODE.map((kode) => [kode, 0])) as Record<StatusBayar, number>;
  const views = { berjalan: 0, selesai: 0, semua: 0 };
  let total = 0;
  for (const row of rows) {
    const selesai = Number(row.selesai) === 1;
    const n = Number(row.n);
    if (inView(selesai)) bayar[row.status_bayar] += n;
    if (!filters.status_bayar || filters.status_bayar === row.status_bayar) {
      views.semua += n;
      views[selesai ? "selesai" : "berjalan"] += n;
      if (inView(selesai)) total += n;
    }
  }
  return { total, bayar, views };
}

/** Jumlah per status bayar untuk pil filter, mengikuti pencarian, status kirim, dan tab yang aktif. */
export async function bayarCounts(filters: OrderFilters) {
  return (await orderCounts(filters)).bayar;
}

/** Jumlah pesanan per tampilan (Berjalan, Selesai, Semua) untuk kata kunci dan status yang sama. */
export async function tampilanCounts(filters: OrderFilters) {
  return (await orderCounts(filters)).views;
}

type RawExportOrder = {
  id: bigint;
  kode: string;
  invoice_token: string | null;
  tanggal: Date;
  tipe_pesanan: "BARANG" | "JASTIP";
  kurs_snapshot: Prisma.Decimal;
  jastip_qty: number | null;
  jastip_berat_kg: Prisma.Decimal | null;
  hc_rate_snapshot: Prisma.Decimal | null;
  biaya_hc_idr: Prisma.Decimal | null;
  total_modal_yuan: Prisma.Decimal;
  total_tagihan: Prisma.Decimal;
  status_bayar: StatusBayar;
  nominal_dp: Prisma.Decimal | null;
  status_kirim: StatusKirim;
  resi_lokal: string | null;
  catatan: string | null;
  c_id: bigint;
  c_nama: string;
  c_whatsapp: string;
  c_alamat: string | null;
  c_catatan: string | null;
};
type RawExportItem = {
  order_id: bigint;
  nama_barang: string;
  harga_yuan: Prisma.Decimal;
  qty: number;
  fee_persen: Prisma.Decimal;
  ongkir_idr: Prisma.Decimal;
  harga_satuan_idr: Prisma.Decimal;
  subtotal_idr: Prisma.Decimal;
};

/**
 * Ekspor pesanan: filter yang sama dengan tabel, urut tanggal lalu id naik. Bentuknya sama dengan OrderRow,
 * tetapi dibaca dengan dua query SQL (pesanan + pelanggan, lalu semua barangnya), bukan satu objek Prisma
 * per pesanan: 50.000 pesanan ±5× lebih cepat (SPEC § 11.6).
 */
export async function exportOrders(filters: OrderFilters): Promise<OrderRow[]> {
  const where = orderWhereSql(filters);
  const [orders, items] = await Promise.all([
    prisma.$queryRaw<RawExportOrder[]>`
      SELECT o.id, o.kode, o.invoice_token, o.tanggal, o.tipe_pesanan, o.kurs_snapshot,
        o.jastip_qty, o.jastip_berat_kg, o.hc_rate_snapshot, o.biaya_hc_idr,
        o.total_modal_yuan, o.total_tagihan,
        o.status_bayar, o.nominal_dp, o.status_kirim, o.resi_lokal, o.catatan,
        cu.id AS c_id, cu.nama AS c_nama, cu.whatsapp AS c_whatsapp, cu.alamat AS c_alamat, cu.catatan AS c_catatan
      FROM orders o JOIN customers cu ON cu.id = o.customer_id
      ${where} ORDER BY o.tanggal ASC, o.id ASC`,
    prisma.$queryRaw<RawExportItem[]>`
      SELECT i.order_id, i.nama_barang, i.harga_yuan, i.qty, i.fee_persen, i.ongkir_idr, i.harga_satuan_idr, i.subtotal_idr
      FROM order_items i WHERE i.order_id IN (SELECT o.id FROM orders o ${where}) ORDER BY i.order_id, i.id`,
  ]);
  const itemsByOrder = new Map<bigint, OrderRow["items"]>();
  for (const item of items) {
    const list = itemsByOrder.get(item.order_id) ?? [];
    list.push({
      namaBarang: item.nama_barang,
      hargaYuan: item.harga_yuan,
      qty: Number(item.qty),
      feePersen: item.fee_persen,
      ongkirIdr: item.ongkir_idr,
      hargaSatuanIdr: item.harga_satuan_idr,
      subtotalIdr: item.subtotal_idr,
    });
    itemsByOrder.set(item.order_id, list);
  }
  return orders.map((o) => ({
    id: o.id,
    kode: o.kode,
    invoiceToken: o.invoice_token,
    tanggal: o.tanggal,
    tipePesanan: o.tipe_pesanan ?? "BARANG",
    kursSnapshot: o.kurs_snapshot,
    jastipQty: o.jastip_qty === null ? null : Number(o.jastip_qty),
    jastipBeratKg: o.jastip_berat_kg,
    hcRateSnapshot: o.hc_rate_snapshot,
    biayaHcIdr: o.biaya_hc_idr,
    totalModalYuan: o.total_modal_yuan,
    totalTagihan: o.total_tagihan,
    statusBayar: o.status_bayar,
    nominalDp: o.nominal_dp,
    statusKirim: o.status_kirim,
    resiLokal: o.resi_lokal,
    catatan: o.catatan,
    customer: { id: o.c_id, nama: o.c_nama, whatsapp: o.c_whatsapp, alamat: o.c_alamat, catatan: o.c_catatan },
    items: itemsByOrder.get(o.id) ?? [],
  }));
}

/** Halaman Terhapus (KHUSUS ADMIN, SPEC § 11.3): pesanan yang dihapus, terbaru dihapus di atas. */
export async function listDeletedOrders(page: number) {
  const where = { deletedAt: { not: null } } satisfies Prisma.OrderWhereInput;
  const [total, rows] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: [{ deletedAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      select: {
        id: true,
        kode: true,
        tanggal: true,
        totalTagihan: true,
        statusBayar: true,
        nominalDp: true,
        statusKirim: true,
        deletedAt: true,
        customer: { select: { nama: true, whatsapp: true } },
        deleter: { select: { name: true } },
      },
    }),
  ]);
  return { rows, total };
}
