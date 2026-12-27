import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as catalogActions from "@/app/(app)/catalog/actions";
import * as customerActions from "@/app/(app)/customers/actions";
import * as visitActions from "@/app/(app)/factory-visits/actions";
import * as hcRateActions from "@/app/(app)/hc-rate/actions";
import * as kursActions from "@/app/(app)/kurs/actions";
import * as orderActions from "@/app/(app)/orders/actions";
import * as profileActions from "@/app/(app)/profile/actions";
import * as userActions from "@/app/(app)/users/actions";
import { prisma } from "@/lib/db";
import { safeNextPath } from "@/lib/routes";
import { clientIp } from "@/lib/throttle";
import { createUser, makeOrder } from "../helpers/factories";
import { actingAs, asGuest, navigationOf } from "../helpers/session";

// Langkah 8: uji keamanan server action dan pembantu keamanan (SPEC § 4, § 6.2).

const APP_DIR = path.resolve("src/app");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

const actionFiles = walk(APP_DIR).filter((file) => /\.(ts|tsx)$/.test(file) && /^["']use server["']/m.test(readFileSync(file, "utf8")));

function exportedActions(file: string) {
  // Akhir baris CRLF (checkout Windows dengan core.autocrlf) disamakan dulu dengan LF.
  const source = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  return [...source.matchAll(/export async function (\w+)\s*\(/g)].map((match) => {
    const start = source.indexOf(match[0]);
    const bodyStart = source.indexOf("{\n", source.indexOf(")", start)) + 2;
    const firstStatement = source.slice(bodyStart).trimStart().split("\n")[0];
    return { name: match[1], firstStatement };
  });
}

// Semua server action yang ada. Action baru wajib ditambahkan di sini setelah login, role, dan validasinya ditinjau.
const EXPECTED_ACTIONS = {
  "(app)/catalog/actions.ts": ["createCatalogItem", "updateCatalogItem", "deleteCatalogItem"],
  "(app)/customers/actions.ts": ["updateCustomer", "archiveCustomer", "unarchiveCustomer", "deleteCustomer"],
  "(app)/factory-visits/actions.ts": ["createFactoryVisit", "updateFactoryVisit", "deleteFactoryVisit"],
  "(app)/hc-rate/actions.ts": ["saveHcRateAction"],
  "(app)/kurs/actions.ts": ["saveManualKurs"],
  "(app)/orders/actions.ts": [
    "createOrder",
    "updatePayment",
    "updateShipping",
    "getOrderForEdit",
    "updateOrder",
    "deleteOrder",
    "restoreOrder",
  ],
  "(app)/profile/actions.ts": ["updateProfile", "updatePassword"],
  "(app)/users/actions.ts": ["createUser", "updateUser"],
  "login/actions.ts": ["login"],
};
const ADMIN_ONLY = ["saveManualKurs", "saveHcRateAction", "createUser", "updateUser"];
/** Khusus admin lewat adminGuard(): menjawab 403 (dipanggil dari dialog), bukan halaman 403. */
const ADMIN_GUARDED = ["deleteOrder", "restoreOrder"];

describe("Daftar server action (langkah 8)", () => {
  it("tidak ada server action baru yang belum ditinjau, dan tidak ada 'use server' di dalam fungsi", () => {
    const found = Object.fromEntries(
      actionFiles.map((file) => [path.relative(APP_DIR, file).split(path.sep).join("/"), exportedActions(file).map((a) => a.name)]),
    );
    expect(found).toEqual(EXPECTED_ACTIONS);
    for (const file of walk(path.resolve("src"))) {
      if (!/\.(ts|tsx)$/.test(file)) continue;
      const source = readFileSync(file, "utf8");
      // "use server" hanya boleh di baris pertama file, bukan inline di komponen.
      expect(source.match(/["']use server["']/g)?.length ?? 0, file).toBeLessThanOrEqual(/^["']use server["']/.test(source) ? 1 : 0);
    }
  });

  it.each(
    actionFiles.flatMap((file) => exportedActions(file).map((action) => [action.name, action.firstStatement] as const)),
  )("%s memeriksa login (dan role) di baris pertama", (name, firstStatement) => {
    if (name === "login") return;
    const expected = ADMIN_ONLY.includes(name)
      ? /^(const \w+ = )?await requireAdmin\(\);$/
      : ADMIN_GUARDED.includes(name)
        ? /^const \w+ = await adminGuard\(\);$/
        : /^(const \w+ = )?await (requireUser|authStatus|guard)\(\);$/;
    expect(firstStatement).toMatch(expected);
  });

  it("guard() pesanan memakai authStatus() di baris pertama; adminGuard() juga memeriksa role admin", () => {
    const source = readFileSync(path.join(APP_DIR, "(app)/orders/actions.ts"), "utf8").replace(/\r\n/g, "\n");
    expect(source).toMatch(/async function guard\(\)[^{]*\{\n\s+const auth = await authStatus\(\);/);
    expect(source).toMatch(
      /async function adminGuard\(\)[^{]*\{\n\s+const auth = await authStatus\(\);[^]*?if \(auth\.user\.role !== "admin"\)/,
    );
    const customers = readFileSync(path.join(APP_DIR, "(app)/customers/actions.ts"), "utf8").replace(/\r\n/g, "\n");
    expect(customers).toMatch(/async function guard\(\)[^{]*\{\n\s+const auth = await authStatus\(\);/);
  });

  it("setiap file action memvalidasi input dengan skema Zod (safeParse)", () => {
    for (const file of actionFiles) {
      expect(readFileSync(file, "utf8"), file).toMatch(/\.safeParse\(|validateOrderPayload\(/);
    }
  });
});

/** Potret data yang bisa diubah action. Dipakai untuk memastikan permintaan yang ditolak tidak mengubah apa pun. */
async function snapshot() {
  return JSON.stringify(
    {
      users: await prisma.user.findMany({ orderBy: { id: "asc" } }),
      accounts: await prisma.account.findMany({ orderBy: { id: "asc" }, select: { userId: true, password: true } }),
      rates: await prisma.exchangeRate.findMany({ orderBy: { id: "asc" } }),
      hcRates: await prisma.hcRate.findMany({ orderBy: { id: "asc" } }),
      orders: await prisma.order.findMany({ orderBy: { id: "asc" }, include: { items: true } }),
      customers: await prisma.customer.findMany({ orderBy: { id: "asc" } }),
      catalog: await prisma.catalogItem.findMany({ orderBy: { id: "asc" } }),
      visits: await prisma.factoryVisit.findMany({ orderBy: { id: "asc" } }),
    },
    (_key, value) => (typeof value === "bigint" ? value.toString() : value),
  );
}

async function seed() {
  const admin = await createUser({ role: "admin", name: "Admin", email: "admin@jastip.test" });
  const tim = await createUser({ role: "tim", name: "Tim", email: "tim@jastip.test" });
  await prisma.exchangeRate.create({ data: { rate: 2000, source: "manual", fetchedAt: new Date() } });
  const order = await makeOrder({ statusBayar: "BELUM_LUNAS" });
  const deleted = await makeOrder({ statusBayar: "LUNAS" }, { nama: "Terhapus", whatsapp: "6281200000099" });
  await prisma.order.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });
  const lonely = await prisma.customer.create({ data: { nama: "Tanpa Pesanan", whatsapp: "6281200000098" } });
  const item = await prisma.catalogItem.create({ data: { kategori: "Tas", judul: "Tas Kanvas", hargaModalYuan: 30 } });
  const visit = await prisma.factoryVisit.create({
    data: { kategoriIndustri: "Tekstil", namaPabrik: "Pabrik A", statusNegosiasi: "PROSPEK", tanggalVisit: new Date("2026-11-01") },
  });
  return { admin, tim, order, deleted, lonely, item, visit };
}

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

/** Semua action selain login, dengan argumen yang sah (bila dipanggil admin, semuanya akan mengubah data). */
function attacks(ids: Awaited<ReturnType<typeof seed>>) {
  const account = { name: "Penyusup", email: "penyusup@jastip.test", role: "admin", password: "rahasia-penyusup", passwordConfirmation: "rahasia-penyusup" };
  return {
    saveManualKurs: () => kursActions.saveManualKurs({ rate: "9000" }),
    saveHcRateAction: () => hcRateActions.saveHcRateAction({ rate_per_kg: "99.000", effective_from: "2026-11-01" }),
    createUser: () => userActions.createUser(account),
    updateUser: () =>
      userActions.updateUser(ids.tim.id, { ...account, email: "tim@jastip.test", role: "admin", isActive: true, password: "", passwordConfirmation: "" }),
    updateProfile: () => profileActions.updateProfile({ name: "Diubah", email: "diubah@jastip.test" }),
    updatePassword: () =>
      profileActions.updatePassword({ currentPassword: "rahasia-uji-123", password: "baru-sekali-123", passwordConfirmation: "baru-sekali-123" }),
    createOrder: () =>
      orderActions.createOrder({
        kurs: 2000,
        tanggal: "2026-11-07",
        nama: "Penyusup",
        whatsapp: "081299990000",
        items: [{ nama_barang: "Tas", harga_yuan: 10, qty: 1, fee_persen: 0, ongkir_idr: 0 }],
      }),
    updatePayment: () => orderActions.updatePayment(String(ids.order.id), { status_bayar: "LUNAS" }),
    updateShipping: () => orderActions.updateShipping(String(ids.order.id), { status_kirim: "MASUK_KOPER", catatan: "x" }),
    getOrderForEdit: () => orderActions.getOrderForEdit(String(ids.order.id)),
    updateOrder: () =>
      orderActions.updateOrder(
        String(ids.order.id),
        {
          tanggal: "2026-11-08",
          nama: "Penyusup",
          whatsapp: "081299990000",
          items: [{ nama_barang: "Tas", harga_yuan: 99, qty: 9, fee_persen: 0, ongkir_idr: 0 }],
        },
        0,
      ),
    deleteOrder: () => orderActions.deleteOrder(String(ids.order.id), { konfirmasi: "JST-CN-0001" }),
    restoreOrder: () => orderActions.restoreOrder(String(ids.deleted.id)),
    updateCustomer: () =>
      customerActions.updateCustomer(String(ids.lonely.id), { nama: "Diubah", whatsapp: "081200000097" }),
    archiveCustomer: () => customerActions.archiveCustomer(String(ids.lonely.id)),
    unarchiveCustomer: () => customerActions.unarchiveCustomer(String(ids.lonely.id)),
    deleteCustomer: () => customerActions.deleteCustomer(String(ids.lonely.id)),
    createCatalogItem: () => catalogActions.createCatalogItem(form({ kategori: "Tas", judul: "Baru", harga_modal_yuan: "10" })),
    updateCatalogItem: () => catalogActions.updateCatalogItem(String(ids.item.id), form({ judul: "Diubah" })),
    deleteCatalogItem: () => catalogActions.deleteCatalogItem(String(ids.item.id)),
    createFactoryVisit: () =>
      visitActions.createFactoryVisit(
        form({ kategori_industri: "Tekstil", nama_pabrik: "Baru", status_negosiasi: "PROSPEK", tanggal_visit: "2026-11-01" }),
      ),
    updateFactoryVisit: () => visitActions.updateFactoryVisit(String(ids.visit.id), form({ nama_pabrik: "Diubah" })),
    deleteFactoryVisit: () => visitActions.deleteFactoryVisit(String(ids.visit.id)),
  } satisfies Record<string, () => Promise<unknown>>;
}

/** Hasil penolakan: navigasi (redirect/403) atau jawaban berstatus 401/403. */
async function rejection(run: () => Promise<unknown>) {
  let value: unknown;
  const navigation = await navigationOf(async () => {
    value = await run();
  });
  if (navigation) return navigation.kind === "redirect" ? `redirect:${navigation.url}` : navigation.kind;
  const status = (value as { status?: number } | undefined)?.status;
  return status === 401 || status === 403 ? `status:${status}` : `DITERIMA:${JSON.stringify(value)}`;
}

describe("Server action dipanggil langsung (langkah 8)", () => {
  it("tamu ditolak di semua action dan data tidak berubah", async () => {
    const ids = await seed();
    asGuest();
    const before = await snapshot();
    const results = Object.fromEntries(
      await Promise.all(Object.entries(attacks(ids)).map(async ([name, run]) => [name, await rejection(run)])),
    );
    for (const [name, result] of Object.entries(results)) {
      expect(result, name).toMatch(/^(redirect:\/login|status:401)/);
    }
    expect(await snapshot()).toBe(before);
  });

  it("tim ditolak 403 di action khusus admin (kurs manual, kelola pengguna) dan data tidak berubah", async () => {
    const ids = await seed();
    await actingAs(ids.tim);
    const all = attacks(ids);
    const before = await snapshot();
    for (const name of ADMIN_ONLY) {
      expect(await rejection(all[name as keyof typeof all]), name).toBe("forbidden");
    }
    // Hapus dan pulihkan pesanan (SPEC § 11.3): dijawab 403, pesanan tidak terhapus atau pulih.
    for (const name of ADMIN_GUARDED) {
      expect(await rejection(all[name as keyof typeof all]), name).toBe("status:403");
    }
    // Kode konfirmasi yang benar dan parameter role palsu tidak membantu.
    const order = await prisma.order.findUniqueOrThrow({ where: { id: ids.order.id }, select: { kode: true } });
    expect(
      await rejection(() => orderActions.deleteOrder(String(ids.order.id), { konfirmasi: order.kode, role: "admin" })),
    ).toBe("status:403");
    // Termasuk parameter tambahan dan target akun lain.
    expect(await rejection(() => userActions.updateUser(ids.admin.id, { name: "x", email: "admin@jastip.test", role: "tim", isActive: false, password: "", passwordConfirmation: "" }))).toBe("forbidden");
    expect(await rejection(() => kursActions.saveManualKurs({ rate: "9000", role: "admin", admin: 1 }))).toBe("forbidden");
    expect(await snapshot()).toBe(before);
  });

  it("akun nonaktif ditolak di semua action dan data tidak berubah", async () => {
    const ids = await seed();
    await actingAs(ids.tim);
    await prisma.user.update({ where: { id: ids.tim.id }, data: { isActive: false } });
    const before = await snapshot();
    for (const [name, run] of Object.entries(attacks(ids))) {
      expect(await rejection(run), name).toMatch(/^(redirect:\/login|status:40[13])/);
    }
    // Panggilan pertama menghapus sesinya (berikutnya dianggap tamu); data lain tidak berubah.
    const after = JSON.parse(await snapshot());
    expect(JSON.stringify({ ...after })).toBe(before);
  });
});

describe("Mass assignment (SPEC § 4.3, § 6.2 no. 14)", () => {
  it("tim tidak bisa mengubah role, status, atau id lewat Profil", async () => {
    const { tim } = await seed();
    await actingAs(tim);
    const result = await profileActions.updateProfile({
      name: "Tim",
      email: "tim@jastip.test",
      role: "admin",
      isActive: false,
      is_active: 0,
      id: 1,
      emailVerified: false,
      createdAt: "2000-01-01",
    });
    expect(result).toEqual({ ok: true });
    const after = await prisma.user.findUniqueOrThrow({ where: { id: tim.id } });
    expect(after).toMatchObject({ role: "tim", isActive: true, emailVerified: true });
    expect(after.createdAt.getFullYear()).not.toBe(2000);
    expect(await prisma.user.count({ where: { role: "admin" } })).toBe(1);
  });

  it("popup Bayar/Kirim hanya membaca kolomnya sendiri: total, kurs, pembuat, dan kode tidak bisa ditimpa", async () => {
    const { tim, order } = await seed();
    await actingAs(tim);
    const extra = {
      total_tagihan: "1",
      totalTagihan: "1",
      kurs_snapshot: "1",
      created_by: tim.id,
      kode: "PALSU",
      invoice_token: "palsu",
      status_kirim: "SELESAI",
    };
    expect(await orderActions.updatePayment(String(order.id), { status_bayar: "LUNAS", ...extra } as never)).toMatchObject({
      status: 200,
    });
    expect(await orderActions.updateShipping(String(order.id), { ...extra, status_bayar: "BELUM_LUNAS", status_kirim: "MASUK_KOPER" } as never)).toMatchObject({
      status: 200,
    });
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after).toMatchObject({
      kode: order.kode,
      invoiceToken: order.invoiceToken,
      createdBy: null,
      statusBayar: "LUNAS",
      statusKirim: "MASUK_KOPER",
    });
    expect(after.totalTagihan.toString()).toBe(order.totalTagihan.toString());
    expect(after.kursSnapshot.toString()).toBe(order.kursSnapshot.toString());
  });

  it("Buat Pesanan mengabaikan kode, token, pembuat, status, kurs snapshot, dan total kiriman browser", async () => {
    const { tim } = await seed();
    await actingAs(tim);
    const result = await orderActions.createOrder({
      kurs: 2000,
      tanggal: "2026-11-07",
      nama: "Rina",
      whatsapp: "081277770000",
      items: [{ nama_barang: "Tas", harga_yuan: 10, qty: 1, fee_persen: 0, ongkir_idr: 0 }],
      kode: "PALSU",
      invoice_token: "palsu",
      created_by: 999,
      status_bayar: "LUNAS",
      kurs_snapshot: 1,
      total_tagihan: 1,
      profit: 999999,
    });
    expect(result.status).toBe(201);
    const order = await prisma.order.findFirstOrThrow({ where: { customer: { whatsapp: "6281277770000" } } });
    expect(order).toMatchObject({ createdBy: tim.id, statusBayar: "BELUM_LUNAS" });
    expect(order.kode).toMatch(/^JST-CN-\d{4,}$/);
    expect(order.invoiceToken).not.toBe("palsu");
    expect(order.totalTagihan.toNumber()).toBe(20000);
    expect(order.kursSnapshot.toNumber()).toBe(2000);
    expect(JSON.stringify(result).toLowerCase()).not.toMatch(/profit|laba/);
  });
});

describe("Argumen action yang dimodifikasi", () => {
  it("id bukan angka (objek, teks SQL, NaN) dijawab 404, bukan error server", async () => {
    const { admin, tim, order } = await seed();
    await actingAs(tim);
    const weird = [{ toString: 1 }, "1 OR 1=1", "../1", -1, 1.5, Number.NaN, null, [order.id.toString()]];
    for (const [i, id] of weird.entries()) {
      expect(await orderActions.updatePayment(id as never, { status_bayar: "LUNAS" }), `id ke-${i}`).toEqual({
        status: 404,
        message: "Not Found",
      });
      expect(await orderActions.updateShipping(id as never, { status_kirim: "MASUK_KOPER" })).toMatchObject({ status: 404 });
      expect(await navigationOf(() => catalogActions.deleteCatalogItem(id as never))).toMatchObject({ kind: "notFound" });
      expect(await navigationOf(() => visitActions.deleteFactoryVisit(id as never))).toMatchObject({ kind: "notFound" });
    }
    await actingAs(admin);
    for (const [i, id] of weird.entries()) {
      expect(
        await navigationOf(() =>
          userActions.updateUser(id as never, { name: "x", email: "x@jastip.test", role: "tim", isActive: true, password: "", passwordConfirmation: "" }),
        ),
        `id ke-${i}`,
      ).toMatchObject({ kind: "notFound" });
    }
  });

  it("input yang bukan objek ditolak validasi Zod dengan pesan biasa", async () => {
    const { tim, order } = await seed();
    await actingAs(tim);
    for (const input of [null, "LUNAS", 42, ["LUNAS"]]) {
      expect(await orderActions.updatePayment(String(order.id), input as never)).toMatchObject({
        status: 422,
        message: "Status bayar wajib diisi.",
      });
      expect(await orderActions.updateShipping(String(order.id), input as never)).toMatchObject({
        status: 422,
        message: "Status kirim wajib diisi.",
      });
      expect(await profileActions.updateProfile(input)).toMatchObject({ ok: false });
      expect(await orderActions.createOrder(input)).toMatchObject({ status: 422 });
    }
  });
});

describe("Pembantu keamanan", () => {
  it.each([
    ["//evil.example", "/dashboard"],
    ["/\\evil.example", "/dashboard"],
    ["/\t/evil.example", "/dashboard"],
    ["/\n/evil.example", "/dashboard"],
    ["/\r\n/evil.example", "/dashboard"],
    ["\t//evil.example", "/dashboard"],
    ["https://evil.example", "/dashboard"],
    ["http:evil.example", "/dashboard"],
    ["javascript:alert(1)", "/dashboard"],
    ["evil.example", "/dashboard"],
    ["/login?next=//evil.example", "/dashboard"],
    ["/", "/dashboard"],
    ["", "/dashboard"],
    ["/%2F/evil.example", "/%2F/evil.example"],
    ["/%09/evil.example", "/%09/evil.example"],
    ["/orders?status_bayar=DP", "/orders?status_bayar=DP"],
    ["/orders/12", "/orders/12"],
    ["/logins", "/logins"],
  ])("tujuan setelah login %j → %s", (value, expected) => {
    expect(safeNextPath(value)).toBe(expected);
  });

  it("IP klien hanya dari X-Forwarded-For yang ditulis server.mjs; X-Real-IP kiriman klien tidak dibaca", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "100.64.0.5" }))).toBe("100.64.0.5");
    expect(clientIp(new Headers({ "x-real-ip": "9.9.9.9" }))).toBe("lokal");
  });

  it("server.mjs membuang header penerusan kiriman klien dan mengisi X-Forwarded-For dari soket", () => {
    const source = readFileSync(path.resolve("server.mjs"), "utf8");
    for (const header of ["x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "x-real-ip", "forwarded"]) {
      expect(source).toContain(`"${header}"`);
    }
    expect(source).toMatch(/req\.headers\["x-forwarded-for"\] = \(req\.socket\.remoteAddress/);
    const pkg = JSON.parse(readFileSync(path.resolve("package.json"), "utf8"));
    expect(pkg.scripts.start).toBe("node server.mjs");
  });
});
