import { readFileSync } from "node:fs";
import path from "node:path";
import { type APIRequestContext, expect, test } from "@playwright/test";
import { prisma } from "../../src/lib/db";
import { makeOrder } from "../helpers/factories";
import { PASSWORD, loginAs, seedAccounts } from "./helpers";

// Langkah 8: uji keamanan lewat HTTP sungguhan ke server produksi (server.mjs), sebagai tamu, tim, dan admin.

const BASE = "http://127.0.0.1:3100";

type ActionEntry = { exportedName: string; filename: string };
/** Id server action dari build. Nama action → id. */
function actionIds() {
  const manifest = JSON.parse(readFileSync(path.resolve(".next/server/server-reference-manifest.json"), "utf8")) as {
    node: Record<string, ActionEntry>;
  };
  return Object.fromEntries(Object.entries(manifest.node).map(([id, entry]) => [entry.exportedName, id]));
}

/** Memanggil server action langsung, seperti permintaan yang dibuat sendiri oleh penyerang. */
async function callAction(api: APIRequestContext, pagePath: string, id: string, args: unknown[]) {
  const response = await api.post(pagePath, {
    headers: {
      "next-action": id,
      accept: "text/x-component",
      "content-type": "text/plain;charset=UTF-8",
      origin: BASE,
    },
    data: JSON.stringify(args),
    maxRedirects: 0,
  });
  return { status: response.status(), body: await response.text(), redirect: response.headers()["x-action-redirect"] ?? "" };
}

async function snapshot() {
  return JSON.stringify(
    {
      users: await prisma.user.findMany({ orderBy: { id: "asc" } }),
      rates: await prisma.exchangeRate.findMany({ orderBy: { id: "asc" } }),
      hcRates: await prisma.hcRate.findMany({ orderBy: { id: "asc" } }),
      orders: await prisma.order.findMany({ orderBy: { id: "asc" }, include: { items: true } }),
      customers: await prisma.customer.findMany({ orderBy: { id: "asc" } }),
      catalog: await prisma.catalogItem.count(),
      visits: await prisma.factoryVisit.count(),
    },
    (_key, value) => (typeof value === "bigint" ? value.toString() : value),
  );
}

let ids: Awaited<ReturnType<typeof seedAccounts>>;

test.beforeEach(async () => {
  ids = await seedAccounts();
  await prisma.exchangeRate.create({ data: { rate: 2000, source: "manual", fetchedAt: new Date() } });
  await makeOrder({ statusBayar: "BELUM_LUNAS" });
});

