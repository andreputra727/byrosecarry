import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";

export const PASSWORD = "rahasia-uji-123";

let counter = 0;

export async function resetTables() {
  await prisma.$transaction([
    prisma.orderItem.deleteMany(),
    prisma.order.deleteMany(),
    prisma.customer.deleteMany(),
    prisma.exchangeRate.deleteMany(),
    prisma.factoryVisit.deleteMany(),
    prisma.catalogItem.deleteMany(),
    prisma.cacheEntry.deleteMany(),
    prisma.verification.deleteMany(),
    prisma.session.deleteMany(),
    prisma.account.deleteMany(),
    prisma.user.deleteMany(),
  ]);
  // Seperti RefreshDatabase Laravel: id mulai dari 1 lagi, jadi kode pesanan tes selalu JST-CN-0001 dst.
  for (const table of ["order_items", "orders", "customers"]) {
    await prisma.$executeRawUnsafe(`ALTER TABLE ${table} AUTO_INCREMENT = 1`);
  }
}

export async function createUser(
  overrides: { name?: string; email?: string; role?: "admin" | "tim"; isActive?: boolean; password?: string } = {},
) {
  counter += 1;
  const user = await prisma.user.create({
    data: {
      name: overrides.name ?? `Pengguna ${counter}`,
      email: overrides.email ?? `pengguna${counter}@jastip.test`,
      role: overrides.role ?? "tim",
      isActive: overrides.isActive ?? true,
      emailVerified: true,
    },
  });
  await prisma.account.create({
    data: {
      userId: user.id,
      accountId: String(user.id),
      providerId: "credential",
      password: await hashPassword(overrides.password ?? PASSWORD),
    },
  });
  return user;
}

type OrderAttrs = {
  kode?: string;
  tanggal?: string;
  statusBayar?: "BELUM_LUNAS" | "DP" | "LUNAS" | "DIBATALKAN" | "REFUNDED";
  statusKirim?:
    "PENDING_SOURCING" | "BARANG_DIAMANKAN" | "MASUK_KOPER" | "TIBA_DI_INDONESIA" | "KIRIM_KE_KURIR_LOKAL" | "SELESAI";
  nominalDp?: number | null;
  totalTagihan?: number;
  totalModalYuan?: number;
  kursSnapshot?: number;
  resiLokal?: string | null;
  catatan?: string | null;
  createdBy?: number | null;
  invoiceToken?: string | null;
  items?: {
    namaBarang: string;
    hargaYuan: number;
    qty: number;
    feePersen: number;
    ongkirIdr: number;
    hargaSatuanIdr: number;
    subtotalIdr: number;
  }[];
};

/** Dua barang contoh SPEC § 2.1: total Rp 556.000, modal ¥ 250,50, ongkir Rp 15.000, kurs 2000 → profit Rp 40.000. */
export const CONTOH_ITEMS = [
  {
    namaBarang: "Tas Kulit",
    hargaYuan: 100,
    qty: 2,
    feePersen: 10,
    ongkirIdr: 15000,
    hargaSatuanIdr: 220000,
    subtotalIdr: 455000,
  },
  {
    namaBarang: "Sepatu",
    hargaYuan: 50.5,
    qty: 1,
    feePersen: 0,
    ongkirIdr: 0,
    hargaSatuanIdr: 101000,
    subtotalIdr: 101000,
  },
];

let tokenCounter = 0;

/** Pesanan seperti makeOrder() di tes Laravel: kode JST-CN-{id}, pelanggan dicari/dibuat dari nomor WA. */
export async function makeOrder(
  attrs: OrderAttrs = {},
  customer: { nama?: string; whatsapp?: string; alamat?: string | null } = {},
) {
  const c = await prisma.customer.upsert({
    where: { whatsapp: customer.whatsapp ?? "6281234567890" },
    update: {},
    create: {
      nama: customer.nama ?? "Siti Aminah",
      whatsapp: customer.whatsapp ?? "6281234567890",
      alamat: customer.alamat === undefined ? "Medan" : customer.alamat,
    },
  });
  tokenCounter += 1;
  const order = await prisma.order.create({
    data: {
      kode: attrs.kode ?? `TMP-${randomBytes(8).toString("hex")}`,
      invoiceToken:
        attrs.invoiceToken === undefined ? `Tok${String(tokenCounter).padStart(37, "0")}` : attrs.invoiceToken,
      customerId: c.id,
      tanggal: new Date(`${attrs.tanggal ?? "2026-11-07"}T00:00:00Z`),
      kursSnapshot: attrs.kursSnapshot ?? 2000,
      totalModalYuan: attrs.totalModalYuan ?? 250.5,
      totalTagihan: attrs.totalTagihan ?? 556000,
      statusBayar: attrs.statusBayar ?? "BELUM_LUNAS",
      nominalDp: attrs.nominalDp ?? null,
      statusKirim: attrs.statusKirim ?? "PENDING_SOURCING",
      resiLokal: attrs.resiLokal ?? null,
      catatan: attrs.catatan ?? null,
      createdBy: attrs.createdBy ?? null,
      items: { create: attrs.items ?? CONTOH_ITEMS },
    },
  });
  if (!attrs.kode) {
    return prisma.order.update({
      where: { id: order.id },
      data: { kode: `JST-CN-${String(order.id).padStart(4, "0")}` },
    });
  }
  return order;
}

export async function passwordHashOf(userId: number) {
  const account = await prisma.account.findFirst({ where: { userId, providerId: "credential" } });
  return account?.password ?? null;
}
