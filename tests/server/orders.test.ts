import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as searchRoute } from "@/app/(app)/customers/search/route";
import { createOrder } from "@/app/(app)/orders/actions";
import { prisma } from "@/lib/db";
import { createUser } from "../helpers/factories";
import { actingAs, asGuest } from "../helpers/session";

type Item = { nama_barang: unknown; harga_yuan: unknown; qty: unknown; fee_persen: unknown; ongkir_idr?: unknown };

const CONTOH: Item[] = [
  { nama_barang: "Tas", harga_yuan: 100, qty: 2, fee_persen: 10, ongkir_idr: 15000 },
  { nama_barang: "Sepatu", harga_yuan: 50.5, qty: 1, fee_persen: 0, ongkir_idr: 0 },
];

const payload = (override: Record<string, unknown> = {}) => ({
  kurs: 2000,
  tanggal: "2026-11-07",
  nama: "Siti",
  whatsapp: "0812-3456-7890",
  alamat: "Medan",
  items: CONTOH,
  ...override,
});

const item = (override: Partial<Item> = {}): Item => ({
  nama_barang: "Tas",
  harga_yuan: 100,
  qty: 1,
  fee_persen: 10,
  ongkir_idr: 0,
  ...override,
});

async function setKurs(rate: number) {
  await prisma.exchangeRate.create({ data: { rate, source: "manual", fetchedAt: new Date() } });
}

let tim: Awaited<ReturnType<typeof createUser>>;

beforeEach(async () => {
  // Kunci jeda kurs: tes tidak pernah memanggil API kurs sungguhan.
  await prisma.cacheEntry.create({ data: { key: "kurs:attempt-lock", value: "1", expiration: 2_000_000_000 } });
  await setKurs(2000);
  tim = await createUser({ role: "tim" });
  await actingAs(tim);
});

async function created(input: Record<string, unknown> = payload()) {
  const result = await createOrder(input);
  if (result.status !== 201) throw new Error(`Diharapkan 201, dapat ${JSON.stringify(result)}`);
  return result.data;
}

async function rejected(input: Record<string, unknown>) {
  const result = await createOrder(input);
  if (result.status !== 422) throw new Error(`Diharapkan 422, dapat ${JSON.stringify(result)}`);
  return result.errors;
}

