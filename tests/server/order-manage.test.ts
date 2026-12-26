import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import {
  archiveCustomer,
  deleteCustomer,
  unarchiveCustomer,
  updateCustomer,
} from "@/app/(app)/customers/actions";
import { GET as exportCustomersRoute } from "@/app/(app)/export/pelanggan/route";
import { GET as exportOrdersRoute } from "@/app/(app)/export/pesanan/route";
import { GET as exportRekapRoute } from "@/app/(app)/export/rekap-keuangan/route";
import OrderDetailPage from "@/app/(app)/orders/[id]/page";
import {
  createOrder,
  deleteOrder,
  getOrderForEdit,
  restoreOrder,
  updateOrder,
  updatePayment,
  updateShipping,
} from "@/app/(app)/orders/actions";
import DeletedOrdersPage from "@/app/(app)/orders/terhapus/page";
import InvoicePage from "@/app/invoice/[token]/page";
import { listCustomers, searchCustomers } from "@/lib/customers";
import { dashboardSummary, latestOrders, monthlyRecap, statusBayarCounts } from "@/lib/dashboard";
import { prisma } from "@/lib/db";
import { legacyInvoiceTarget } from "@/lib/invoice";
import {
  bayarCounts,
  exportOrders,
  listDeletedOrders,
  listOrders,
  parseOrderFilters,
  tampilanCounts,
} from "@/lib/order/queries";
import { customerStats, navCounts, orderPeriodStats } from "@/lib/order/stats";
import { CONTOH_ITEMS, createUser, makeOrder } from "../helpers/factories";
import { actingAs, navigationOf } from "../helpers/session";

// Fitur baru setelah port (SPEC § 11): edit & hapus pesanan, edit & arsip pelanggan, tampilan pesanan selesai.

const NOW = new Date("2026-11-12T03:00:00Z");
const filters = (params: Record<string, string> = {}) => parseOrderFilters(params)!;
const kodeList = async (params: Record<string, string> = {}) =>
  (await listOrders(filters(params), 1)).rows.map((row) => row.kode);

let admin: Awaited<ReturnType<typeof createUser>>;
let tim: Awaited<ReturnType<typeof createUser>>;

beforeEach(async () => {
  admin = await createUser({ role: "admin", name: "Bu Admin", email: "admin@jastip.test" });
  tim = await createUser({ role: "tim", name: "Mas Tim", email: "tim@jastip.test" });
  // Kurs header sekarang 3000, berbeda dengan kurs pesanan (2000): edit harus tetap memakai 2000.
  await prisma.exchangeRate.create({ data: { rate: 3000, source: "manual", fetchedAt: new Date() } });
});

/** Isian edit seperti yang dikirim modal (kurs dari browser diabaikan server). */
function payload(customerId: bigint | number, overrides: Record<string, unknown> = {}) {
  return {
    kurs: 9999,
    tanggal: "2026-11-10",
    customer_id: Number(customerId),
    catatan: "catatan baru",
    items: [{ nama_barang: "Tas Kulit", harga_yuan: 100, qty: 3, fee_persen: 10, ongkir_idr: 15000 }],
    ...overrides,
  };
}

/** Barang yang sama persis dengan CONTOH_ITEMS (untuk pesanan yang barangnya terkunci). */
const SAME_ITEMS = CONTOH_ITEMS.map((item) => ({
  nama_barang: item.namaBarang,
  harga_yuan: item.hargaYuan,
  qty: item.qty,
  fee_persen: item.feePersen,
  ongkir_idr: item.ongkirIdr,
}));

async function versionOf(id: bigint) {
  return (await prisma.order.findUniqueOrThrow({ where: { id }, select: { version: true } })).version;
}

async function sheets(response: Response) {
  expect(response.status).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await response.arrayBuffer()) as never);
  const out: Record<string, unknown[][]> = {};
  book.eachSheet((sheet) => {
    const rows: unknown[][] = [];
    sheet.eachRow((r) => rows.push((r.values as unknown[]).slice(1)));
    out[sheet.name] = rows;
  });
  return out;
}
const get = (route: (r: Request) => Promise<Response>, path: string) => route(new Request(`http://localhost:3000${path}`));
const bigints = (_key: string, value: unknown) => (typeof value === "bigint" ? value.toString() : value);

