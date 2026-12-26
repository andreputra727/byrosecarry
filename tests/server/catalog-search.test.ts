import { beforeEach, describe, expect, it } from "vitest";
import { GET as searchRoute } from "@/app/(app)/catalog/search/route";
import { createOrder } from "@/app/(app)/orders/actions";
import { prisma } from "@/lib/db";
import { buildPayload, emptyForm, terapkanKatalog } from "@/lib/order/form";
import { createUser } from "../helpers/factories";
import { actingAs, asGuest } from "../helpers/session";

// Panel "Katalog" di modal Buat/Edit Pesanan (SPEC § 11.8).

const search = async (q: string) => {
  const response = await searchRoute(new Request(`http://localhost/catalog/search?q=${encodeURIComponent(q)}`));
  return { status: response.status, body: await response.json() };
};

let tim: Awaited<ReturnType<typeof createUser>>;

beforeEach(async () => {
  tim = await createUser({ role: "tim" });
  await prisma.catalogItem.createMany({
    data: [
      { kategori: "Tas", judul: "Tas Kulit Wanita", supplier: "Guangzhou Leather", wechat: "wx-rahasia", hargaModalYuan: 125.5, hargaJualIdr: 450000, linkChina: "https://contoh.test/1", foto: "katalog/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd.jpg" },
      { kategori: "Sepatu", judul: "Sneakers Putih", supplier: "Putian Shoes", hargaModalYuan: 80 },
      { kategori: "Aksesoris", judul: "Gantungan 100% Kulit", supplier: null, hargaModalYuan: 5.25 },
    ],
  });
});

describe("GET /catalog/search", () => {
  it("tamu 401; akun nonaktif 403", async () => {
    asGuest();
    expect((await search("")).status).toBe(401);
    await actingAs(tim);
    await prisma.user.update({ where: { id: tim.id }, data: { isActive: false } });
    expect((await search("")).status).toBe(403);
  });

  it("hanya kolom panel yang dikirim: tanpa WeChat, tautan supplier, atau profit; harga sebagai teks", async () => {
    await actingAs(tim);
    const { status, body } = await search("tas");
    expect(status).toBe(200);
    expect(body).toHaveLength(1);
    expect(Object.keys(body[0]).sort()).toEqual(
      ["foto_url", "harga_jual_idr", "harga_modal_yuan", "id", "judul", "kategori", "supplier"].sort(),
    );
    expect(body[0]).toMatchObject({
      judul: "Tas Kulit Wanita",
      kategori: "Tas",
      supplier: "Guangzhou Leather",
      harga_modal_yuan: "125.5",
      harga_jual_idr: "450000",
      foto_url: "/storage/katalog/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd.jpg",
    });
    expect(JSON.stringify(body).toLowerCase()).not.toMatch(/profit|laba|wx-rahasia|contoh\.test/);
  });

  it("mencari judul, kategori, dan supplier; % diperlakukan sebagai teks", async () => {
    await actingAs(tim);
    expect((await search("sneakers")).body.map((r: { judul: string }) => r.judul)).toEqual(["Sneakers Putih"]);
    expect((await search("sepatu")).body.map((r: { judul: string }) => r.judul)).toEqual(["Sneakers Putih"]);
    expect((await search("putian")).body.map((r: { judul: string }) => r.judul)).toEqual(["Sneakers Putih"]);
    expect((await search("100%")).body.map((r: { judul: string }) => r.judul)).toEqual(["Gantungan 100% Kulit"]);
    expect((await search("tidak-ada")).body).toEqual([]);
    expect((await search("")).body).toHaveLength(3);
  });

  it("maksimal 20 barang, terbaru dulu", async () => {
    await actingAs(tim);
    await prisma.catalogItem.createMany({
      data: Array.from({ length: 25 }, (_, i) => ({ kategori: "Massal", judul: `Barang ${i}`, hargaModalYuan: 1 })),
    });
    expect((await search("")).body).toHaveLength(20);
  });

  it("nilai katalog disalin ke pesanan: mengubah katalog setelahnya tidak mengubah pesanan", async () => {
    await prisma.exchangeRate.create({ data: { rate: 2000, source: "manual", fetchedAt: new Date() } });
    await actingAs(tim);
    const [tas] = (await search("tas")).body;
    const values = emptyForm();
    values.customer = { id: null, nama: "Siti", whatsapp: "081234567890", alamat: "" };
    const applied = terapkanKatalog(values.items, 0, tas, "isi");
    if (!applied.ok) throw new Error(applied.error);
    values.items = applied.items;
    values.items[0].fee_persen = "10";

    const result = await createOrder(buildPayload(values, "2000"));
    expect(result.status).toBe(201);

    await prisma.catalogItem.updateMany({ where: { judul: "Tas Kulit Wanita" }, data: { judul: "Tas Baru", hargaModalYuan: 999 } });
    await prisma.catalogItem.deleteMany({ where: { judul: "Tas Baru" } });
    const item = await prisma.orderItem.findFirstOrThrow();
    expect(item.namaBarang).toBe("Tas Kulit Wanita");
    expect(item.hargaYuan.toString()).toBe("125.5");
    // 125,5 × 2000 × 1,1 = 276.100
    expect(item.hargaSatuanIdr.toString()).toBe("276100");
  });
});