test.describe("Server action dipanggil langsung (langkah 8)", () => {
  const account = {
    name: "Penyusup",
    email: "penyusup@jastip.test",
    role: "admin",
    password: "rahasia-penyusup",
    passwordConfirmation: "rahasia-penyusup",
  };

  test("manifest build hanya berisi action yang sudah ditinjau", () => {
    expect(Object.keys(actionIds()).sort()).toEqual(
      [
        "createCatalogItem",
        "createFactoryVisit",
        "createOrder",
        "createUser",
        "deleteCatalogItem",
        "deleteFactoryVisit",
        "login",
        "saveHcRateAction",
        "saveManualKurs",
        "updateCatalogItem",
        "updateFactoryVisit",
        "updatePassword",
        "updatePayment",
        "updateProfile",
        "updateShipping",
        "updateUser",
        // Fitur baru setelah port (SPEC § 11)
        "getOrderForEdit",
        "updateOrder",
        "deleteOrder",
        "restoreOrder",
        "updateCustomer",
        "archiveCustomer",
        "unarchiveCustomer",
        "deleteCustomer",
      ].sort(),
    );
  });

  test("tamu: setiap action selain login ditolak dan data tidak berubah", async ({ request }) => {
    const action = actionIds();
    const order = await prisma.order.findFirstOrThrow();
    const before = await snapshot();
    const calls: [string, string, unknown[]][] = [
      ["saveHcRateAction", "/dashboard", [{ rate_per_kg: "99.000", effective_from: "2026-11-01" }]],
      ["saveManualKurs", "/dashboard", [{ rate: "9000" }]],
      ["createUser", "/users/create", [account]],
      ["updateUser", "/users/1/edit", [ids.tim.id, { ...account, email: "tim@jastip.test", isActive: true }]],
      ["updateProfile", "/profile", [{ name: "x", email: "x@jastip.test" }]],
      ["updatePassword", "/profile", [{ currentPassword: PASSWORD, password: "baru-baru-123", passwordConfirmation: "baru-baru-123" }]],
      ["updatePayment", "/orders", [String(order.id), { status_bayar: "LUNAS" }]],
      ["updateShipping", "/orders", [String(order.id), { status_kirim: "MASUK_KOPER" }]],
      ["deleteCatalogItem", "/catalog", ["1"]],
      ["deleteFactoryVisit", "/factory-visits", ["1"]],
      ["getOrderForEdit", "/orders", [String(order.id)]],
      ["updateOrder", "/orders", [String(order.id), { tanggal: "2026-11-08", nama: "X", whatsapp: "081299990000", items: [] }, 0]],
      ["deleteOrder", "/orders", [String(order.id), { konfirmasi: order.kode }]],
      ["restoreOrder", "/orders", [String(order.id)]],
      ["updateCustomer", "/customers", [String(order.customerId), { nama: "X", whatsapp: "081299990000" }]],
      ["archiveCustomer", "/customers", [String(order.customerId)]],
      ["deleteCustomer", "/customers", [String(order.customerId)]],
      [
        "createOrder",
        "/dashboard",
        [{ kurs: 2000, tanggal: "2026-11-07", nama: "X", whatsapp: "081299990000", items: [{ nama_barang: "Tas", harga_yuan: 1, qty: 1, fee_persen: 0 }] }],
      ],
    ];
    for (const [name, pagePath, args] of calls) {
      const result = await callAction(request, pagePath, action[name], args);
      const rejected = result.redirect.startsWith("/login") || /"status":401/.test(result.body) || result.status === 307;
      expect(rejected, `${name}: ${result.status} ${result.redirect} ${result.body.slice(0, 200)}`).toBe(true);
    }
    expect(await snapshot()).toBe(before);
  });

  test("tim: kurs manual dan kelola pengguna ditolak 403 walau dipanggil dari halaman mana pun; data tidak berubah", async ({
    page,
  }) => {
    await loginAs(page, "tim@jastip.test");
    const action = actionIds();
    const before = await snapshot();
    const calls: [string, string, unknown[]][] = [
      ["saveHcRateAction", "/dashboard", [{ rate_per_kg: "99.000", effective_from: "2026-11-01" }]],
      ["saveManualKurs", "/dashboard", [{ rate: "9000" }]],
      ["saveManualKurs", "/orders", [{ rate: "9000", role: "admin" }]],
      ["createUser", "/users/create", [account]],
      ["createUser", "/dashboard", [account]],
      ["updateUser", "/users/1/edit", [ids.tim.id, { ...account, email: "tim@jastip.test", isActive: true, password: "", passwordConfirmation: "" }]],
      ["updateUser", "/profile", [ids.admin.id, { name: "x", email: "admin@jastip.test", role: "tim", isActive: false, password: "", passwordConfirmation: "" }]],
    ];
    for (const [name, pagePath, args] of calls) {
      const result = await callAction(page.request, pagePath, action[name], args);
      const forbidden = result.status === 403 || result.body.includes("NEXT_HTTP_ERROR_FALLBACK;403");
      expect(forbidden, `${name} dari ${pagePath}: ${result.status} ${result.body.slice(0, 200)}`).toBe(true);
      expect(result.body.toLowerCase()).not.toMatch(/profit|laba/);
    }
    expect(await snapshot()).toBe(before);
  });

  test("tim: hapus dan pulihkan pesanan ditolak 403 lewat HTTP; data tidak berubah (SPEC § 11.3)", async ({ page }) => {
    const order = await prisma.order.findFirstOrThrow();
    const deleted = await makeOrder({ statusBayar: "LUNAS" }, { nama: "Terhapus", whatsapp: "6281200000099" });
    await prisma.order.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });
    await loginAs(page, "tim@jastip.test");
    const action = actionIds();
    const before = await snapshot();
    const calls: [string, string, unknown[]][] = [
      ["deleteOrder", "/orders", [String(order.id), { konfirmasi: order.kode }]],
      ["deleteOrder", `/orders/${order.id}`, [String(order.id), { konfirmasi: order.kode, role: "admin" }]],
      ["restoreOrder", "/orders", [String(deleted.id)]],
      ["restoreOrder", "/orders/terhapus", [String(deleted.id)]],
    ];
    for (const [name, pagePath, args] of calls) {
      const result = await callAction(page.request, pagePath, action[name], args);
      expect(result.body, `${name} dari ${pagePath}`).toMatch(/"status":403/);
    }
    // Edit dari tim boleh, tetapi jawabannya tanpa profit.
    const edit = await callAction(page.request, "/orders", action.getOrderForEdit, [String(order.id)]);
    expect(edit.body).toMatch(/"status":200/);
    expect(edit.body.toLowerCase()).not.toMatch(/profit|laba|invoice_token/);
    expect(await snapshot()).toBe(before);
  });

  test("tim: mass assignment lewat Profil dan popup Bayar tidak mengubah role, status, total, atau pembuat", async ({ page }) => {
    await loginAs(page, "tim@jastip.test");
    const action = actionIds();
    const order = await prisma.order.findFirstOrThrow();

    const profile = await callAction(page.request, "/profile", action.updateProfile, [
      { name: "Tim Jastip", email: "tim@jastip.test", role: "admin", isActive: false, id: ids.admin.id, emailVerified: false },
    ]);
    expect(profile.body).toContain('{"ok":true}');
    expect(await prisma.user.findUniqueOrThrow({ where: { id: ids.tim.id } })).toMatchObject({ role: "tim", isActive: true });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: ids.admin.id } })).toMatchObject({ role: "admin", isActive: true });

    const pay = await callAction(page.request, "/orders", action.updatePayment, [
      String(order.id),
      { status_bayar: "LUNAS", total_tagihan: "1", kurs_snapshot: "1", created_by: ids.tim.id, kode: "PALSU" },
    ]);
    expect(pay.body).toContain('"status":200');
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(after).toMatchObject({ statusBayar: "LUNAS", kode: order.kode, createdBy: null });
    expect(after.totalTagihan.toString()).toBe(order.totalTagihan.toString());
    expect(after.kursSnapshot.toString()).toBe(order.kursSnapshot.toString());

    // Id berbentuk aneh dijawab 404, bukan 500.
    const weird = await callAction(page.request, "/orders", action.updatePayment, [{ toString: 1 }, { status_bayar: "LUNAS" }]);
    expect(weird.body).toContain('"status":404');
  });

  test("permintaan action dari situs lain (Origin asing) ditolak tanpa detail error", async ({ request }) => {
    const before = await snapshot();
    const response = await request.post("/login", {
      headers: { "next-action": actionIds().login, "content-type": "text/plain;charset=UTF-8", origin: "http://evil.example" },
      data: JSON.stringify([{ email: "admin@jastip.test", password: PASSWORD, remember: false, next: "" }]),
      maxRedirects: 0,
    });
    expect(response.status()).toBe(500);
    expect(response.headers()["set-cookie"] ?? "").not.toContain("session_token");
    const body = await response.text();
    expect(body).not.toMatch(/Invalid Server Actions|at \w+ \(|node_modules|[A-Z]:\\|evil\.example/);
    expect(await snapshot()).toBe(before);
  });
});

