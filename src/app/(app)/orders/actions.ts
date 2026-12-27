"use server";

import Decimal from "decimal.js";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { hcRateForDate } from "@/lib/hc/engine";
import { currentKurs } from "@/lib/kurs/engine";
import { calcJastipOrder, calcOrder } from "@/lib/order/calc";
import { orderIdFrom } from "@/lib/order/queries";
import { BATAS } from "@/lib/order/parse";
import { STATUS_BAYAR_BARANG_BISA_DIUBAH, alasanBarangTerkunci, type StatusBayar } from "@/lib/order/status";
import { formatIdr } from "@/lib/format";
import { randomString } from "@/lib/random";
import { authStatus } from "@/lib/session";
import { type OrderErrors, type OrderInput, validateOrderPayload } from "@/lib/validation/order";
import { type FieldErrors, errorsOf, paymentSchema, shippingSchema } from "@/lib/validation/order-status";

export type CreatedOrder = {
  message: string;
  kode: string;
  pelanggan: string;
  pelanggan_baru: boolean;
  total_tagihan: number;
  total_modal_yuan: number;
  // Profit sengaja tidak dikirim, untuk admin juga (SPEC § 4.1).
};

/** Jawaban sama dengan POST /orders Laravel (SPEC § 3.1), termasuk kode statusnya. */
export type CreateOrderResult =
  | { status: 201; data: CreatedOrder }
  | { status: 409; message: string; kurs_terbaru?: number }
  | { status: 422; message: string; errors: OrderErrors }
  | { status: 401 | 403 | 500; message: string };

const LIMIT = new Decimal(BATAS.rupiah);

const invalid = (errors: OrderErrors): CreateOrderResult & { status: 422 } => ({
  status: 422,
  message: Object.values(errors)[0][0],
  errors,
});

const DENIED = {
  401: "Unauthenticated.",
  403: "Akun Anda dinonaktifkan. Hubungi admin.",
} as const;

/** Batas Rupiah decimal(15,2): di atas ini INSERT gagal. Mengembalikan error 422, atau null bila aman. */
function overLimit(hitung: ReturnType<typeof calcOrder>) {
  for (const [i, row] of hitung.rows.entries()) {
    if (row.hargaSatuanIdr.gt(LIMIT) || row.subtotalIdr.gt(LIMIT)) {
      return invalid({
        [`items.${i}.harga_yuan`]: ["Subtotal barang ini terlalu besar."],
        items: [`Subtotal barang ke-${i + 1} melebihi batas Rp 9.999.999.999.999.`],
      });
    }
  }
  if (hitung.totalTagihan.gt(LIMIT)) {
    return invalid({ items: ["Total melebihi batas Rp 9.999.999.999.999. Pecah menjadi beberapa pesanan."] });
  }
  return null;
}

/** customer_id dari CRM harus ada. Mengembalikan error kolom, atau null. */
async function unknownCustomer(payload: unknown) {
  const customerId = (payload as { customer_id?: unknown } | null)?.customer_id;
  if (customerId === null || customerId === undefined || customerId === "") return null;
  const exists = await prisma.customer.count({ where: { id: BigInt(String(customerId).trim()) } });
  return exists ? null : ["Customer id yang dipilih tidak valid."];
}

/**
 * Buat Pesanan dari modal (admin dan tim). Urutan pemeriksaan sama dengan Laravel:
 * validasi kolom (422), kurs belum ada (409), kurs berubah (409), hitung, batas Rupiah (422), simpan dalam transaksi.
 * Angka dari browser selain isian barang diabaikan; server selalu menghitung ulang.
 */