describe("Buat pesanan (SPEC § 6.4)", () => {
  it("1. tim bisa membuat pesanan berisi banyak barang", async () => {
    const data = await created();
    expect(data).toEqual({
      message: "Pesanan JST-CN-0001 tersimpan.",
      kode: "JST-CN-0001",
      pelanggan: "Siti",
      pelanggan_baru: true,
      total_tagihan: 556000,
      total_modal_yuan: 250.5,
    });
    expect(JSON.stringify(data)).not.toMatch(/profit|laba/i);

    const order = await prisma.order.findFirstOrThrow({
      include: { items: { orderBy: { id: "asc" } }, customer: true },
    });
    expect(order.kode).toBe("JST-CN-0001");
    expect(order.kursSnapshot.toFixed(4)).toBe("2000.0000");
    expect(order.totalModalYuan.toFixed(2)).toBe("250.50");
    expect(order.totalTagihan.toFixed(2)).toBe("556000.00");
    expect(order.statusBayar).toBe("BELUM_LUNAS");
    expect(order.statusKirim).toBe("PENDING_SOURCING");
    expect(order.createdBy).toBe(tim.id);
    expect(order.tanggal.toISOString().slice(0, 10)).toBe("2026-11-07");
    expect(order.invoiceToken).toMatch(/^[A-Za-z0-9]{40}$/);
    expect(order.items).toHaveLength(2);
    expect(order.items[0].hargaSatuanIdr.toNumber()).toBe(220000);
    expect(order.items[0].subtotalIdr.toNumber()).toBe(455000);
    expect(order.items[1].hargaYuan.toFixed(2)).toBe("50.50");
    expect(order.customer.whatsapp).toBe("6281234567890");
    expect(order.customer.alamat).toBe("Medan");
  });

  it("2. kode pesanan berurutan", async () => {
    await created();
    expect((await created()).kode).toBe("JST-CN-0002");
  });

  it("2b. kode tetap unik dan berurutan walau beberapa orang menyimpan bersamaan", async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) => createOrder(payload({ whatsapp: `08123456789${i}`, nama: `P${i}` }))),
    );
    const kode = results.map((result) => (result.status === 201 ? result.data.kode : result.status)).sort();
    expect(kode).toEqual(["JST-CN-0001", "JST-CN-0002", "JST-CN-0003", "JST-CN-0004", "JST-CN-0005"]);
  });

  it("2c. nomor WA baru yang sama disimpan bersamaan: satu pelanggan, semua pesanan tersimpan", async () => {
    const results = await Promise.all(Array.from({ length: 3 }, () => createOrder(payload())));
    expect(results.map((result) => result.status)).toEqual([201, 201, 201]);
    expect(await prisma.customer.count()).toBe(1);
    expect(await prisma.order.count()).toBe(3);
  });

  it("3. nomor WA yang sama tidak membuat pelanggan ganda", async () => {
    await created();
    const data = await created(payload({ whatsapp: "+62 812 3456 7890", nama: "Siti A." }));
    expect(data).toMatchObject({ pelanggan: "Siti", pelanggan_baru: false });
    expect(await prisma.customer.count()).toBe(1);
  });

  it("4. pelanggan bisa dipilih dari CRM", async () => {
    const budi = await prisma.customer.create({ data: { nama: "Budi", whatsapp: "6281111111111" } });
    const data = await created(payload({ customer_id: Number(budi.id), nama: null, whatsapp: null }));
    expect(data).toMatchObject({ pelanggan: "Budi", pelanggan_baru: false });
  });

  it("4b. customer_id yang tidak ada ditolak", async () => {
    const errors = await rejected(payload({ customer_id: 999999 }));
    expect(errors.customer_id).toEqual(["Customer id yang dipilih tidak valid."]);
  });

  it("5. server menghitung ulang dan mengabaikan angka dari browser", async () => {
    const input = payload({
      total_tagihan: 1,
      profit: 999,
      items: [{ ...CONTOH[0], subtotal_idr: 1, harga_satuan_idr: 1 }, CONTOH[1]],
    });
    expect((await created(input)).total_tagihan).toBe(556000);
  });

  it("5b. ¥100, qty 1, fee 10%, ongkir 10.000, kurs 2.710,03 → Rp 308.103, kurs_snapshot tersimpan", async () => {
    await setKurs(2710.03);
    const data = await created(payload({ kurs: 2710.03, items: [item({ ongkir_idr: 10000 })] }));
    expect(data.total_tagihan).toBe(308103);
    const order = await prisma.order.findFirstOrThrow({ include: { items: true } });
    expect(order.kursSnapshot.toFixed(4)).toBe("2710.0300");
    expect(order.items[0].hargaSatuanIdr.toNumber()).toBe(298103);
  });

  it("6. format WA salah ditolak, tidak ada data tersimpan", async () => {
    const errors = await rejected(payload({ whatsapp: "0215551234" }));
    expect(errors.whatsapp).toEqual(["Format nomor WhatsApp salah. Contoh: 081234567890."]);
    expect(await prisma.order.count()).toBe(0);
    expect(await prisma.customer.count()).toBe(0);
  });

  it("7. barang tidak valid ditolak dengan kunci per kolom", async () => {
    const errors = await rejected(
      payload({ items: [{ nama_barang: "", harga_yuan: 0, qty: 0, fee_persen: 150, ongkir_idr: -1 }] }),
    );
    expect(errors).toEqual({
      "items.0.nama_barang": ["Nama barang wajib diisi."],
      "items.0.harga_yuan": ["Harga Yuan harus lebih dari 0."],
      "items.0.qty": ["Qty minimal 1."],
      "items.0.fee_persen": ["Fee maksimal 100%."],
      "items.0.ongkir_idr": ["Ongkir tidak boleh negatif."],
    });
  });

  it("8. pesanan tanpa barang ditolak", async () => {
    expect((await rejected(payload({ items: [] }))).items).toEqual(["Minimal 1 barang."]);
  });

  it("9. pesanan ditolak bila kurs berubah sejak modal dibuka", async () => {
    const result = await createOrder(payload({ kurs: 1990 }));
    expect(result).toEqual({
      status: 409,
      message: "Kurs baru saja diperbarui. Periksa ulang total, lalu simpan lagi.",
      kurs_terbaru: 2000,
    });
    expect(await prisma.order.count()).toBe(0);
    // Selisih sampai 0,00005 masih dianggap sama.
    expect((await createOrder(payload({ kurs: 2000.00005 }))).status).toBe(201);
  });

  it("9b. kurs belum ada: 409 dan tidak ada data", async () => {
    await prisma.exchangeRate.deleteMany();
    expect(await createOrder(payload())).toEqual({
      status: 409,
      message: "Kurs belum tersedia. Minta admin mengisi kurs manual.",
    });
    expect(await prisma.customer.count()).toBe(0);
  });

  it("10. tamu tidak bisa membuat pesanan (401)", async () => {
    asGuest();
    expect((await createOrder(payload())).status).toBe(401);
    expect(await prisma.order.count()).toBe(0);
  });

  it("10b. akun yang dinonaktifkan saat sedang login ditolak (403)", async () => {
    await prisma.user.update({ where: { id: tim.id }, data: { isActive: false } });
    expect((await createOrder(payload())).status).toBe(403);
    expect(await prisma.order.count()).toBe(0);
  });

  it("validasi umum: kurs, tanggal, panjang teks, dan teks lain dari Laravel", async () => {
    const errors = await rejected(
      payload({
        kurs: "",
        tanggal: "2026-02-30",
        catatan: "x".repeat(2001),
        alamat: "a".repeat(1001),
        whatsapp: "0".repeat(31),
      }),
    );
    expect(errors).toEqual({
      kurs: ["Kurs wajib diisi."],
      tanggal: ["Tanggal bukan tanggal yang valid."],
      catatan: ["Catatan tidak boleh lebih dari 2000 karakter."],
      alamat: ["Alamat tidak boleh lebih dari 1000 karakter."],
      whatsapp: [
        "Nomor WhatsApp tidak boleh lebih dari 30 karakter.",
        "Format nomor WhatsApp salah. Contoh: 081234567890.",
      ],
    });
  });
});