test.describe("URL langsung dan parameter palsu (SPEC § 4.2)", () => {
  test("tim: halaman dan ekspor admin 403 dengan parameter apa pun; ?role=admin tidak memunculkan profit", async ({ page }) => {
    await loginAs(page, "tim@jastip.test");
    for (const url of [
      "/users?role=admin",
      "/users/create?admin=1",
      `/users/${ids.tim.id}/edit?role=admin&is_admin=true`,
      "/export/rekap-keuangan?role=admin&admin=1",
    ]) {
      const response = await page.request.get(url, { maxRedirects: 0 });
      expect(response.status(), url).toBe(403);
      expect(await response.text(), url).toContain("Anda tidak memiliki akses ke halaman ini.");
    }
    for (const url of ["/dashboard?role=admin&admin=1", "/orders/1?role=admin", "/orders?role=admin&is_admin=1"]) {
      for (const headers of [{}, { rsc: "1" }] as Record<string, string>[]) {
        const body = (await (await page.request.get(url, { headers })).text()).toLowerCase();
        expect(body, `${url} ${JSON.stringify(headers)}`).not.toMatch(/profit|laba|rekap-keuangan/);
      }
    }
  });

  test("tamu: header internal Next.js (x-middleware-subrequest) dan parameter palsu tidak melewati login", async ({ request }) => {
    for (const url of ["/dashboard", "/users", "/export/rekap-keuangan", "/dashboard?role=admin"]) {
      const response = await request.get(url, {
        maxRedirects: 0,
        headers: {
          "x-middleware-subrequest": "src/proxy:src/proxy:src/proxy:src/proxy:src/proxy",
          "x-jc-path": "//evil.example",
          "x-forwarded-host": "evil.example",
        },
      });
      expect(response.status(), url).toBe(307);
      expect(response.headers().location, url).toMatch(/^\/login/);
    }
  });

  test("Better Auth API tidak terbuka (daftar, ubah akun, sesi)", async ({ request }) => {
    for (const url of ["/api/auth/sign-up/email", "/api/auth/update-user", "/api/auth/change-email", "/api/auth/sign-in/email"]) {
      const response = await request.post(url, { data: { email: "x@jastip.test", password: "abcdefgh12", name: "x", role: "admin" } });
      expect(response.status(), url).toBe(404);
    }
    expect((await request.get("/api/auth/get-session")).status()).toBe(404);
    expect(await prisma.user.count()).toBe(2);
  });
});

