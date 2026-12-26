import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_ROUTES, PUBLIC_ROUTES } from "@/lib/routes";

const APP_DIR = path.resolve("src/app");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

// "src/app/(app)/users/[id]/edit/page.tsx" → "/users/[id]/edit"
function routeOf(file: string) {
  const segments = path
    .relative(APP_DIR, path.dirname(file))
    .split(path.sep)
    .filter((segment) => segment && !segment.startsWith("("));
  return `/${segments.join("/")}`;
}

const pages = walk(APP_DIR).filter((file) => path.basename(file) === "page.tsx");
const handlers = walk(APP_DIR).filter((file) => path.basename(file) === "route.ts");

describe("Penjaga route otomatis (SPEC § 4.2, § 6.2)", () => {
  it.each(pages.map((file) => [routeOf(file), file]))("halaman %s memeriksa login di server", (route, file) => {
    if ((PUBLIC_ROUTES as readonly string[]).includes(route)) return;
    const source = readFileSync(file, "utf8");
    expect(source, `${route} harus memanggil requireUser() atau requireAdmin()`).toMatch(/require(User|Admin)\(\)/);
  });

  it.each(pages.map((file) => [routeOf(file), file]))("halaman admin %s memakai requireAdmin()", (route, file) => {
    if (!(ADMIN_ROUTES as readonly string[]).includes(route)) return;
    expect(readFileSync(file, "utf8")).toMatch(/requireAdmin\(\)/);
  });

  it("daftar route admin tidak berubah diam-diam", () => {
    const usersPages = pages.map(routeOf).filter((route) => route.startsWith("/users"));
    expect([...ADMIN_ROUTES].sort()).toEqual(usersPages.sort());
    expect(ADMIN_ROUTES).toEqual(["/users", "/users/create", "/users/[id]/edit"]);
  });

  it.each(["(app)/users/actions.ts", "(app)/kurs/actions.ts"])(
    "server action khusus admin di %s selalu memanggil requireAdmin()",
    (file) => {
      const actions = readFileSync(path.join(APP_DIR, file), "utf8");
      const exported = [...actions.matchAll(/export async function (\w+)/g)].map((match) => match[1]);
      expect(exported.length).toBeGreaterThan(0);
      for (const name of exported) {
        const body = actions.slice(actions.indexOf(`export async function ${name}`));
        expect(body.slice(0, body.indexOf("\n}")), name).toMatch(/await requireAdmin\(\)/);
      }
    },
  );

  it("route handler terdaftar dan sudah ditinjau", () => {
    // Tambah ke daftar ini hanya setelah handler baru memeriksa login/role sendiri.
    expect(handlers.map(routeOf).sort()).toEqual([
      "/catalog/search",
      "/customers/search",
      "/export/kunjungan-pabrik",
      "/export/pelanggan",
      "/export/pesanan",
      "/export/rekap-keuangan",
      "/logout",
      "/storage/[folder]/[file]",
    ]);
  });

  it("ekspor rekap keuangan (memuat profit) khusus admin: login dan role diperiksa sebelum hal lain", () => {
    const source = readFileSync(path.join(APP_DIR, "(app)/export/rekap-keuangan/route.ts"), "utf8");
    const lines = source.slice(source.indexOf("export async function GET")).split("\n");
    expect(lines[1].trim()).toBe("const user = await requireUser();");
    expect(lines[2].trim()).toBe('if (user.role !== "admin") return forbiddenResponse();');
  });

  it.each(handlers.filter((file) => routeOf(file) !== "/logout").map((file) => [routeOf(file), file]))(
    "route handler %s memeriksa login di server",
    (route, file) => {
      expect(readFileSync(file, "utf8"), route).toMatch(/await (authStatus|requireUser|requireAdmin)\(\)/);
    },
  );

  it("server action pesanan selalu memeriksa login lebih dulu", () => {
    const actions = readFileSync(path.join(APP_DIR, "(app)/orders/actions.ts"), "utf8");
    const exported = [...actions.matchAll(/export async function (\w+)/g)].map((match) => match[1]);
    expect(exported).toEqual([
      "createOrder",
      "updatePayment",
      "updateShipping",
      "getOrderForEdit",
      "updateOrder",
      "deleteOrder",
      "restoreOrder",
    ]);
    for (const name of exported) {
      const body = actions.slice(actions.indexOf(`export async function ${name}`));
      // createOrder memanggil authStatus() langsung; yang lain lewat guard()/adminGuard() yang memanggilnya.
      expect(body.slice(0, body.indexOf("\n}")), name).toMatch(/await (authStatus|guard|adminGuard)\(\)/);
    }
    expect(actions).toMatch(/async function guard\(\)[^]*?await authStatus\(\)/);
    expect(actions).toMatch(/async function adminGuard\(\)[^]*?await authStatus\(\)[^]*?role !== "admin"/);
  });

  it.each([
    ["(app)/catalog/actions.ts", ["createCatalogItem", "updateCatalogItem", "deleteCatalogItem"]],
    ["(app)/factory-visits/actions.ts", ["createFactoryVisit", "updateFactoryVisit", "deleteFactoryVisit"]],
  ])("server action di %s selalu memeriksa login sebelum hal lain", (file, expected) => {
    const actions = readFileSync(path.join(APP_DIR, file), "utf8");
    const exported = [...actions.matchAll(/export async function (\w+)/g)].map((match) => match[1]);
    expect(exported).toEqual(expected);
    for (const name of exported) {
      const body = actions.slice(actions.indexOf(`export async function ${name}`));
      // Baris pertama isi fungsi: pemeriksaan login, sebelum membaca data atau menyimpan apa pun.
      expect(body.split("\n")[1].trim(), name).toBe("await requireUser();");
    }
  });
});