export async function createOrder(payload: unknown): Promise<CreateOrderResult> {
  const auth = await authStatus();
  if (!auth.user) return { status: auth.status, message: DENIED[auth.status] };

  try {
    const validated = validateOrderPayload(payload);
    const errors = validated.ok ? {} : { ...validated.errors };
    if (!errors.customer_id) {
      const customerError = await unknownCustomer(payload);
      if (customerError) errors.customer_id = customerError;
    }
    if (!validated.ok || Object.keys(errors).length) return invalid(errors);
    const input = validated.data;

    const kurs = (await currentKurs()).rate;
    if (kurs === null)
      return {
        status: 409,
        message: "Kurs belum tersedia. Minta admin mengisi kurs manual.",
      };

    // Angka di layar harus sama dengan yang disimpan: tolak bila kurs berubah sejak modal dibuka.
    if (input.kurs.minus(kurs).abs().gt("0.00005")) {
      return {
        status: 409,
        message: "Kurs baru saja diperbarui. Periksa ulang total, lalu simpan lagi.",
        kurs_terbaru: new Decimal(kurs).toNumber(),
      };
    }

    const isJastip = input.tipePesanan === "JASTIP" && input.jastip !== null;
    let totalModalYuan: Decimal;
    let totalTagihan: Decimal;
    let hitungBarang: ReturnType<typeof calcOrder> | null = null;
    let hcRateSnapshot: Decimal | null = null;
    let biayaHcIdr: Decimal | null = null;

    if (isJastip) {
      hcRateSnapshot = input.jastip!.hc_rate_per_kg ?? (await hcRateForDate(input.tanggal));
      const hitungJastip = calcJastipOrder(
        {
          total_harga_yuan: input.jastip!.total_harga_yuan,
          berat_kg: input.jastip!.berat_kg,
          hc_rate_per_kg: hcRateSnapshot,
        },
        kurs,
      );
      if (hitungJastip.totalTagihan.gt(LIMIT) || hitungJastip.biayaHcIdr.gt(LIMIT)) {
        return invalid({ items: ["Total melebihi batas Rp 9.999.999.999.999. Pecah menjadi beberapa pesanan."] });
      }
      totalModalYuan = hitungJastip.totalModalYuan;
      totalTagihan = hitungJastip.totalTagihan;
      biayaHcIdr = hitungJastip.biayaHcIdr;
    } else {
      hitungBarang = calcOrder(input.items, kurs);
      const limit = overLimit(hitungBarang);
      if (limit) return limit;
      totalModalYuan = hitungBarang.totalModalYuan;
      totalTagihan = hitungBarang.totalTagihan;
    }

    const { order, customer, isNew } = await prisma.$transaction(async (tx) => {
      const { customer, isNew } = await resolveCustomer(tx, input);

      const created = await tx.order.create({
        data: {
          kode: `TMP-${randomString(16)}`,
          invoiceToken: randomString(40),
          customerId: customer.id,
          tanggal: new Date(`${input.tanggal}T00:00:00Z`),
          tipePesanan: input.tipePesanan,
          kursSnapshot: kurs,
          jastipQty: isJastip ? input.jastip!.qty : null,
          jastipBeratKg: isJastip ? input.jastip!.berat_kg : null,
          hcRateSnapshot,
          biayaHcIdr,
          totalModalYuan,
          totalTagihan,
          statusBayar: "BELUM_LUNAS",
          statusKirim: "PENDING_SOURCING",
          catatan: input.catatan,
          createdBy: auth.user.id,
        },
        select: { id: true },
      });

      // Kode dari id auto increment, jadi unik walau dua orang menyimpan bersamaan (SPEC § 2.6).
      // Pesanan yang dihapus tetap ada barisnya (soft delete), jadi kodenya tidak pernah dipakai ulang.
      const order = await tx.order.update({
        where: { id: created.id },
        data: { kode: `JST-CN-${String(created.id).padStart(4, "0")}` },
        select: { kode: true, totalTagihan: true, totalModalYuan: true },
      });

      if (hitungBarang) {
        await tx.orderItem.createMany({ data: itemRows(created.id, input, hitungBarang) });
      }

      return { order, customer, isNew };
    });

    return {
      status: 201,
      data: {
        message: `Pesanan ${order.kode} tersimpan.`,
        kode: order.kode,
        pelanggan: customer.nama,
        pelanggan_baru: isNew,
        total_tagihan: order.totalTagihan.toNumber(),
        total_modal_yuan: order.totalModalYuan.toNumber(),
      },
    };
  } catch (error) {
    console.error("Gagal menyimpan pesanan", error);
    return { status: 500, message: "Server Error" };
  }
}