test.describe("Login dan pengalihan (SPEC § 3.6)", () => {
  test("pesan sama untuk email tidak terdaftar dan password salah", async ({ request }) => {
    const login = actionIds().login;
    const unknown = await callAction(request, "/login", login, [{ email: "hantu@jastip.test", password: "salah-1234", remember: false, next: "" }]);
    const wrong = await callAction(request, "/login", login, [{ email: "admin@jastip.test", password: "salah-1234", remember: false, next: "" }]);
    expect(unknown.body).toContain('"email":"Email atau password salah."');
    expect(wrong.body).toContain('"email":"Email atau password salah."');
    expect(unknown.body.split("\n")[1]).toBe(wrong.body.split("\n")[1]);
  });

  test("batas 5 percobaan tidak bisa dilewati dengan X-Forwarded-For / X-Real-IP palsu", async ({ request }) => {
    const login = actionIds().login;
    const messages: string[] = [];
    for (let i = 0; i < 7; i++) {
      const response = await request.post("/login", {
        headers: {
          "next-action": login,
          "content-type": "text/plain;charset=UTF-8",
          origin: BASE,
          "x-forwarded-for": `203.0.113.${i}`,
          "x-real-ip": `198.51.100.${i}`,
        },
        data: JSON.stringify([{ email: "tim@jastip.test", password: "salah-1234", remember: false, next: "" }]),
      });
      messages.push((await response.text()).split("\n")[1] ?? "");
    }
    expect(messages.slice(0, 5).every((m) => m.includes("Email atau password salah."))).toBe(true);
    expect(messages[5]).toContain("Terlalu banyak percobaan masuk.");
    expect(messages[6]).toContain("Terlalu banyak percobaan masuk.");
    // Password benar pun ditolak selama terkunci.
    const locked = await callAction(request, "/login", login, [{ email: "tim@jastip.test", password: PASSWORD, remember: false, next: "" }]);
    expect(locked.body).toContain("Terlalu banyak percobaan masuk.");
  });

  test("tujuan setelah login hanya alamat internal", async ({ playwright }) => {
    const login = actionIds().login;
    const cases: [string, string][] = [
      ["//evil.example", "/dashboard"],
      ["/\\evil.example", "/dashboard"],
      ["/\t/evil.example", "/dashboard"],
      ["/\n/evil.example", "/dashboard"],
      ["https://evil.example", "/dashboard"],
      ["javascript:alert(1)", "/dashboard"],
      ["/login?next=//evil.example", "/dashboard"],
      ["/orders?status_bayar=DP", "/orders?status_bayar=DP"],
    ];
    for (const [next, expected] of cases) {
      const api = await playwright.request.newContext({ baseURL: BASE });
      const result = await callAction(api, "/login", login, [{ email: "admin@jastip.test", password: PASSWORD, remember: false, next }]);
      expect(result.redirect.split(";")[0], JSON.stringify(next)).toBe(expected);
      await api.dispose();
    }
  });

  test("keluar dan /login saat sudah masuk memakai Location relatif (tetap di host yang dibuka, mis. Tailscale)", async ({
    page,
  }) => {
    await loginAs(page, "tim@jastip.test");
    const again = await page.request.get("/login", { maxRedirects: 0, headers: { host: "laptop-kantor:8000" } });
    expect(again.status()).toBe(307);
    expect(["/dashboard", "http://laptop-kantor:8000/dashboard"]).toContain(again.headers().location);
    const out = await page.request.post("/logout", { maxRedirects: 0 });
    expect(out.status()).toBe(303);
    expect(out.headers().location).toBe("/");
  });
});

