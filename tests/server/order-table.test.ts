import { beforeEach, describe, expect, it } from "vitest";
import CustomersPage from "@/app/(app)/customers/page";
import OrdersPage from "@/app/(app)/orders/page";
import { updatePayment, updateShipping } from "@/app/(app)/orders/actions";
import { listCustomers } from "@/lib/customers";
import { prisma } from "@/lib/db";
import { bayarCounts, listOrders, orderParams, parseOrderFilters } from "@/lib/order/queries";
import { customerStats, navCounts, orderPeriodStats } from "@/lib/order/stats";
import { bayarBadge, sisaTagihan } from "@/lib/order/status";
import { toPopup } from "@/lib/order/view";
import { createUser, makeOrder } from "../helpers/factories";
import { actingAs, asGuest, navigationOf } from "../helpers/session";

let tim: Awaited<ReturnType<typeof createUser>>;

beforeEach(async () => {
  await prisma.cacheEntry.create({ data: { key: "kurs:attempt-lock", value: "1", expiration: 2_000_000_000 } });
  tim = await createUser({ role: "tim", name: "Rina" });
  await actingAs(tim);
});

const filters = (params: Record<string, string> = {}) => parseOrderFilters(params)!;
const kodes = async (params: Record<string, string> = {}) =>
  (await listOrders(filters(params), 1)).rows.map((o) => o.kode);