describe("Edit pesanan (SPEC § 11.2)", () => {
  it("tim bisa mengubah pelanggan, tanggal, catatan, dan barang; total dihitung ulang dengan kurs pesanan", async () => {
    const order = await makeOrder({ statusBayar: "BELUM_LUNAS", kode: "JST-CN-0001" });
    const other = await prisma.customer.create({ data: { nama: "Budi", whatsapp: "6281299990001" } });
    const before = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    await actingAs(tim);

    const result = await updateOrder(String(order.id), payload(other.id), before.version);

    expect(result).toEqual({
      status: 200,
      message: "Pesanan JST-CN-0001 diperbarui.",
      id: String(order.id),
      kode: "JST-CN-0001",
      total_tagihan: 675000,
    });
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true } });
    // 100 × 2000 × 1,1 = 220.000 per pcs × 3 + ongkir 15.000. Kurs header 3000 tidak dipakai.
    expect(after.totalTagihan.toString()).toBe("675000");
    expect(after.totalModalYuan.toString()).toBe("300");
    expect(after.kursSnapshot.toString()).toBe("2000");
    expect(after.items.map((i) => [i.namaBarang, i.hargaSatuanIdr.toString(), i.subtotalIdr.toString()])).toEqual([
      ["Tas Kulit", "220000", "675000"],
    ]);
    expect(after).toMatchObject({
      kode: before.kode,
      invoiceToken: before.invoiceToken,
      customerId: other.id,
      catatan: "catatan baru",
      updatedBy: tim.id,
      version: before.version + 1,
    });
    expect(after.tanggal.toISOString().slice(0, 10)).toBe("2026-11-10");
  });

  it("jawaban edit dan data modal edit tidak memuat profit atau modal Rupiah, untuk tim dan admin", async () => {
    const order = await makeOrder({ statusBayar: "BELUM_LUNAS" });
    for (const user of [tim, admin]) {
      await actingAs(user);
      const loaded = await getOrderForEdit(String(order.id));
      expect(loaded.status).toBe(200);
      const text = JSON.stringify(loaded).toLowerCase();
      expect(text).not.toMatch(/profit|laba|modal_idr|modalidr|total_modal|invoice_token|token/);
      const saved = await updateOrder(String(order.id), payload(order.customerId), await versionOf(order.id));
      expect(JSON.stringify(saved).toLowerCase()).not.toMatch(/profit|laba|modal/);
    }
  });

  it("data modal edit: kurs pesanan, barang apa adanya, versi, dan keterangan kunci", async () => {
    const order = await makeOrder({ statusBayar: "LUNAS", catatan: "awal" });
    await actingAs(tim);
    const loaded = await getOrderForEdit(String(order.id));
    expect(loaded).toMatchObject({
      status: 200,
      data: {
        kurs: "2000",
        version: 0,
        status_bayar: "LUNAS",
        catatan: "awal",
        tanggal: "2026-11-07",
        barang_terkunci: expect.stringMatching(/terkunci karena status bayar Lunas/),
        items: [
          { nama_barang: "Tas Kulit", harga_yuan: "100", qty: "2", fee_persen: "10", ongkir_idr: "15000" },
          { nama_barang: "Sepatu", harga_yuan: "50.5", qty: "1", fee_persen: "0", ongkir_idr: "0" },
        ],
      },
    });
  });

  it.each(["LUNAS", "DIBATALKAN", "REFUNDED"] as const)(
    "%s: barang dan harga terkunci; pelanggan, tanggal, dan catatan tetap bisa diubah",
    async (statusBayar) => {
      const order = await makeOrder({ statusBayar });
      await actingAs(tim);

      const changed = await updateOrder(String(order.id), payload(order.customerId), 0);
      expect(changed).toMatchObject({ status: 422, errors: { items: [expect.stringMatching(/terkunci/)] } });
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).totalTagihan.toString()).toBe("556000");

      const same = await updateOrder(String(order.id), payload(order.customerId, { items: SAME_ITEMS }), 0);
      expect(same).toMatchObject({ status: 200, total_tagihan: 556000 });
      const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true } });
      expect(after.catatan).toBe("catatan baru");
      expect(after.items).toHaveLength(2);
    },
  );

  it("DP: total baru harus lebih besar dari nominal DP", async () => {
    const order = await makeOrder({ statusBayar: "DP", nominalDp: 300000 });
    await actingAs(tim);
    // 10 × 2000 × 1 = 20.000: lebih kecil dari DP 300.000.
    const small = await updateOrder(
      String(order.id),
      payload(order.customerId, { items: [{ nama_barang: "Kecil", harga_yuan: 10, qty: 1, fee_persen: 0, ongkir_idr: 0 }] }),
      0,
    );
    expect(small).toMatchObject({
      status: 422,
      errors: { items: ["Total baru Rp 20.000 harus lebih besar dari DP yang sudah dibayar Rp 300.000. Ubah status bayar dulu bila perlu."] },
    });
    // Sama dengan DP juga ditolak (harus lebih besar).
    const equal = await updateOrder(
      String(order.id),
      payload(order.customerId, { items: [{ nama_barang: "Pas", harga_yuan: 150, qty: 1, fee_persen: 0, ongkir_idr: 0 }] }),
      0,
    );
    expect(equal.status).toBe(422);
    expect(await versionOf(order.id)).toBe(0);

    const bigger = await updateOrder(String(order.id), payload(order.customerId), 0);
    expect(bigger).toMatchObject({ status: 200, total_tagihan: 675000 });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).nominalDp?.toString()).toBe("300000");
  });

  it("tabrakan: pesanan yang sudah diubah orang lain sejak modal dibuka ditolak 409, data tidak berubah", async () => {
    const order = await makeOrder({ statusBayar: "BELUM_LUNAS" });
    await actingAs(tim);
    const opened = await getOrderForEdit(String(order.id));
    if (opened.status !== 200) throw new Error("gagal memuat");

    // Admin menyimpan Status Kirim lebih dulu: versinya naik.
    await actingAs(admin);
    expect((await updateShipping(String(order.id), { status_kirim: "MASUK_KOPER" })).status).toBe(200);

    await actingAs(tim);
    const stale = await updateOrder(String(order.id), payload(order.customerId), opened.data.version);
    expect(stale).toEqual({ status: 409, message: "Pesanan ini baru saja diubah, muat ulang dulu." });
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true } });
    expect(after.totalTagihan.toString()).toBe("556000");
    expect(after.items).toHaveLength(2);
    expect(after.updatedBy).toBe(admin.id);

    // Dua edit dari modal yang dibuka bersamaan: yang kedua ditolak.
    const v = await versionOf(order.id);
    expect((await updateOrder(String(order.id), payload(order.customerId), v)).status).toBe(200);
    expect((await updateOrder(String(order.id), payload(order.customerId, { catatan: "kedua" }), v)).status).toBe(409);
    // Versi bukan angka: dianggap tabrakan, bukan error server.
    expect((await updateOrder(String(order.id), payload(order.customerId), "x")).status).toBe(409);
  });

  it("Bayar dan Status Kirim mencatat siapa yang terakhir mengubah", async () => {
    const order = await makeOrder({ statusBayar: "BELUM_LUNAS" });
    await actingAs(tim);
    await updatePayment(String(order.id), { status_bayar: "DP", nominal_dp: "100000" });
    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ updatedBy: tim.id, version: 1 });
  });

  it("ganti ke pelanggan baru (isi manual) atau nomor WA yang sudah ada: tidak membuat pelanggan dobel", async () => {
    const order = await makeOrder({ statusBayar: "BELUM_LUNAS" });
    await actingAs(tim);
    const manual = { customer_id: undefined, nama: "Pelanggan Baru", whatsapp: "0812-5555-0001", alamat: "Bandung" };
    expect((await updateOrder(String(order.id), payload(0, manual), 0)).status).toBe(200);
    const baru = await prisma.customer.findUniqueOrThrow({ where: { whatsapp: "6281255550001" } });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).customerId).toBe(baru.id);

    // Nomor yang sudah terdaftar (format lain) memakai pelanggan itu.
    const count = await prisma.customer.count();
    expect((await updateOrder(String(order.id), payload(0, { ...manual, nama: "Nama Lain", whatsapp: "+62 812 5555 0001" }), 1)).status).toBe(200);
    expect(await prisma.customer.count()).toBe(count);
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: baru.id } })).nama).toBe("Pelanggan Baru");
  });

  it("validasi sama dengan Buat Pesanan; pesanan terhapus atau id aneh 404", async () => {
    const order = await makeOrder({ statusBayar: "BELUM_LUNAS" });
    await actingAs(tim);
    const bad = await updateOrder(
      String(order.id),
      payload(order.customerId, { tanggal: "2026-02-30", items: [{ nama_barang: "", harga_yuan: 0, qty: 0, fee_persen: 101 }] }),
      0,
    );
    expect(bad).toMatchObject({
      status: 422,
      errors: {
        tanggal: ["Tanggal bukan tanggal yang valid."],
        "items.0.nama_barang": ["Nama barang wajib diisi."],
        "items.0.harga_yuan": ["Harga Yuan harus lebih dari 0."],
        "items.0.qty": ["Qty minimal 1."],
        "items.0.fee_persen": ["Fee maksimal 100%."],
      },
    });
    expect((await updateOrder(String(order.id), payload(order.customerId, { customer_id: 999999 }), 0)).status).toBe(422);
    expect((await updateOrder({ toString: 1 }, payload(order.customerId), 0)).status).toBe(404);
    await prisma.order.update({ where: { id: order.id }, data: { deletedAt: new Date() } });
    expect((await updateOrder(String(order.id), payload(order.customerId), 0)).status).toBe(404);
    expect((await getOrderForEdit(String(order.id))).status).toBe(404);
  });

  it("detail pesanan menampilkan 'Terakhir diubah oleh'", async () => {
    const order = await makeOrder({ statusBayar: "BELUM_LUNAS" });
    await actingAs(tim);
    await updateOrder(String(order.id), payload(order.customerId), 0);
    const html = JSON.stringify(await OrderDetailPage({ params: Promise.resolve({ id: String(order.id) }) } as never), bigints);
    expect(html).toContain("Terakhir diubah");
    expect(html).toContain("oleh Mas Tim");
  });

  it("dashboard, grafik, dan ekspor ikut berubah setelah edit", async () => {
    const order = await makeOrder({ statusBayar: "LUNAS", kode: "JST-CN-0001" });
    await prisma.order.update({ where: { id: order.id }, data: { statusBayar: "BELUM_LUNAS" } });
    await actingAs(admin);
    const before = await dashboardSummary(true);
    expect((await monthlyRecap(1, NOW))[0].omset.toString()).toBe("556000");

    await updateOrder(String(order.id), payload(order.customerId), 0);

    const after = await dashboardSummary(true);
    expect(after.perputaranYuan.toString()).toBe("300");
    // 675.000 − 300 × 2000 − 15.000
    expect(after.profit.toString()).toBe("60000");
    expect(after.profit.toString()).not.toBe(before.profit.toString());
    expect((await monthlyRecap(1, NOW))[0].omset.toString()).toBe("675000");
    const rows = (await sheets(await get(exportOrdersRoute, "/export/pesanan"))).Pesanan;
    expect(JSON.stringify(rows)).toContain("675000");
  });
});