test.describe("File dan path traversal (SPEC § 9.9)", () => {
  test("file proyek tidak bisa dibuka lewat URL", async ({ request }) => {
    for (const url of [
      "/.env",
      "/.env.example",
      "/.git/config",
      "/.git/HEAD",
      "/prisma/schema.prisma",
      "/package.json",
      "/next.config.ts",
      "/server.mjs",
      "/src/lib/auth.ts",
      "/storage/uploads",
      "/storage/test-uploads/e2e",
      "/.next/BUILD_ID",
      "/_next/../.env",
      "/_next/static/..%2f..%2f.env",
      "/.next/server/server-reference-manifest.json",
    ]) {
      const response = await request.get(url, { maxRedirects: 0 });
      expect([404, 307], url).toContain(response.status());
      if (response.status() === 307) expect(response.headers().location, url).toMatch(/^\/login/);
      expect(await response.text(), url).not.toMatch(/DATABASE_URL|\[core\]|datasource db|"scripts"/);
    }
  });

  test("foto: tamu dialihkan ke login; path traversal 404 untuk pengguna yang login", async ({ page, request }) => {
    const guest = await request.get("/storage/katalog/foto.jpg", { maxRedirects: 0 });
    expect(guest.status()).toBe(307);
    expect(guest.headers().location).toMatch(/^\/login/);

    await loginAs(page, "tim@jastip.test");
    for (const url of [
      "/storage/katalog/..%2F..%2F..%2F.env",
      "/storage/katalog/%2e%2e%2f%2e%2e%2f.env",
      "/storage/%2e%2e/.env",
      "/storage/..%2F.env/x",
      "/storage/katalog/..%5C..%5C.env",
      "/storage/katalog/foto.jpg%00.png",
      "/storage/katalog/.env",
      "/storage/pabrik/..%2f..%2f..%2fpackage.json",
    ]) {
      const response = await page.request.get(url, { maxRedirects: 0 });
      expect(response.status(), url).toBe(404);
      expect(await response.text(), url).not.toMatch(/DATABASE_URL|"scripts"/);
    }
  });
});