describe("Pengamanan modal pesanan (SPEC § 6.5)", () => {
  beforeEach(async () => {
    await setKurs(2710.03);
  });

  const hardening = (items: Item[], override: Record<string, unknown> = {}) =>
    payload({ kurs: 2710.03, tanggal: "2026-11-09", whatsapp: "081234567890", alamat: undefined, items, ...override });

  it("1. total yang melebihi batas kolom ditolak 422, bukan 500, dan tidak ada data tersimpan", async () => {
    const errors = await rejected(hardening([item({ harga_yuan: 1000000, qty: 10000, fee_persen: 100 })]));
    expect(errors).toEqual({
      "items.0.harga_yuan": ["Subtotal barang ini terlalu besar."],
      items: ["Subtotal barang ke-1 melebihi batas Rp 9.999.999.999.999."],
    });
    expect(await prisma.order.count()).toBe(0);
    expect(await prisma.customer.count()).toBe(0);
  });

  it("2. jumlah total dari banyak barang juga dijaga", async () => {
    const besar = item({ harga_yuan: 1000000, qty: 1500, fee_persen: 100 });
    const errors = await rejected(hardening([besar, besar]));
    expect(errors.items).toEqual(["Total melebihi batas Rp 9.999.999.999.999. Pecah menjadi beberapa pesanan."]);
  });

  it("3. maksimal 50 barang: 51 ditolak, 50 diterima", async () => {
    expect((await rejected(hardening(Array.from({ length: 51 }, () => item())))).items).toEqual([
      "Items tidak boleh lebih dari 50 item.",
    ]);
    await created(hardening(Array.from({ length: 50 }, () => item())));
    expect(await prisma.orderItem.count()).toBe(50);
  });

  it("4. teks terlalu panjang ditolak dengan kunci kolom yang tepat", async () => {
    const errors = await rejected(hardening([item({ nama_barang: "B".repeat(256) })], { nama: "N".repeat(256) }));
    expect(Object.keys(errors).sort()).toEqual(["items.0.nama_barang", "nama"]);
    expect(errors.nama).toEqual(["Nama tidak boleh lebih dari 255 karakter."]);
  });

  it("5. ongkir di atas Rp 100.000.000 ditolak", async () => {
    const errors = await rejected(hardening([item({ ongkir_idr: 100000001 })]));
    expect(Object.keys(errors)).toEqual(["items.0.ongkir_idr"]);
  });

  it("6. teks Unicode dan emoji tersimpan utuh", async () => {
    const nama = "Siti 李明 😊";
    const barang = "Tas kulit “premium” 包 👜";
    expect((await created(hardening([item({ nama_barang: ` ${barang} ` })], { nama }))).pelanggan).toBe(nama);
    const order = await prisma.order.findFirstOrThrow({ include: { items: true, customer: true } });
    expect(order.items[0].namaBarang).toBe(barang);
    expect(order.customer.nama).toBe(nama);
  });

  it("§ 9.8 no. 6: harga_yuan 12,345 ditolak 422, 12,34 diterima", async () => {
    const errors = await rejected(hardening([item({ harga_yuan: 12.345 })]));
    expect(errors).toEqual({ "items.0.harga_yuan": ["Harga Yuan maksimal 2 angka di belakang koma."] });
    await created(hardening([item({ harga_yuan: 12.34 })]));
    const saved = await prisma.orderItem.findFirstOrThrow();
    expect(saved.hargaYuan.toFixed(2)).toBe("12.34");
    // Tagihan memakai angka yang sama dengan yang tersimpan: 12,34 × 2.710,03 × 1,1 = 36.785,95… → 36.786
    expect(saved.hargaSatuanIdr.toNumber()).toBe(36786);
  });

  it("server error tak terduga dijawab 500 tanpa data tersimpan", async () => {
    const spy = vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(new Error("db mati"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await createOrder(hardening([item()]))).status).toBe(500);
    spy.mockRestore();
    expect(await prisma.order.count()).toBe(0);
  });
});