describe("Hapus dan pulihkan pesanan (SPEC § 11.3)", () => {
  async function seedTwo() {
    const keep = await makeOrder({ statusBayar: "LUNAS", kode: "JST-CN-0001", tanggal: "2026-11-02" });
    const gone = await makeOrder(
      { statusBayar: "DP", nominalDp: 100000, kode: "JST-CN-0002", tanggal: "2026-11-03" },
      { nama: "Pelanggan Terhapus", whatsapp: "6281277770000" },
    );
    return { keep, gone };
  }

  it("admin wajib mengetik kode pesanan; salah ketik ditolak dan pesanan tetap ada", async () => {
    const { gone } = await seedTwo();
    await actingAs(admin);
    expect(await deleteOrder(String(gone.id), { konfirmasi: "JST-CN-0001" })).toMatchObject({
      status: 422,
      errors: { konfirmasi: ["Ketik kode pesanan persis: JST-CN-0002"] },
    });
    expect(await deleteOrder(String(gone.id), {})).toMatchObject({ status: 422 });
    expect(await deleteOrder(String(gone.id), "JST-CN-0002")).toMatchObject({ status: 422 });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: gone.id } })).deletedAt).toBeNull();

    expect(await deleteOrder(String(gone.id), { konfirmasi: " jst-cn-0002 " })).toMatchObject({ status: 200 });
    expect(await prisma.order.findUniqueOrThrow({ where: { id: gone.id } })).toMatchObject({ deletedBy: admin.id });
  });

  it("tim tidak bisa menghapus atau memulihkan (403), data tidak berubah", async () => {
    const { gone, keep } = await seedTwo();
    await prisma.order.update({ where: { id: keep.id }, data: { deletedAt: new Date() } });
    await actingAs(tim);
    expect(await deleteOrder(String(gone.id), { konfirmasi: "JST-CN-0002" })).toMatchObject({ status: 403 });
    expect(await restoreOrder(String(keep.id))).toMatchObject({ status: 403 });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: gone.id } })).deletedAt).toBeNull();
    expect((await prisma.order.findUniqueOrThrow({ where: { id: keep.id } })).deletedAt).not.toBeNull();
    // Halaman Terhapus juga 403 untuk tim.
    expect(await navigationOf(() => DeletedOrdersPage({ searchParams: Promise.resolve({}) } as never))).toMatchObject({
      kind: "forbidden",
    });
  });

  it("pesanan terhapus hilang dari tabel, pencarian, dashboard, grafik, donut, lonceng, ekspor, dan Rekap Keuangan", async () => {
    const { gone } = await seedTwo();
    await actingAs(admin);
    expect(await kodeList({ tampil: "semua" })).toEqual(["JST-CN-0002", "JST-CN-0001"]);
    expect((await navCounts()).dp).toBe(1);

    await deleteOrder(String(gone.id), { konfirmasi: "JST-CN-0002" });

    expect(await kodeList({ tampil: "semua" })).toEqual(["JST-CN-0001"]);
    expect(await kodeList({ q: "JST-CN-0002", tampil: "semua" })).toEqual([]);
    expect(await kodeList({ q: "Terhapus", tampil: "semua" })).toEqual([]);
    expect((await bayarCounts(filters({ tampil: "semua" }))).DP).toBe(0);
    expect((await tampilanCounts(filters())).semua).toBe(1);
    expect(await navCounts()).toEqual({ berjalan: 1, dp: 0 });
    expect((await orderPeriodStats(NOW)).dpJumlah).toBe(0);
    expect((await statusBayarCounts()).DP).toBe(0);
    expect((await latestOrders()).map((o) => o.kode)).toEqual(["JST-CN-0001"]);
    const summary = await dashboardSummary(true);
    expect(summary.dp).toBe(0);
    expect(summary.pendapatan.toString()).toBe("556000");
    expect((await monthlyRecap(1, NOW))[0].jumlah).toBe(1);
    expect((await exportOrders(filters({ tampil: "semua" }))).map((o) => o.kode)).toEqual(["JST-CN-0001"]);
    const rekap = JSON.stringify(await sheets(await get(exportRekapRoute, "/export/rekap-keuangan")));
    expect(rekap).not.toContain("JST-CN-0002");
    // Pelanggan tetap ada, tetapi jumlah pesanannya tidak menghitung pesanan terhapus.
    const customer = (await listCustomers("Terhapus", 1)).rows[0];
    expect(customer).toMatchObject({ jumlahPesanan: 0, semuaPesanan: 1 });
    expect((await customerStats(NOW)).repeat).toBe(0);
  });

  it("link invoice, link lama, detail, Bayar, dan Status Kirim pesanan terhapus menjawab 404", async () => {
    const { gone } = await seedTwo();
    await actingAs(admin);
    await deleteOrder(String(gone.id), { konfirmasi: "JST-CN-0002" });

    expect(
      await navigationOf(() => InvoicePage({ params: Promise.resolve({ token: gone.invoiceToken! }) } as never)),
    ).toMatchObject({ kind: "notFound" });
    expect(await navigationOf(() => OrderDetailPage({ params: Promise.resolve({ id: String(gone.id) }) } as never))).toMatchObject({
      kind: "notFound",
    });
    expect(await updatePayment(String(gone.id), { status_bayar: "LUNAS" })).toMatchObject({ status: 404 });
    expect(await updateShipping(String(gone.id), { status_kirim: "MASUK_KOPER" })).toMatchObject({ status: 404 });
    expect(await legacyInvoiceTarget("http://localhost:3000", `/invoice/${gone.id}`, "", )).toBeNull();
  });

  it("halaman Terhapus menampilkan pesanan terhapus; Pulihkan mengembalikannya dengan kode dan link yang sama", async () => {
    const { gone } = await seedTwo();
    await actingAs(admin);
    await deleteOrder(String(gone.id), { konfirmasi: "JST-CN-0002" });
    expect((await listDeletedOrders(1)).rows.map((o) => [o.kode, o.deleter?.name])).toEqual([["JST-CN-0002", "Bu Admin"]]);
    expect(JSON.stringify(await DeletedOrdersPage({ searchParams: Promise.resolve({}) } as never), bigints)).toContain(
      "JST-CN-0002",
    );

    expect(await restoreOrder(String(gone.id))).toMatchObject({ status: 200, message: "Pesanan JST-CN-0002 dipulihkan." });
    expect(await restoreOrder(String(gone.id))).toMatchObject({ status: 404 });
    expect((await listDeletedOrders(1)).total).toBe(0);
    expect(await kodeList({ tampil: "semua" })).toEqual(["JST-CN-0002", "JST-CN-0001"]);
    const restored = await prisma.order.findUniqueOrThrow({ where: { id: gone.id } });
    expect(restored).toMatchObject({ kode: "JST-CN-0002", invoiceToken: gone.invoiceToken, deletedAt: null, deletedBy: null });
    expect(await navigationOf(() => InvoicePage({ params: Promise.resolve({ token: gone.invoiceToken! }) } as never))).toBeNull();
    expect((await dashboardSummary(true)).dp).toBe(1);
  });

  it("kode pesanan tidak dipakai ulang setelah pesanan dihapus", async () => {
    await actingAs(admin);
    const create = () =>
      createOrder({
        kurs: 3000,
        tanggal: "2026-11-10",
        nama: "Siti",
        whatsapp: "081234567890",
        items: [{ nama_barang: "Tas", harga_yuan: 10, qty: 1, fee_persen: 0, ongkir_idr: 0 }],
      });
    const first = await create();
    if (first.status !== 201) throw new Error(JSON.stringify(first));
    const id = (await prisma.order.findUniqueOrThrow({ where: { kode: first.data.kode } })).id;
    await deleteOrder(String(id), { konfirmasi: first.data.kode });
    const second = await create();
    expect(second.status === 201 && second.data.kode).not.toBe(first.data.kode);
    expect(second.status === 201 && second.data.kode).toBe(`JST-CN-${String(id + BigInt(1)).padStart(4, "0")}`);
  });
});