function itemRows(orderId: bigint, input: OrderInput, hitung: ReturnType<typeof calcOrder>) {
  return input.items.map((item, i) => ({
    orderId,
    namaBarang: item.nama_barang,
    hargaYuan: item.harga_yuan,
    qty: item.qty,
    feePersen: item.fee_persen,
    ongkirIdr: item.ongkir_idr,
    hargaSatuanIdr: hitung.rows[i].hargaSatuanIdr,
    subtotalIdr: hitung.rows[i].subtotalIdr,
  }));
}

/** Jawaban popup Bayar dan Status Kirim. Tidak pernah memuat angka modal atau profit. */
export type OrderStatusResult =
  | { status: 200; message: string; id: string }
  | { status: 422; message: string; errors: FieldErrors }
  | { status: 401 | 403 | 404 | 409 | 500; message: string };

type Guarded = { user: { id: number; role: "admin" | "tim" }; denied: null } | { user: null; denied: OrderStatusResult };

/** Login wajib (admin dan tim). Akun nonaktif 403. */
async function guard(): Promise<Guarded> {
  const auth = await authStatus();
  if (auth.user) return { user: auth.user, denied: null };
  return { user: null, denied: { status: auth.status, message: DENIED[auth.status] } };
}

/** KHUSUS ADMIN (hapus dan pulihkan pesanan): tim 403, diperiksa di server. */
async function adminGuard(): Promise<Guarded> {
  const auth = await authStatus();
  if (!auth.user) return { user: null, denied: { status: auth.status, message: DENIED[auth.status] } };
  if (auth.user.role !== "admin") {
    return { user: null, denied: { status: 403, message: "Hanya admin yang boleh menghapus atau memulihkan pesanan." } };
  }
  return { user: auth.user, denied: null };
}

const NOT_FOUND = { status: 404, message: "Not Found" } as const;

/** Pesanan baru saja diubah orang lain sejak modal dibuka (SPEC § 11.2). */
const CONFLICT = { status: 409, message: "Pesanan ini baru saja diubah, muat ulang dulu." } as const;

/** Id pesanan dari argumen action: hanya teks atau angka (Zod); objek dan lainnya dianggap tidak ada (404). */
const orderIdArg = z.union([z.string(), z.number()]).transform(String);
const orderIdOf = (value: unknown) => {
  const parsed = orderIdArg.safeParse(value);
  return parsed.success ? orderIdFrom(parsed.data) : null;
};

const rejectedWith = (errors: FieldErrors): OrderStatusResult => ({
  status: 422,
  message: Object.values(errors)[0][0],
  errors,
});

/** Popup Bayar (PATCH /orders/{id}/payment di Laravel): ubah status bayar dan nominal DP. Admin dan tim. */
export async function updatePayment(
  orderId: string,
  input: { status_bayar?: unknown; nominal_dp?: unknown },
): Promise<OrderStatusResult> {
  const auth = await guard();
  if (auth.denied) return auth.denied;

  try {
    const id = orderIdOf(orderId);
    const order =
      id &&
      (await prisma.order.findFirst({
        where: { id, deletedAt: null },
        select: { kode: true, totalTagihan: true, statusKirim: true },
      }));
    if (!id || !order) return NOT_FOUND;

    const result = paymentSchema({ totalTagihan: String(order.totalTagihan), statusKirim: order.statusKirim }).safeParse(
      input,
    );
    if (!result.success) return rejectedWith(errorsOf(result.error));

    const saved = await prisma.order.updateMany({
      where: { id, deletedAt: null },
      data: {
        statusBayar: result.data.status_bayar,
        nominalDp: result.data.nominal_dp?.toFixed(2) ?? null,
        updatedBy: auth.user.id,
        version: { increment: 1 },
      },
    });
    if (!saved.count) return NOT_FOUND;
    return { status: 200, message: `Status bayar ${order.kode} diperbarui.`, id: String(id) };
  } catch (error) {
    console.error("Gagal mengubah status bayar", error);
    return { status: 500, message: "Server Error" };
  }
}