describe("Tabel pesanan (SPEC § 6.7)", () => {
  it("1. tabel tampil dengan badge DP dan nominalnya", async () => {
    await makeOrder({ statusBayar: "DP", nominalDp: 200000 });
    const { rows, total } = await listOrders(filters(), 1);
    expect(total).toBe(1);
    const [order] = rows;
    expect(order).toMatchObject({ kode: "JST-CN-0001", statusKirim: "PENDING_SOURCING" });
    expect(order.customer.nama).toBe("Siti Aminah");
    expect(order.totalTagihan.toFixed(0)).toBe("556000");
    expect(bayarBadge(order.statusBayar, order.nominalDp).label).toBe("DP Rp 200.000");
    expect(sisaTagihan("DP", order.totalTagihan, order.nominalDp).toFixed(0)).toBe("356000");
  });

  it("2. pencarian bekerja untuk kode, nama, nomor WA, dan barang", async () => {
    await makeOrder();
    await makeOrder({}, { nama: "Budi", whatsapp: "6289999999999" });

    for (const q of ["JST-CN-0002", "budi", "0899999", "Budi"]) {
      expect(await kodes({ q }), q).toEqual(["JST-CN-0002"]);
    }
    expect((await kodes({ q: "sepatu" })).sort()).toEqual(["JST-CN-0001", "JST-CN-0002"]);
  });

  it("§ 9.7: % dan _ dicari sebagai karakter biasa", async () => {
    await makeOrder({
      items: [
        {
          namaBarang: "Kaos 100%",
          hargaYuan: 1,
          qty: 1,
          feePersen: 0,
          ongkirIdr: 0,
          hargaSatuanIdr: 1,
          subtotalIdr: 1,
        },
      ],
    });
    await makeOrder({}, { nama: "Budi_Santoso", whatsapp: "6289999999999" });
    await makeOrder({}, { nama: "Citra", whatsapp: "6288888888888" });
    expect(await kodes({ q: "%" })).toEqual(["JST-CN-0001"]);
    expect(await kodes({ q: "_" })).toEqual(["JST-CN-0002"]);
  });

  it("3. filter status bayar dan status kirim bekerja", async () => {
    await makeOrder({ statusBayar: "LUNAS", statusKirim: "MASUK_KOPER" });
    await makeOrder();
    expect(await kodes({ status_bayar: "LUNAS" })).toEqual(["JST-CN-0001"]);
    expect(await kodes({ status_kirim: "PENDING_SOURCING" })).toEqual(["JST-CN-0002"]);
  });

  it("urut tanggal lalu id terbaru, 15 baris per halaman", async () => {
    for (let i = 0; i < 16; i++) await makeOrder({ tanggal: i === 0 ? "2026-12-01" : "2026-11-01" });
    const first = await listOrders(filters(), 1);
    expect(first.total).toBe(16);
    expect(first.rows).toHaveLength(15);
    expect(first.rows.slice(0, 3).map((o) => o.kode)).toEqual(["JST-CN-0001", "JST-CN-0016", "JST-CN-0015"]);
    const second = await listOrders(filters(), 2);
    expect(second.rows.map((o) => o.kode)).toEqual(["JST-CN-0002"]);
  });

  it("filter tidak sah ditolak (status karangan, q lebih dari 100 karakter)", async () => {
    expect(parseOrderFilters({ status_bayar: "GRATIS" })).toBeNull();
    expect(parseOrderFilters({ status_kirim: "TERBANG" })).toBeNull();
    expect(parseOrderFilters({ q: "x".repeat(101) })).toBeNull();
    expect(parseOrderFilters({ q: ["a", "b"] })).toBeNull();
    expect(parseOrderFilters({ q: "  budi  ", status_bayar: "" })).toEqual({
      q: "budi",
      status_bayar: null,
      status_kirim: null,
      tampil: null,
    });
    // Tampilan (SPEC § 11.4): hanya berjalan, selesai, semua; "berjalan" sama dengan bawaan.
    expect(parseOrderFilters({ tampil: "terhapus" })).toBeNull();
    expect(parseOrderFilters({ tampil: "berjalan" })?.tampil).toBeNull();
    expect(parseOrderFilters({ tampil: "selesai" })?.tampil).toBe("selesai");
    // Dropdown status kirim (SPEC § 11.4): semua, selesai, atau satu status (= Semua + status itu).
    expect(parseOrderFilters({ status_kirim: "semua" })).toMatchObject({ status_kirim: null, tampil: "semua" });
    expect(parseOrderFilters({ status_kirim: "selesai" })).toMatchObject({ status_kirim: null, tampil: "selesai" });
    expect(parseOrderFilters({ status_kirim: "MASUK_KOPER" })).toMatchObject({ status_kirim: "MASUK_KOPER", tampil: "semua" });
    expect(parseOrderFilters({ status_kirim: "berjalan" })).toBeNull();
    // URL kanonik: parameter lama `tampil` menjadi status_kirim.
    expect(orderParams(parseOrderFilters({ tampil: "selesai", q: "x" })!)).toEqual({ q: "x", status_bayar: null, status_kirim: "selesai" });
    expect(orderParams(parseOrderFilters({ tampil: "semua", status_kirim: "SELESAI" })!)).toEqual({
      q: null,
      status_bayar: null,
      status_kirim: "SELESAI",
    });
    expect(orderParams(parseOrderFilters({})!)).toEqual({ q: null, status_bayar: null, status_kirim: null });
    expect(
      await navigationOf(() =>
        OrdersPage({ searchParams: Promise.resolve({ tampil: "selesai", page: "2" }), params: Promise.resolve({}) } as never),
      ),
    ).toMatchObject({ kind: "redirect", url: "/orders?status_kirim=selesai&page=2" });
    expect(
      await navigationOf(() =>
        OrdersPage({ searchParams: Promise.resolve({ status_bayar: "GRATIS" }), params: Promise.resolve({}) } as never),
      ),
    ).toMatchObject({ kind: "redirect", url: "/orders" });
  });

  it("§ 6.15 no. 1: jumlah pil status bayar mengikuti pencarian", async () => {
    const siti = { nama: "Siti", whatsapp: "6281234567890" };
    const budi = { nama: "Budi", whatsapp: "6289999999999" };
    await makeOrder({ statusBayar: "LUNAS" }, siti);
    await makeOrder({ statusBayar: "DP", nominalDp: 100 }, siti);
    await makeOrder({}, budi);
    await makeOrder({}, budi);

    expect(await bayarCounts(filters())).toEqual({ BELUM_LUNAS: 2, DP: 1, LUNAS: 1, DIBATALKAN: 0, REFUNDED: 0 });
    expect(await bayarCounts(filters({ q: "budi", status_bayar: "LUNAS" }))).toEqual({
      BELUM_LUNAS: 2,
      DP: 0,
      LUNAS: 0,
      DIBATALKAN: 0,
      REFUNDED: 0,
    });
  });

  it("kartu ringkasan: bulan ini, tren, DP menunggu pelunasan, belum lunas", async () => {
    const now = new Date("2026-11-15T05:00:00Z");
    await makeOrder({ tanggal: "2026-11-02", totalTagihan: 300000 });
    await makeOrder({ tanggal: "2026-11-03", totalTagihan: 200000, statusBayar: "DP", nominalDp: 50000 });
    await makeOrder({ tanggal: "2026-11-04", totalTagihan: 999000, statusBayar: "DIBATALKAN" });
    await makeOrder({ tanggal: "2026-10-31", totalTagihan: 400000, statusBayar: "LUNAS" });

    const stats = await orderPeriodStats(now);
    expect(stats.jumlahIni).toBe(2);
    expect(stats.jumlahTrend).toBe(100);
    expect(stats.tagihanIni.toFixed(0)).toBe("500000");
    expect(stats.tagihanTrend).toBe(25);
    expect(stats.dpJumlah).toBe(1);
    expect(stats.dpSisa.toFixed(0)).toBe("150000");
    expect(stats.belumJumlah).toBe(1);
    expect(stats.belumTotal.toFixed(0)).toBe("300000");

    // Bulan lalu kosong: tren tidak ditampilkan. 31 Maret dibandingkan dengan Februari, bukan Maret lagi.
    const maret = await orderPeriodStats(new Date("2027-03-31T10:00:00Z"));
    expect(maret.jumlahTrend).toBeNull();
  });

  it("4. tabel pesanan tidak memuat profit: baris dan data popup tidak punya kolom profit", async () => {
    await makeOrder();
    const [row] = (await listOrders(filters(), 1)).rows;
    expect(JSON.stringify(row, (_, v) => (typeof v === "bigint" ? String(v) : v)).toLowerCase()).not.toMatch(
      /profit|laba/,
    );
    expect(Object.keys(toPopup(row)).sort()).toEqual(
      [
        "catatan",
        "id",
        "kode",
        "nominal_dp",
        "pelanggan",
        "resi_lokal",
        "status_bayar",
        "status_kirim",
        "total_tagihan",
      ].sort(),
    );
  });

  it("18. tamu tidak bisa melihat tabel", async () => {
    asGuest();
    expect(await navigationOf(() => OrdersPage({ searchParams: Promise.resolve({}) } as never))).toMatchObject({
      kind: "redirect",
    });
    expect(await navigationOf(() => CustomersPage({ searchParams: Promise.resolve({}) } as never))).toMatchObject({
      kind: "redirect",
    });
  });

  it("badge sidebar: pesanan berjalan tanpa Selesai/Dibatalkan, jumlah DP", async () => {
    await makeOrder();
    await makeOrder({ statusBayar: "DP", nominalDp: 1000 });
    await makeOrder({ statusBayar: "LUNAS", statusKirim: "SELESAI" });
    await makeOrder({ statusBayar: "DIBATALKAN" });
    expect(await navCounts()).toEqual({ berjalan: 2, dp: 1 });
  });
});

