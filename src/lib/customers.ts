import "server-only";
import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { STATUS_BAYAR_AKTIF } from "@/lib/order/status";
import { escapeLike, phoneDigits } from "@/lib/search";

/** Bentuk yang boleh dikirim ke browser dari pencarian CRM (SPEC § 4.1): hanya empat kolom ini. */
export type CustomerOption = {
  id: number;
  nama: string;
  whatsapp: string;
  alamat: string | null;
};

const like = (text: string) => `%${escapeLike(text)}%`;

/**
 * Syarat pencarian pelanggan (SPEC § 2.8): nama selalu dicari; nomor WA ikut dicari bila yang diketik
 * berupa nomor telepon (0812 cocok dengan 62812…). `table` adalah alias tabel customers di query.
 */
export function customerMatchSql(q: string, table = "customers") {
  const t = Prisma.raw(table);
  const digits = phoneDigits(q);
  const byName = Prisma.sql`${t}.nama LIKE ${like(q)} ESCAPE '\\\\'`;
  return digits ? Prisma.sql`(${byName} OR ${t}.whatsapp LIKE ${like(digits)} ESCAPE '\\\\')` : Prisma.sql`(${byName})`;
}

/**
 * Pencarian "Pilih dari CRM" (GET /customers/search): maksimal 10 pelanggan urut nama.
 * Pelanggan yang diarsipkan tidak muncul (SPEC § 11.5).
 */
export async function searchCustomers(rawQuery: string): Promise<CustomerOption[]> {
  const q = rawQuery.trim();
  const where =
    q === ""
      ? Prisma.sql`WHERE archived_at IS NULL`
      : Prisma.sql`WHERE archived_at IS NULL AND ${customerMatchSql(q)}`;

  const rows = await prisma.$queryRaw<{ id: bigint; nama: string; whatsapp: string; alamat: string | null }[]>`
    SELECT id, nama, whatsapp, alamat FROM customers ${where} ORDER BY nama, id LIMIT 10`;

  return rows.map((row) => ({
    id: Number(row.id),
    nama: row.nama,
    whatsapp: row.whatsapp,
    alamat: row.alamat,
  }));
}

export type CustomerRow = {
  id: number;
  nama: string;
  whatsapp: string;
  alamat: string | null;
  catatan: string | null;
  archived: boolean;
  jumlahPesanan: number;
  /** Termasuk pesanan terhapus: pelanggan hanya boleh dihapus permanen bila 0. */
  semuaPesanan: number;
  totalBelanja: Decimal;
  /** YYYY-MM-DD, atau null bila belum ada pesanan. */
  pesananTerakhir: string | null;
};

type RawCustomer = {
  id: bigint;
  nama: string;
  whatsapp: string;
  alamat: string | null;
  catatan: string | null;
  archived_at: Date | string | null;
  jumlah_pesanan: bigint;
  semua_pesanan: bigint;
  total_belanja: Prisma.Decimal | string | null;
  pesanan_terakhir: Date | string | null;
};

const aktif = Prisma.join(STATUS_BAYAR_AKTIF);

/**
 * Daftar Pelanggan dan ekspornya. Jumlah dan pesanan terakhir menghitung semua pesanan,
 * total belanja hanya pesanan Belum Lunas, DP, dan Lunas (SPEC § 0.2 no. 12).
 */
async function customerRows(
  q: string | null,
  status: CustomerStatus,
  page?: { limit: number; offset: number },
) {
  const where = customerWhere(q, status);
  const limit = page ? Prisma.sql`LIMIT ${page.limit} OFFSET ${page.offset}` : Prisma.empty;
  const rows = await prisma.$queryRaw<RawCustomer[]>`
    SELECT c.id, c.nama, c.whatsapp, c.alamat, c.catatan, c.archived_at,
      (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS semua_pesanan,
      (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id AND o.deleted_at IS NULL) AS jumlah_pesanan,
      (SELECT SUM(o.total_tagihan) FROM orders o WHERE o.customer_id = c.id AND o.deleted_at IS NULL AND o.status_bayar IN (${aktif})) AS total_belanja,
      (SELECT MAX(o.tanggal) FROM orders o WHERE o.customer_id = c.id AND o.deleted_at IS NULL) AS pesanan_terakhir
    FROM customers c ${where}
    ORDER BY c.nama, c.id ${limit}`;

  return rows.map((row): CustomerRow => ({
    id: Number(row.id),
    nama: row.nama,
    whatsapp: row.whatsapp,
    alamat: row.alamat,
    catatan: row.catatan,
    archived: row.archived_at !== null,
    jumlahPesanan: Number(row.jumlah_pesanan),
    semuaPesanan: Number(row.semua_pesanan),
    totalBelanja: new Decimal(String(row.total_belanja ?? 0)),
    pesananTerakhir: dateText(row.pesanan_terakhir),
  }));
}

/** Kolom DATE sebagai teks YYYY-MM-DD (SPEC § 0.3), tanpa digeser zona waktu. */
export function dateText(value: Date | string | null) {
  if (value === null) return null;
  return typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);
}

export const PER_PAGE = 15;

/** Daftar Pelanggan: bawaan pelanggan aktif; "arsip" hanya yang diarsipkan (SPEC § 11.5). */
export type CustomerStatus = "aktif" | "arsip";

function customerWhere(q: string | null, status: CustomerStatus) {
  const archived = status === "arsip" ? Prisma.sql`c.archived_at IS NOT NULL` : Prisma.sql`c.archived_at IS NULL`;
  return q ? Prisma.sql`WHERE ${archived} AND ${customerMatchSql(q, "c")}` : Prisma.sql`WHERE ${archived}`;
}

export async function listCustomers(q: string | null, page: number, status: CustomerStatus = "aktif") {
  const [{ total }] = await prisma.$queryRaw<{ total: bigint }[]>`
    SELECT COUNT(*) AS total FROM customers c ${customerWhere(q, status)}`;
  const rows = await customerRows(q, status, { limit: PER_PAGE, offset: (page - 1) * PER_PAGE });
  return { rows, total: Number(total) };
}

/** Jumlah pelanggan aktif dan diarsipkan untuk kata kunci yang sama (pil filter). */
export async function customerStatusCounts(q: string | null) {
  const where = q ? Prisma.sql`WHERE ${customerMatchSql(q, "c")}` : Prisma.empty;
  const [row] = await prisma.$queryRaw<{ semua: bigint; arsip: bigint | null }[]>`
    SELECT COUNT(*) AS semua, SUM(c.archived_at IS NOT NULL) AS arsip FROM customers c ${where}`;
  const arsip = Number(row.arsip ?? 0);
  return { aktif: Number(row.semua) - arsip, arsip };
}

export const exportCustomers = (q: string | null, status: CustomerStatus = "aktif") => customerRows(q, status);