/** Popup Status Kirim (PATCH /orders/{id}/shipping di Laravel): status kirim, resi lokal, catatan. Admin dan tim. */
export async function updateShipping(
  orderId: string,
  input: { status_kirim?: unknown; resi_lokal?: unknown; catatan?: unknown },
): Promise<OrderStatusResult> {
  const auth = await guard();
  if (auth.denied) return auth.denied;

  try {
    const id = orderIdOf(orderId);
    const order =
      id &&
      (await prisma.order.findFirst({ where: { id, deletedAt: null }, select: { kode: true, statusBayar: true } }));
    if (!id || !order) return NOT_FOUND;

    const result = shippingSchema({ statusBayar: order.statusBayar }).safeParse(input);
    if (!result.success) return rejectedWith(errorsOf(result.error));

    const { status_kirim, resi_lokal, catatan } = result.data;
    const saved = await prisma.order.updateMany({
      where: { id, deletedAt: null },
      data: {
        statusKirim: status_kirim,
        ...(resi_lokal !== undefined && { resiLokal: resi_lokal }),
        ...(catatan !== undefined && { catatan }),
        updatedBy: auth.user.id,
        version: { increment: 1 },
      },
    });
    if (!saved.count) return NOT_FOUND;
    return { status: 200, message: `Status kirim ${order.kode} diperbarui.`, id: String(id) };
  } catch (error) {
    console.error("Gagal mengubah status kirim", error);
    return { status: 500, message: "Server Error" };
  }
}

// ---------- Edit pesanan (fitur baru setelah port, SPEC § 11.2) ----------

/**
 * Isian modal edit. Sama dengan isian Buat Pesanan (harga Yuan, fee, ongkir yang memang diketik pengguna),
 * ditambah kurs pesanan dan nomor versi. Tidak ada modal Rupiah atau profit, untuk admin juga.
 */
export type EditOrderData = {
  id: string;
  kode: string;
  version: number;
  tipe_pesanan: "BARANG" | "JASTIP";
  status_bayar: StatusBayar;
  nominal_dp: string | null;
  kurs: string;
  barang_terkunci: string | null;
  tanggal: string;
  catatan: string;
  customer: { id: number; nama: string; whatsapp: string; alamat: string };
  items: { nama_barang: string; harga_yuan: string; qty: string; fee_persen: string; ongkir_idr: string }[];
  jastip: { qty: string; total_harga_yuan: string; berat_kg: string; hc_rate_per_kg: string } | null;
};

export type EditOrderLoad = { status: 200; data: EditOrderData } | { status: 401 | 403 | 404 | 500; message: string };

/** Angka tersimpan sebagai isian modal: "12.50" → "12.5", "25000.00" → "25000" (dibaca ulang dengan aturan § 9.3). */
const asInput = (value: Prisma.Decimal | Decimal.Value) => new Decimal(String(value)).toFixed();