describe("Popup Bayar (SPEC § 6.7 no. 5–8, 11)", () => {
  it("5. status bayar bisa diubah ke DP dengan nominal", async () => {
    const order = await makeOrder();
    const result = await updatePayment(String(order.id), { status_bayar: "DP", nominal_dp: "300000" });
    expect(result).toEqual({ status: 200, message: "Status bayar JST-CN-0001 diperbarui.", id: String(order.id) });

    const fresh = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(fresh.statusBayar).toBe("DP");
    expect(fresh.nominalDp?.toFixed(0)).toBe("300000");
    expect(sisaTagihan("DP", fresh.totalTagihan, fresh.nominalDp).toFixed(0)).toBe("256000");
  });

  it("6. DP wajib punya nominal dan harus kurang dari total", async () => {
    const order = await makeOrder();
    const id = String(order.id);

    expect(await updatePayment(id, { status_bayar: "DP" })).toMatchObject({
      status: 422,
      errors: { nominal_dp: ["Nominal DP wajib diisi."] },
    });
    expect(await updatePayment(id, { status_bayar: "DP", nominal_dp: "556000" })).toMatchObject({
      status: 422,
      errors: {
        nominal_dp: ["Nominal DP harus lebih kecil dari total tagihan. Jika sudah dibayar penuh, pilih Lunas."],
      },
    });
    expect(await updatePayment(id, { status_bayar: "DP", nominal_dp: "0" })).toMatchObject({
      errors: { nominal_dp: ["Nominal DP harus lebih dari 0."] },
    });
    expect(await updatePayment(id, { status_bayar: "DP", nominal_dp: "abc" })).toMatchObject({
      errors: { nominal_dp: ["Nominal DP harus berupa angka."] },
    });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).statusBayar).toBe("BELUM_LUNAS");
  });

  it("7. status Lunas menghapus nominal DP", async () => {
    const order = await makeOrder({ statusBayar: "DP", nominalDp: 100000 });
    await updatePayment(String(order.id), { status_bayar: "LUNAS" });
    const fresh = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(fresh.statusBayar).toBe("LUNAS");
    expect(fresh.nominalDp).toBeNull();
  });

  it("8. status bayar tidak valid ditolak", async () => {
    const order = await makeOrder();
    expect(await updatePayment(String(order.id), { status_bayar: "GRATIS" })).toMatchObject({
      status: 422,
      errors: { status_bayar: ["Status bayar yang dipilih tidak valid."] },
    });
    expect(await updatePayment(String(order.id), {})).toMatchObject({
      errors: { status_bayar: ["Status bayar wajib diisi."] },
    });
  });

  it("§ 0.2 no. 6 (ditiru): pesanan terkirim boleh menjadi Dibatalkan atau Refunded", async () => {
    const order = await makeOrder({ statusBayar: "LUNAS", statusKirim: "SELESAI" });
    expect(await updatePayment(String(order.id), { status_bayar: "REFUNDED" })).toMatchObject({ status: 200 });
  });

  it("pesanan tidak ada → 404; tamu → 401; akun nonaktif → 403", async () => {
    expect(await updatePayment("999", { status_bayar: "LUNAS" })).toMatchObject({ status: 404 });
    expect(await updatePayment("abc", { status_bayar: "LUNAS" })).toMatchObject({ status: 404 });
    const order = await makeOrder();
    asGuest();
    expect(await updatePayment(String(order.id), { status_bayar: "LUNAS" })).toMatchObject({ status: 401 });
    expect(await updateShipping(String(order.id), { status_kirim: "MASUK_KOPER" })).toMatchObject({ status: 401 });
    await actingAs(tim);
    await prisma.user.update({ where: { id: tim.id }, data: { isActive: false } });
    expect(await updatePayment(String(order.id), { status_bayar: "LUNAS" })).toMatchObject({ status: 403 });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).statusBayar).toBe("BELUM_LUNAS");
  });
});