describe("Pesanan selesai (SPEC § 11.4)", () => {
  async function seedViews() {
    await makeOrder({ kode: "JST-CN-0001", statusBayar: "LUNAS", statusKirim: "SELESAI", tanggal: "2026-11-01" });
    await makeOrder(
      { kode: "JST-CN-0002", statusBayar: "LUNAS", statusKirim: "MASUK_KOPER", tanggal: "2026-11-02" },
      { nama: "Budi", whatsapp: "6281200000002" },
    );
    await makeOrder(
      { kode: "JST-CN-0003", statusBayar: "BELUM_LUNAS", statusKirim: "PENDING_SOURCING", tanggal: "2026-11-03" },
      { nama: "Citra", whatsapp: "6281200000003" },
    );
  }

  it("bawaan: hanya pesanan berjalan; Lunas + Selesai pindah ke tab Selesai; Semua menampilkan keduanya", async () => {
    await seedViews();
    expect(await kodeList()).toEqual(["JST-CN-0003", "JST-CN-0002"]);
    expect(await kodeList({ tampil: "selesai" })).toEqual(["JST-CN-0001"]);
    expect(await kodeList({ tampil: "semua" })).toEqual(["JST-CN-0003", "JST-CN-0002", "JST-CN-0001"]);
    expect(await tampilanCounts(filters())).toEqual({ berjalan: 2, selesai: 1, semua: 3 });
  });

  it("jumlah di pil mengikuti tab: Lunas di tab Berjalan tidak menghitung yang selesai", async () => {
    await seedViews();
    expect((await bayarCounts(filters())).LUNAS).toBe(1);
    expect((await bayarCounts(filters({ tampil: "selesai" }))).LUNAS).toBe(1);
    expect((await bayarCounts(filters({ tampil: "semua" }))).LUNAS).toBe(2);
  });

  it("pesanan selesai tetap bisa dicari, dibuka, dan diekspor", async () => {
    await seedViews();
    await actingAs(tim);
    expect(await kodeList({ q: "Siti", tampil: "selesai" })).toEqual(["JST-CN-0001"]);
    expect((await tampilanCounts(filters({ q: "Siti" }))).selesai).toBe(1);
    const rows = (await sheets(await get(exportOrdersRoute, "/export/pesanan?tampil=selesai"))).Pesanan;
    expect(rows.slice(1).map((r) => r[0])).toEqual(["JST-CN-0001"]);
    const all = (await sheets(await get(exportOrdersRoute, "/export/pesanan?tampil=semua"))).Pesanan;
    expect(all.slice(1).map((r) => r[0])).toEqual(["JST-CN-0001", "JST-CN-0002", "JST-CN-0003"]);
    expect(await navigationOf(() => get(exportOrdersRoute, "/export/pesanan?tampil=terhapus"))).toMatchObject({ kind: "redirect" });
  });

  it("pesanan selesai TETAP dihitung di dashboard, kartu ringkasan, grafik, dan Rekap Keuangan", async () => {
    await seedViews();
    await actingAs(admin);
    const summary = await dashboardSummary(true);
    expect(summary.lunas).toBe(2);
    expect(summary.pendapatan.toString()).toBe("1112000");
    expect((await orderPeriodStats(NOW)).jumlahIni).toBe(3);
    expect((await monthlyRecap(1, NOW))[0].jumlah).toBe(3);
    const rekap = JSON.stringify(await sheets(await get(exportRekapRoute, "/export/rekap-keuangan")));
    expect(rekap).toContain("JST-CN-0001");
  });
});