export async function getOrderForEdit(orderId: unknown): Promise<EditOrderLoad> {
  const auth = await guard();
  if (auth.denied) return auth.denied as EditOrderLoad;

  try {
    const id = orderIdOf(orderId);
    const order =
      id &&
      (await prisma.order.findFirst({
        where: { id, deletedAt: null },
        select: {
          id: true,
          kode: true,
          version: true,
          tipePesanan: true,
          statusBayar: true,
          nominalDp: true,
          kursSnapshot: true,
          totalModalYuan: true,
          jastipQty: true,
          jastipBeratKg: true,
          hcRateSnapshot: true,
          tanggal: true,
          catatan: true,
          customer: { select: { id: true, nama: true, whatsapp: true, alamat: true } },
          items: {
            select: { namaBarang: true, hargaYuan: true, qty: true, feePersen: true, ongkirIdr: true },
            orderBy: { id: "asc" },
          },
        },
      }));
    if (!order) return NOT_FOUND;

    return {
      status: 200,
      data: {
        id: String(order.id),
        kode: order.kode,
        version: order.version,
        tipe_pesanan: order.tipePesanan,
        status_bayar: order.statusBayar,
        nominal_dp: order.nominalDp === null ? null : order.nominalDp.toFixed(2),
        kurs: order.kursSnapshot.toString(),
        barang_terkunci: alasanBarangTerkunci(order.statusBayar),
        tanggal: order.tanggal.toISOString().slice(0, 10),
        catatan: order.catatan ?? "",
        customer: {
          id: Number(order.customer.id),
          nama: order.customer.nama,
          whatsapp: order.customer.whatsapp,
          alamat: order.customer.alamat ?? "",
        },
        items: order.items.map((item) => ({
          nama_barang: item.namaBarang,
          harga_yuan: asInput(item.hargaYuan),
          qty: String(item.qty),
          fee_persen: asInput(item.feePersen),
          ongkir_idr: asInput(item.ongkirIdr),
        })),
        jastip:
          order.tipePesanan === "JASTIP"
            ? {
                qty: String(order.jastipQty ?? ""),
                total_harga_yuan: asInput(order.totalModalYuan),
                berat_kg: order.jastipBeratKg === null ? "" : asInput(order.jastipBeratKg),
                hc_rate_per_kg: order.hcRateSnapshot === null ? "" : asInput(order.hcRateSnapshot),
              }
            : null,
      },
    };
  } catch (error) {
    console.error("Gagal memuat pesanan untuk diedit", error);
    return { status: 500, message: "Server Error" };
  }
}

export type UpdateOrderResult =
  | { status: 200; message: string; id: string; kode: string; total_tagihan: number }
  | { status: 422; message: string; errors: OrderErrors }
  | { status: 401 | 403 | 404 | 409 | 500; message: string };

const versionArg = z.number().int().nonnegative();

/** Barang yang dikirim sama persis dengan yang tersimpan (dibandingkan sebagai angka desimal). */
function sameItems(
  stored: { namaBarang: string; hargaYuan: Prisma.Decimal; qty: number; feePersen: Prisma.Decimal; ongkirIdr: Prisma.Decimal }[],
  sent: OrderInput["items"],
) {
  return (
    stored.length === sent.length &&
    stored.every(
      (item, i) =>
        item.namaBarang === sent[i].nama_barang &&
        new Decimal(String(item.hargaYuan)).eq(sent[i].harga_yuan) &&
        item.qty === sent[i].qty &&
        new Decimal(String(item.feePersen)).eq(sent[i].fee_persen) &&
        new Decimal(String(item.ongkirIdr)).eq(sent[i].ongkir_idr),
    )
  );
}

class Conflict extends Error {}

/**
 * Edit pesanan (admin dan tim). Pelanggan, tanggal, catatan, dan barang (hanya Belum Lunas atau DP).
 * Kurs pesanan tidak berubah: total dihitung ulang dengan kurs_snapshot. Kode dan invoice_token tetap.
 * Ditolak 409 bila pesanan sudah diubah sejak modal dibuka (nomor versi berbeda).
 */
