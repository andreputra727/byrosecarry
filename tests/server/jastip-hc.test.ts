import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveHcRateAction } from "@/app/(app)/hc-rate/actions";
import { createOrder, getOrderForEdit, updateOrder, updatePayment } from "@/app/(app)/orders/actions";
import { dashboardSummary, monthlyRecap } from "@/lib/dashboard";
import { prisma } from "@/lib/db";
import { loadOrderDetail } from "@/lib/order/detail";
import { createUser } from "../helpers/factories";
import { actingAs } from "../helpers/session";

// Mode Rincian Jastip dan Tarif Fee HC lewat server action dan database.
// Contoh: ¥1.250 × 2.200 = Rp 2.750.000; 8,5 kg × Rp 35.000 = Rp 297.500; total Rp 3.047.500.

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const payload = (override: Record<string, unknown> = {}) => ({
  tipe_pesanan: "JASTIP",
  kurs: 2200,
  tanggal: "2026-12-15",
  nama: "Siti",
  whatsapp: "081234567890",
  jastip_qty: 25,
  jastip_harga_yuan: 1250,
  jastip_berat_kg: 8.5,
  ...override,
});

let admin: Awaited<ReturnType<typeof createUser>>;
let tim: Awaited<ReturnType<typeof createUser>>;

beforeEach(async () => {
  await prisma.hcRate.deleteMany();
  await prisma.cacheEntry.create({ data: { key: "kurs:attempt-lock", value: "1", expiration: 2_000_000_000 } });
  await prisma.exchangeRate.create({ data: { rate: 2200, source: "manual", fetchedAt: new Date() } });
  admin = await createUser({ role: "admin" });
  tim = await createUser({ role: "tim" });
  await actingAs(admin);
  await saveHcRateAction({ rate_per_kg: "35.000", effective_from: "2026-12-01" });
});

async function created(input = payload()) {
  const result = await createOrder(input);
  if (result.status !== 201) throw new Error(`Diharapkan 201, dapat ${JSON.stringify(result)}`);
  expect(JSON.stringify(result.data)).not.toMatch(/profit|laba/i);
  return prisma.order.findFirstOrThrow({ orderBy: { id: "desc" }, include: { items: true } });
}

describe("Rincian Jastip di server", () => {
  it("menyimpan total dan snapshot tarif sesuai tanggal pesanan, tanpa baris barang", async () => {
    await actingAs(tim);
    const order = await created();
    expect(order).toMatchObject({ tipePesanan: "JASTIP", jastipQty: 25, createdBy: tim.id });
    expect(order.items).toHaveLength(0);
    expect(order.totalModalYuan.toFixed(2)).toBe("1250.00");
    expect(order.biayaHcIdr?.toFixed(2)).toBe("297500.00");
    expect(order.totalTagihan.toFixed(2)).toBe("3047500.00");
  });

  it("profit dihitung untuk admin di detail, dashboard, dan rekap; datanya tidak ada untuk tim", async () => {
    const order = await created();
    const detail = await loadOrderDetail(order.id, "admin");
    expect(detail && "keuangan" in detail && detail.keuangan?.profit.toFixed(2)).toBe("297500.00");
    expect(await loadOrderDetail(order.id, "tim")).not.toHaveProperty("keuangan");

    expect((await dashboardSummary(true)).profit.toFixed(2)).toBe("297500.00");
    expect(await dashboardSummary(false)).not.toHaveProperty("profit");
    const recap = (await monthlyRecap(null)).find((row) => row.profit.gt(0));
    expect(recap?.profit.toFixed(2)).toBe("297500.00");
  });

  it("tarif baru tidak mengubah pesanan lama, dan berlaku mulai tanggalnya", async () => {
    const lama = await created();
    await saveHcRateAction({ rate_per_kg: "40.000", effective_from: "2027-01-01" });
    const baru = await created(payload({ tanggal: "2027-01-01" }));
    expect(baru.hcRateSnapshot?.toFixed(0)).toBe("40000");
    expect(baru.totalTagihan.toFixed(0)).toBe("3090000");
    const sesudah = await prisma.order.findUniqueOrThrow({ where: { id: lama.id } });
    expect(sesudah.hcRateSnapshot?.toFixed(0)).toBe("35000");
    expect(sesudah.totalTagihan.toFixed(0)).toBe("3047500");
  });

  it("edit menghitung ulang, bisa ganti jenis rincian bolak-balik, dan membersihkan data lamanya", async () => {
    const order = await created();
    const id = String(order.id);
    const items = [{ nama_barang: "Tas", harga_yuan: 100, qty: 2, fee_persen: 10, ongkir_idr: 15000 }];
    expect((await updateOrder(id, payload({ tipe_pesanan: "BARANG", items }), 0)).status).toBe(200);
    const barang = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true } });
    expect(barang).toMatchObject({ tipePesanan: "BARANG", jastipQty: null, biayaHcIdr: null, hcRateSnapshot: null });
    expect(barang.items).toHaveLength(1);
    expect(barang.totalTagihan.toFixed(0)).toBe("499000");

    expect((await updateOrder(id, payload({ jastip_berat_kg: 10 }), 1)).status).toBe(200);
    const jastip = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true } });
    expect(jastip.items).toHaveLength(0);
    expect(jastip.totalTagihan.toFixed(0)).toBe("3100000");
  });

  it("pesanan LUNAS: isi jastip terkunci, tetapi catatan tetap bisa diubah", async () => {
    const order = await created();
    const id = String(order.id);
    await updatePayment(id, { status_bayar: "LUNAS" });
    const load = await getOrderForEdit(id);
    if (load.status !== 200) throw new Error("gagal memuat");
    expect((await updateOrder(id, payload({ jastip_berat_kg: 1 }), load.data.version)).status).toBe(422);
    expect((await updateOrder(id, payload({ catatan: "Titip" }), load.data.version)).status).toBe(200);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after.catatan).toBe("Titip");
    expect(after.totalTagihan.toFixed(0)).toBe("3047500");
  });
});