test.describe("Invoice publik (SPEC § 2.10)", () => {
  test("token acak dan ditebak: 404 yang sama persis", async ({ request }) => {
    const bodies = new Set<string>();
    for (const token of ["a".repeat(40), "1", "Tok0000000000000000000000000000000000002", "..%2Forders%2F1", "%27%20OR%201%3D1"]) {
      const response = await request.get(`/invoice/${token}`);
      expect(response.status(), token).toBe(404);
      const html = await response.text();
      expect(html, token).toContain("Halaman Tidak Ditemukan");
      expect(html.toLowerCase(), token).not.toMatch(/profit|modal|jst-cn-|siti/);
      // Isi <script> (payload RSC) memuat segmen URL yang diminta dan urutan streaming yang bergantung waktu;
      // halaman yang terlihat harus identik untuk setiap tebakan.
      bodies.add(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, ""));
    }
    expect(bodies.size).toBe(1);
  });

  test("batas 60 per menit per IP tidak bisa dilewati dengan X-Forwarded-For palsu", async ({ request }) => {
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) {
      statuses.push((await request.get(`/invoice/${"z".repeat(40)}`, { headers: { "x-forwarded-for": `203.0.113.${i}` } })).status());
    }
    expect(statuses.slice(0, 60).every((s) => s === 404)).toBe(true);
    expect(statuses[60]).toBe(429);
  });
});

test.describe("Produksi: header keamanan, cookie, halaman error", () => {
  test("header keamanan di halaman, route handler, 403, 404, dan invoice; tanpa X-Powered-By", async ({ page, request }) => {
    const check = (headers: Record<string, string>, url: string) => {
      expect(headers["x-content-type-options"], url).toBe("nosniff");
      expect(headers["x-frame-options"], url).toBe("DENY");
      expect(headers["content-security-policy"], url).toContain("frame-ancestors 'none'");
      expect(headers["referrer-policy"], url).toBeTruthy();
      expect(headers["x-powered-by"], url).toBeUndefined();
    };
    for (const url of ["/login", "/tidak-ada", "/customers/search?q=", "/dashboard"]) {
      check((await request.get(url, { maxRedirects: 0 })).headers(), url);
    }
    const invoice = (await request.get(`/invoice/${"x".repeat(40)}`)).headers();
    check(invoice, "/invoice");
    expect(invoice["referrer-policy"]).toBe("no-referrer");

    await loginAs(page, "tim@jastip.test");
    for (const url of ["/dashboard", "/users", "/export/rekap-keuangan", "/export/pesanan"]) {
      check((await page.request.get(url)).headers(), url);
    }
  });

  test("cookie sesi HttpOnly dan SameSite=Lax, tidak terbaca JavaScript", async ({ page, context }) => {
    await loginAs(page, "tim@jastip.test");
    const session = (await context.cookies()).find((cookie) => cookie.name.includes("session_token"));
    expect(session).toMatchObject({ httpOnly: true, sameSite: "Lax" });
    expect(await page.evaluate(() => document.cookie)).not.toContain("session_token");
  });

  test("error server hanya memberi kode digest: tanpa stack trace, path, atau pesan asli", async ({ request }) => {
    const login = actionIds().login;
    for (const [type, data] of [
      ["text/plain;charset=UTF-8", '[{"email":'],
      ["multipart/form-data; boundary=x", "zzz"],
    ]) {
      const response = await request.post("/login", {
        headers: { "next-action": login, "content-type": type, origin: BASE },
        data,
      });
      expect(response.status()).toBe(500);
      const body = await response.text();
      expect(body).toMatch(/"digest":"\d+"/);
      expect(body).not.toMatch(/SyntaxError|JSON|Unexpected|at \w+|node_modules|[A-Z]:\\|laragon|\.ts\b/);
    }
  });
});