export async function updateOrder(orderId: unknown, payload: unknown, version: unknown): Promise<UpdateOrderResult> {
  const auth = await guard();
  if (auth.denied) return auth.denied as UpdateOrderResult;

  try {
    const id = orderIdOf(orderId);
    const expectedVersion = versionArg.safeParse(version);
    if (!id) return NOT_FOUND;
    if (!expectedVersion.success) return CONFLICT;

    const order = await prisma.order.findFirst({
      where: { id, deletedAt: null },
      select: {
        kode: true,
        version: true,
        tipePesanan: true,
        statusBayar: true,
        nominalDp: true,
        kursSnapshot: true,
        totalModalYuan: true,
        jastipQty: true,
        jastipBeratKg: true,
        hcRateSnapshot: true,
        items: {
          select: { namaBarang: true, hargaYuan: true, qty: true, feePersen: true, ongkirIdr: true },
          orderBy: { id: "asc" },
        },
      },
    });
    if (!order) return NOT_FOUND;
    if (order.version !== expectedVersion.data) return CONFLICT;

    // Kurs dari browser tidak dipakai: edit selalu memakai kurs saat pesanan dibuat.
    const kurs = order.kursSnapshot.toString();
    const body = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
    const validated = validateOrderPayload({ ...body, kurs });
    const errors = validated.ok ? {} : { ...validated.errors };
    if (!errors.customer_id) {
      const customerError = await unknownCustomer(body);
      if (customerError) errors.customer_id = customerError;
    }
    if (!validated.ok || Object.keys(errors).length) return invalid(errors);
    const input = validated.data;

    const itemsEditable = STATUS_BAYAR_BARANG_BISA_DIUBAH.includes(order.statusBayar);
    const isJastip = input.tipePesanan === "JASTIP" && input.jastip !== null;
    let hitungBarang: ReturnType<typeof calcOrder> | null = null;
    let jastipUpdate: {
      totalTagihan: Decimal;
      totalModalYuan: Decimal;
      jastipQty: number;
      jastipBeratKg: Decimal;
      hcRateSnapshot: Decimal;
      biayaHcIdr: Decimal;
    } | null = null;

    if (!itemsEditable) {
      const sameType = order.tipePesanan === input.tipePesanan;
      const sameContent =
        sameType &&
        (order.tipePesanan === "BARANG"
          ? sameItems(order.items, input.items)
          : Boolean(
              input.jastip &&
                order.jastipQty === input.jastip.qty &&
                new Decimal(String(order.totalModalYuan)).eq(input.jastip.total_harga_yuan) &&
                order.jastipBeratKg !== null &&
                new Decimal(String(order.jastipBeratKg)).eq(input.jastip.berat_kg) &&
                (input.jastip.hc_rate_per_kg === null ||
                  (order.hcRateSnapshot !== null &&
                    new Decimal(String(order.hcRateSnapshot)).eq(input.jastip.hc_rate_per_kg))),
            ));
      if (!sameContent) return invalid({ items: [alasanBarangTerkunci(order.statusBayar)!] });
    } else if (isJastip) {
      // Edit mempertahankan snapshot tarif HC pesanan lama bila tidak diubah; jika sebelumnya BARANG, ambil tarif tanggal pesanan.
      const rate =
        input.jastip!.hc_rate_per_kg ??
        (order.hcRateSnapshot !== null ? new Decimal(String(order.hcRateSnapshot)) : await hcRateForDate(input.tanggal));
      const calc = calcJastipOrder(
        {
          total_harga_yuan: input.jastip!.total_harga_yuan,
          berat_kg: input.jastip!.berat_kg,
          hc_rate_per_kg: rate,
        },
        kurs,
      );
      if (calc.totalTagihan.gt(LIMIT) || calc.biayaHcIdr.gt(LIMIT)) {
        return invalid({ items: ["Total melebihi batas Rp 9.999.999.999.999. Pecah menjadi beberapa pesanan."] });
      }
      if (order.statusBayar === "DP" && order.nominalDp && !calc.totalTagihan.gt(String(order.nominalDp))) {
        return invalid({
          items: [
            `Total baru ${formatIdr(calc.totalTagihan)} harus lebih besar dari DP yang sudah dibayar ` +
              `${formatIdr(String(order.nominalDp))}. Ubah status bayar dulu bila perlu.`,
          ],
        });
      }
      jastipUpdate = {
        totalTagihan: calc.totalTagihan,
        totalModalYuan: calc.totalModalYuan,
        jastipQty: input.jastip!.qty,
        jastipBeratKg: input.jastip!.berat_kg,
        hcRateSnapshot: rate,
        biayaHcIdr: calc.biayaHcIdr,
      };
    } else {
      hitungBarang = calcOrder(input.items, kurs);
      const limit = overLimit(hitungBarang);
      if (limit) return limit;
      // DP: tagihan baru harus tetap lebih besar dari uang yang sudah dibayar.
      if (order.statusBayar === "DP" && order.nominalDp && !hitungBarang.totalTagihan.gt(String(order.nominalDp))) {
        return invalid({
          items: [
            `Total baru ${formatIdr(hitungBarang.totalTagihan)} harus lebih besar dari DP yang sudah dibayar ` +
              `${formatIdr(String(order.nominalDp))}. Ubah status bayar dulu bila perlu.`,
          ],
        });
      }
    }

    const saved = await prisma.$transaction(async (tx) => {
      const { customer } = await resolveCustomer(tx, input);
      const updated = await tx.order.updateMany({
        where: { id, version: expectedVersion.data, deletedAt: null },
        data: {
          customerId: customer.id,
          tanggal: new Date(`${input.tanggal}T00:00:00Z`),
          catatan: input.catatan,
          ...(hitungBarang && {
            tipePesanan: "BARANG",
            jastipQty: null,
            jastipBeratKg: null,
            hcRateSnapshot: null,
            biayaHcIdr: null,
            totalTagihan: hitungBarang.totalTagihan,
            totalModalYuan: hitungBarang.totalModalYuan,
          }),
          ...(jastipUpdate && {
            tipePesanan: "JASTIP",
            jastipQty: jastipUpdate.jastipQty,
            jastipBeratKg: jastipUpdate.jastipBeratKg,
            hcRateSnapshot: jastipUpdate.hcRateSnapshot,
            biayaHcIdr: jastipUpdate.biayaHcIdr,
            totalTagihan: jastipUpdate.totalTagihan,
            totalModalYuan: jastipUpdate.totalModalYuan,
          }),
          updatedBy: auth.user.id,
          version: { increment: 1 },
        },
      });
      // Orang lain menyimpan di antara pemeriksaan versi dan simpan ini.
      if (!updated.count) throw new Conflict();
      if (hitungBarang) {
        await tx.orderItem.deleteMany({ where: { orderId: id } });
        await tx.orderItem.createMany({ data: itemRows(id, input, hitungBarang) });
      } else if (jastipUpdate) {
        await tx.orderItem.deleteMany({ where: { orderId: id } });
      }
      return tx.order.findUniqueOrThrow({ where: { id }, select: { kode: true, totalTagihan: true } });
    });

    return {
      status: 200,
      message: `Pesanan ${saved.kode} diperbarui.`,
      id: String(id),
      kode: saved.kode,
      total_tagihan: saved.totalTagihan.toNumber(),
    };
  } catch (error) {
    if (error instanceof Conflict) return CONFLICT;
    console.error("Gagal mengubah pesanan", error);
    return { status: 500, message: "Server Error" };
  }
}