describe("Popup Status Kirim (SPEC § 6.7 no. 9–11)", () => {
  it("9. status kirim, resi, dan catatan bisa diubah", async () => {
    const order = await makeOrder({ catatan: "Catatan awal" });
    const result = await updateShipping(String(order.id), {
      status_kirim: "MASUK_KOPER",
      resi_lokal: "",
      catatan: "Koper 2",
    });
    expect(result).toMatchObject({ status: 200, message: "Status kirim JST-CN-0001 diperbarui." });
    const fresh = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(fresh).toMatchObject({ statusKirim: "MASUK_KOPER", resiLokal: null, catatan: "Koper 2" });
  });

  it("10. pesanan belum lunas tidak boleh dikirim ke kurir lokal", async () => {
    const order = await makeOrder({ statusBayar: "DP", nominalDp: 100000 });
    for (const status of ["KIRIM_KE_KURIR_LOKAL", "SELESAI"]) {
      expect(await updateShipping(String(order.id), { status_kirim: status })).toMatchObject({
        status: 422,
        errors: {
          status_kirim: ["Pesanan belum lunas. Tahan pengiriman dan kirim tagihan pelunasan via WhatsApp dulu."],
        },
      });
    }
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).statusKirim).toBe("PENDING_SOURCING");
  });

  it("11. pesanan lunas boleh dikirim dan setelah itu tidak bisa kembali ke DP", async () => {
    const order = await makeOrder({ statusBayar: "LUNAS" });
    expect(
      await updateShipping(String(order.id), { status_kirim: "KIRIM_KE_KURIR_LOKAL", resi_lokal: "JNE123" }),
    ).toMatchObject({
      status: 200,
    });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).resiLokal).toBe("JNE123");

    expect(await updatePayment(String(order.id), { status_bayar: "DP", nominal_dp: "1000" })).toMatchObject({
      status: 422,
      errors: {
        status_bayar: [
          "Pesanan sudah dikirim ke kurir lokal/selesai, status bayar tidak bisa dikembalikan ke Belum Lunas atau DP.",
        ],
      },
    });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).statusBayar).toBe("LUNAS");
  });

  it("resi maks. 100 dan catatan maks. 2000 karakter; kolom yang tidak dikirim tidak berubah", async () => {
    const order = await makeOrder({ catatan: "Tetap", resiLokal: "R1" });
    expect(
      await updateShipping(String(order.id), { status_kirim: "MASUK_KOPER", resi_lokal: "x".repeat(101) }),
    ).toMatchObject({
      errors: { resi_lokal: ["Resi lokal tidak boleh lebih dari 100 karakter."] },
    });
    expect(
      await updateShipping(String(order.id), { status_kirim: "MASUK_KOPER", catatan: "x".repeat(2001) }),
    ).toMatchObject({
      errors: { catatan: ["Catatan tidak boleh lebih dari 2000 karakter."] },
    });
    expect(await updateShipping(String(order.id), { status_kirim: "TERBANG" })).toMatchObject({
      errors: { status_kirim: ["Status kirim yang dipilih tidak valid."] },
    });
    await updateShipping(String(order.id), { status_kirim: "BARANG_DIAMANKAN" });
    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({
      statusKirim: "BARANG_DIAMANKAN",
      catatan: "Tetap",
      resiLokal: "R1",
    });
  });

  it("jawaban aksi tidak pernah memuat profit atau angka modal", async () => {
    const order = await makeOrder({ statusBayar: "LUNAS" });
    const results = [
      await updatePayment(String(order.id), { status_bayar: "LUNAS" }),
      await updatePayment(String(order.id), { status_bayar: "DP", nominal_dp: "1" }),
      await updateShipping(String(order.id), { status_kirim: "SELESAI" }),
    ];
    for (const result of results) {
      const text = JSON.stringify(result).toLowerCase();
      expect(text).not.toMatch(/profit|laba|modal|250[.,]5|40\.?000/);
    }
  });
});