describe("Pencarian pelanggan CRM (SPEC § 6.4 no. 11, § 9.7)", () => {
  const search = async (q: string) => {
    const response = await searchRoute(new Request(`http://localhost/customers/search?q=${encodeURIComponent(q)}`));
    return { status: response.status, body: await response.json() };
  };

  it("11. pencarian nama dan nomor WA berjalan, hanya empat kolom yang dikirim", async () => {
    await prisma.customer.create({ data: { nama: "Budi Santoso", whatsapp: "6281111111111", catatan: "rahasia" } });
    await prisma.customer.create({ data: { nama: "Siti", whatsapp: "6282222222222" } });

    const budi = await search("budi");
    expect(budi.status).toBe(200);
    expect(budi.body).toHaveLength(1);
    expect(Object.keys(budi.body[0]).sort()).toEqual(["alamat", "id", "nama", "whatsapp"]);
    expect(budi.body[0].nama).toBe("Budi Santoso");

    const siti = await search("08222");
    expect(siti.body.map((c: { nama: string }) => c.nama)).toEqual(["Siti"]);
  });

  it("kata kunci kosong mengembalikan 10 pertama urut nama", async () => {
    for (let i = 11; i >= 0; i--) {
      await prisma.customer.create({
        data: { nama: `Pelanggan ${String(i).padStart(2, "0")}`, whatsapp: `62812000000${String(i).padStart(2, "0")}` },
      });
    }
    const { body } = await search("");
    expect(body).toHaveLength(10);
    expect(body[0].nama).toBe("Pelanggan 00");
    expect(body[9].nama).toBe("Pelanggan 09");
  });

  it("§ 9.8 no. 8: _ dan % hanya menemukan data yang benar-benar memuat karakter itu", async () => {
    await prisma.customer.create({ data: { nama: "Toko_Satu", whatsapp: "6281111111111" } });
    await prisma.customer.create({ data: { nama: "Diskon 50%", whatsapp: "6282222222222" } });
    await prisma.customer.create({ data: { nama: "Biasa", whatsapp: "6283333333333" } });
    expect((await search("_")).body.map((c: { nama: string }) => c.nama)).toEqual(["Toko_Satu"]);
    expect((await search("%")).body.map((c: { nama: string }) => c.nama)).toEqual(["Diskon 50%"]);
  });

  it("tamu dijawab 401", async () => {
    asGuest();
    expect((await search("budi")).status).toBe(401);
  });
});