// ---------- Hapus dan pulihkan (KHUSUS ADMIN, SPEC § 11.3) ----------

const konfirmasiArg = z.object({ konfirmasi: z.string().max(40) });

/**
 * Hapus pesanan (soft delete). Admin mengetik kode pesanan sebagai konfirmasi. Pesanan hilang dari tabel,
 * dashboard, grafik, ekspor, pencarian, dan lonceng; link invoice menjadi 404. Bisa dipulihkan.
 */
export async function deleteOrder(orderId: unknown, input: unknown): Promise<OrderStatusResult> {
  const auth = await adminGuard();
  if (auth.denied) return auth.denied;

  try {
    const id = orderIdOf(orderId);
    const order = id && (await prisma.order.findFirst({ where: { id, deletedAt: null }, select: { kode: true } }));
    if (!id || !order) return NOT_FOUND;

    const parsed = konfirmasiArg.safeParse(input);
    if (!parsed.success || parsed.data.konfirmasi.trim().toUpperCase() !== order.kode) {
      return rejectedWith({ konfirmasi: [`Ketik kode pesanan persis: ${order.kode}`] });
    }

    const saved = await prisma.order.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), deletedBy: auth.user.id, version: { increment: 1 } },
    });
    if (!saved.count) return NOT_FOUND;
    return { status: 200, message: `Pesanan ${order.kode} dihapus. Bisa dipulihkan dari halaman Terhapus.`, id: String(id) };
  } catch (error) {
    console.error("Gagal menghapus pesanan", error);
    return { status: 500, message: "Server Error" };
  }
}