describe("Edit pelanggan (SPEC § 11.1)", () => {
  it("nama, WA (dinormalisasi), alamat, dan catatan berlaku untuk semua pesanannya", async () => {
    const a = await makeOrder({ kode: "JST-CN-0001" });
    await makeOrder({ kode: "JST-CN-0002" });
    await actingAs(tim);
    const result = await updateCustomer(String(a.customerId), {
      nama: "  Siti Baru ",
      whatsapp: "0812-1111-2222",
      alamat: "Jakarta",
      catatan: "pelanggan setia",
      archivedAt: null,
      id: 999,
    });
    expect(result).toMatchObject({ status: 200, message: "Data pelanggan Siti Baru diperbarui." });
    expect(await prisma.customer.findUniqueOrThrow({ where: { id: a.customerId } })).toMatchObject({
      nama: "Siti Baru",
      whatsapp: "6281211112222",
      alamat: "Jakarta",
      catatan: "pelanggan setia",
    });
    const orders = await listOrders(filters(), 1);
    expect(orders.rows.map((o) => o.customer.nama)).toEqual(["Siti Baru", "Siti Baru"]);
  });

  it("nomor WA yang sudah dipakai pelanggan lain ditolak dengan pesan jelas", async () => {
    const a = await makeOrder();
    await prisma.customer.create({ data: { nama: "Budi", whatsapp: "6281299990000" } });
    await actingAs(tim);
    expect(await updateCustomer(String(a.customerId), { nama: "Siti", whatsapp: "081299990000" })).toEqual({
      status: 422,
      message: "Nomor WhatsApp ini sudah dipakai pelanggan lain: Budi.",
      errors: { whatsapp: ["Nomor WhatsApp ini sudah dipakai pelanggan lain: Budi."] },
    });
    // Nomor sendiri (format lain) boleh.
    expect((await updateCustomer(String(a.customerId), { nama: "Siti", whatsapp: "+62 812-3456-7890" })).status).toBe(200);
  });

  it("validasi: nama wajib, format WA, batas panjang; id aneh 404", async () => {
    const a = await makeOrder();
    await actingAs(tim);
    expect(await updateCustomer(String(a.customerId), { nama: " ", whatsapp: "12345" })).toMatchObject({
      status: 422,
      errors: { nama: ["Nama wajib diisi."], whatsapp: ["Format nomor WhatsApp salah. Contoh: 081234567890."] },
    });
    expect(
      await updateCustomer(String(a.customerId), { nama: "x".repeat(256), whatsapp: "081234567890", alamat: "y".repeat(1001) }),
    ).toMatchObject({ status: 422, errors: { nama: [expect.any(String)], alamat: [expect.any(String)] } });
    expect((await updateCustomer({ toString: 1 }, { nama: "a", whatsapp: "081234567890" })).status).toBe(404);
    expect((await updateCustomer("999999", { nama: "a", whatsapp: "081234567890" })).status).toBe(404);
  });
});