describe("Daftar Pelanggan (SPEC § 6.7 no. 16–17)", () => {
  it("16. tab pelanggan menampilkan jumlah pesanan dan total belanja", async () => {
    await makeOrder({ statusBayar: "LUNAS", tanggal: "2026-11-01" });
    await makeOrder({ statusBayar: "DIBATALKAN", tanggal: "2026-11-09" }); // tidak dihitung ke total belanja
    const { rows, total } = await listCustomers(null, 1);
    expect(total).toBe(1);
    expect(rows[0]).toMatchObject({
      nama: "Siti Aminah",
      whatsapp: "6281234567890",
      jumlahPesanan: 2,
      pesananTerakhir: "2026-11-09",
    });
    expect(rows[0].totalBelanja.toFixed(0)).toBe("556000");
  });

  it("17. pencarian di tab pelanggan bekerja (nama dan nomor 08…)", async () => {
    await makeOrder();
    await prisma.customer.create({ data: { nama: "Budi", whatsapp: "6289999999999" } });
    expect((await listCustomers("budi", 1)).rows.map((c) => c.nama)).toEqual(["Budi"]);
    expect((await listCustomers("0899999", 1)).rows.map((c) => c.nama)).toEqual(["Budi"]);
    expect((await listCustomers("_", 1)).rows).toEqual([]);
  });

  it("urut nama, belum ada pesanan, dan kartu ringkasan (baru bulan ini, repeat ≥ 2)", async () => {
    await makeOrder();
    await makeOrder();
    await prisma.customer.create({
      data: { nama: "Andi", whatsapp: "6281111111111", createdAt: new Date("2026-10-15T03:00:00Z") },
    });
    const { rows } = await listCustomers(null, 1);
    expect(rows.map((c) => [c.nama, c.jumlahPesanan, c.pesananTerakhir])).toEqual([
      ["Andi", 0, null],
      ["Siti Aminah", 2, "2026-11-07"],
    ]);

    const stats = await customerStats(new Date());
    expect(stats.total).toBe(2);
    expect(stats.repeat).toBe(1);
    // Batas bulan memakai WIB: 1 Nov 00:30 WIB (= 31 Okt 17:30 UTC) masuk November, 31 Okt 23:30 WIB masuk Oktober.
    await prisma.customer.create({
      data: { nama: "Batas", whatsapp: "6282222222222", createdAt: new Date("2030-10-31T17:30:00Z") },
    });
    await prisma.customer.create({
      data: { nama: "Sebelum", whatsapp: "6283333333333", createdAt: new Date("2030-10-31T16:30:00Z") },
    });
    const nov2030 = await customerStats(new Date("2030-11-20T00:00:00Z"));
    expect(nov2030.baruIni).toBe(1);
    expect(nov2030.baruTrend).toBe(0);
  });
});