export async function restoreOrder(orderId: unknown): Promise<OrderStatusResult> {
  const auth = await adminGuard();
  if (auth.denied) return auth.denied;

  try {
    const id = orderIdOf(orderId);
    const order = id && (await prisma.order.findFirst({ where: { id, deletedAt: { not: null } }, select: { kode: true } }));
    if (!id || !order) return NOT_FOUND;

    const saved = await prisma.order.updateMany({
      where: { id, deletedAt: { not: null } },
      data: { deletedAt: null, deletedBy: null, updatedBy: auth.user.id, version: { increment: 1 } },
    });
    if (!saved.count) return NOT_FOUND;
    return { status: 200, message: `Pesanan ${order.kode} dipulihkan.`, id: String(id) };
  } catch (error) {
    console.error("Gagal memulihkan pesanan", error);
    return { status: 500, message: "Server Error" };
  }
}

/**
 * Pelanggan dari CRM (customer_id), atau pelanggan dengan nomor WA yang sama, atau pelanggan baru
 * (otomatis masuk CRM). Pelanggan lama tidak diperbarui nama atau alamatnya (SPEC § 0.2 no. 8).
 * Pelanggan yang diarsipkan otomatis aktif lagi saat dipakai untuk pesanan (SPEC § 11.5), bukan dibuat dobel.
 */
async function resolveCustomer(tx: Prisma.TransactionClient, input: OrderInput) {
  const reactivate = async <T extends { id: bigint; archivedAt?: Date | null }>(customer: T) => {
    if (customer.archivedAt) await tx.customer.update({ where: { id: customer.id }, data: { archivedAt: null } });
    return customer;
  };

  if (input.customerId !== null) {
    return {
      customer: await reactivate(await tx.customer.findUniqueOrThrow({ where: { id: input.customerId } })),
      isNew: false,
    };
  }

  const whatsapp = input.whatsapp!;
  const existing = await tx.customer.findUnique({ where: { whatsapp } });
  if (existing) return { customer: await reactivate(existing), isNew: false };

  try {
    const customer = await tx.customer.create({
      data: { nama: input.nama!, whatsapp, alamat: input.alamat },
    });
    return { customer, isNew: true };
  } catch (error) {
    // Dua orang menyimpan nomor baru yang sama bersamaan: yang kalah memakai pelanggan yang baru dibuat.
    // Dibaca dengan LOCK IN SHARE MODE: baca biasa di transaksi ini masih memakai potret lama dan tidak melihatnya.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const [customer] = await tx.$queryRaw<{ id: bigint; nama: string }[]>`
        SELECT id, nama FROM customers WHERE whatsapp = ${whatsapp} LOCK IN SHARE MODE`;
      if (customer) return { customer, isNew: false };
    }
    throw error;
  }
}