describe("Arsip pelanggan (SPEC § 11.5)", () => {
  it("diarsipkan: hilang dari daftar bawaan dan pencarian CRM, tampil di filter Diarsipkan; riwayat dan laporan utuh", async () => {
    const order = await makeOrder({ statusBayar: "LUNAS" });
    await actingAs(tim);
    expect(await archiveCustomer(String(order.customerId))).toMatchObject({ status: 200, message: "Siti Aminah diarsipkan." });

    expect((await listCustomers(null, 1)).rows).toEqual([]);
    expect((await listCustomers(null, 1, "arsip")).rows.map((c) => [c.nama, c.archived])).toEqual([["Siti Aminah", true]]);
    expect(await searchCustomers("Siti")).toEqual([]);
    expect(await searchCustomers("")).toEqual([]);
    expect(await kodeList({ tampil: "semua" })).toHaveLength(1);
    expect((await dashboardSummary(false)).pendapatan.toString()).toBe("556000");
    const rows = (await sheets(await get(exportCustomersRoute, "/export/pelanggan?status=arsip"))).Pelanggan;
    expect(JSON.stringify(rows)).toContain("Siti Aminah");

    expect(await unarchiveCustomer(String(order.customerId))).toMatchObject({ status: 200, message: "Siti Aminah aktif lagi." });
    expect((await searchCustomers("Siti")).map((c) => c.nama)).toEqual(["Siti Aminah"]);
  });

  it("nomor WA pelanggan arsip dipakai untuk pesanan baru: pelanggan itu aktif lagi, tidak dibuat dobel", async () => {
    const order = await makeOrder();
    await prisma.customer.update({ where: { id: order.customerId }, data: { archivedAt: new Date() } });
    await actingAs(tim);
    const result = await createOrder({
      kurs: 3000,
      tanggal: "2026-11-10",
      nama: "Siti (baru)",
      whatsapp: "0812 3456 7890",
      items: [{ nama_barang: "Tas", harga_yuan: 10, qty: 1, fee_persen: 0, ongkir_idr: 0 }],
    });
    expect(result).toMatchObject({ status: 201, data: { pelanggan: "Siti Aminah", pelanggan_baru: false } });
    expect(await prisma.customer.count()).toBe(1);
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: order.customerId } })).archivedAt).toBeNull();
  });

  it("hapus permanen hanya bila tidak punya pesanan sama sekali (termasuk pesanan terhapus)", async () => {
    const order = await makeOrder();
    await prisma.order.update({ where: { id: order.id }, data: { deletedAt: new Date() } });
    const lonely = await prisma.customer.create({ data: { nama: "Tanpa Pesanan", whatsapp: "6281200000077" } });
    await actingAs(tim);

    expect(await deleteCustomer(String(order.customerId))).toMatchObject({
      status: 422,
      errors: { form: ["Siti Aminah punya riwayat pesanan, jadi tidak bisa dihapus. Arsipkan saja."] },
    });
    expect(await prisma.customer.count({ where: { id: order.customerId } })).toBe(1);

    expect(await deleteCustomer(String(lonely.id))).toMatchObject({ status: 200, message: "Tanpa Pesanan dihapus." });
    expect(await prisma.customer.count({ where: { id: lonely.id } })).toBe(0);
    expect((await deleteCustomer(String(lonely.id))).status).toBe(404);
  });
});
