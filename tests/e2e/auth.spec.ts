import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { ADMIN_ROUTES, PUBLIC_ROUTES } from "../../src/lib/routes";
import { prisma } from "../../src/lib/db";
import { PASSWORD, loginAs, seedAccounts } from "./helpers";

let ids: { admin: number; tim: number };

test.beforeEach(async () => {
  const { admin, tim } = await seedAccounts();
  ids = { admin: admin.id, tim: tim.id };
});

function pageRoutes(dir = path.resolve("src/app")): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return pageRoutes(full);
    if (name !== "page.tsx") return [];
    const segments = path
      .relative(path.resolve("src/app"), dir)
      .split(path.sep)
      .filter((segment) => segment && !segment.startsWith("("));
    return [`/${segments.join("/")}`];
  });
}

const fill = (route: string) => route.replace("[id]", String(ids.admin));

test.describe("Login dan keluar (SPEC § 6.1)", () => {
  test("halaman login: petunjuk hubungi admin, tanpa tautan lupa password", async ({ page }) => {
    await page.goto("/login");

    await expect(page).toHaveTitle("Masuk, BYROSECARRY");
    await expect(page.getByText("Lupa password? Hubungi admin untuk reset.")).toBeVisible();
    await expect(page.getByRole("link", { name: /lupa password/i })).toHaveCount(0);
  });

  test("password salah ditolak, password benar masuk, lalu bisa keluar", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill("admin@jastip.test");
    await page.getByLabel("Password", { exact: true }).fill("password-salah");
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    await expect(page.getByText("Email atau password salah.")).toBeVisible();

    await loginAs(page, "admin@jastip.test");
    await page.getByRole("button", { name: "Keluar" }).first().click();
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("setelah login kembali ke halaman yang tadi diminta", async ({ page }) => {
    await page.goto("/profile");
    await expect(page).toHaveURL(/\/login\?next=%2Fprofile$/);

    await page.getByLabel("Email").fill("tim@jastip.test");
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Masuk", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Profil" })).toBeVisible();
  });

  test('"Ingat saya": dicentang bertahan 30 hari, tidak dicentang hilang saat browser ditutup (SPEC § 9.10)', async ({
    browser,
  }) => {
    const sessionCookie = async (remember: boolean) => {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto("/login");
      await page.getByLabel("Email").fill("tim@jastip.test");
      await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
      if (remember) await page.getByLabel("Ingat saya").check();
      await page.getByRole("button", { name: "Masuk", exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible({ timeout: 20_000 });
      const cookie = (await context.cookies()).find((item) => item.name.endsWith("session_token"));
      await context.close();
      return cookie;
    };

    const days = (cookie?: { expires: number }) => ((cookie?.expires ?? 0) * 1000 - Date.now()) / 86_400_000;

    // expires -1 = cookie sesi browser, dihapus saat browser ditutup.
    expect((await sessionCookie(false))?.expires).toBe(-1);
    expect(days(await sessionCookie(true))).toBeGreaterThan(29.9);
  });

  test("tombol mata menampilkan dan menyembunyikan password", async ({ page }) => {
    await page.goto("/login");
    const password = page.getByLabel("Password", { exact: true });

    await page.getByRole("button", { name: "Tampilkan password" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Sembunyikan password" }).click();
    await expect(password).toHaveAttribute("type", "password");
  });
});

test.describe("Akses tamu (SPEC § 4.2, § 6.2)", () => {
  test("semua halaman non-publik mengalihkan tamu ke login", async ({ request }) => {
    const routes = pageRoutes().filter((route) => !(PUBLIC_ROUTES as readonly string[]).includes(route));
    expect(routes.length).toBeGreaterThan(3);

    for (const route of routes) {
      const response = await request.get(fill(route), { maxRedirects: 0 });
      expect(response.status(), route).toBe(307);
      expect(response.headers().location, route).toMatch(/^\/login/);
    }
  });

  test("URL yang sengaja tidak ada dijawab 404", async ({ request }) => {
    const urls = [
      "/register",
      "/forgot-password",
      "/reset-password",
      "/reset-password/abc",
      `/users/${ids.tim}`,
      // Halaman Breeze yang sengaja tidak di-port (SPEC § 9.11).
      "/confirm-password",
      "/verify-email",
      `/verify-email/${ids.tim}/abc`,
    ];
    for (const url of urls) {
      expect((await request.get(url, { maxRedirects: 0 })).status(), url).toBe(404);
    }
  });

  test("POST pendaftaran tidak bisa", async ({ request }) => {
    const response = await request.post("/register", { form: { name: "x", email: "x@jastip.test", password: "abcdefgh1" } });
    expect(response.status()).toBe(404);
    expect(await prisma.user.count({ where: { email: "x@jastip.test" } })).toBe(0);
  });
});

test.describe("Peran (SPEC § 6.2, § 6.3)", () => {
  test("tim ditolak 403 di semua route admin, termasuk dengan parameter tambahan", async ({ page }) => {
    await loginAs(page, "tim@jastip.test");
    await expect(page.getByRole("link", { name: "Pengguna" })).toHaveCount(0);

    for (const route of ADMIN_ROUTES) {
      for (const suffix of ["", "?role=admin&admin=1"]) {
        const response = await page.goto(fill(route) + suffix);
        expect(response?.status(), route + suffix).toBe(403);
        await expect(page.getByRole("heading", { name: "Akses Ditolak" })).toBeVisible();
      }
    }
  });

  test("admin bisa membuka semua route admin", async ({ page }) => {
    await loginAs(page, "admin@jastip.test");
    for (const route of ADMIN_ROUTES) {
      const response = await page.goto(fill(route));
      expect(response?.status(), route).toBe(200);
    }
  });

  test("admin membuat akun tim, toast tampil, dan akun baru bisa login", async ({ page, browser }) => {
    await loginAs(page, "admin@jastip.test");
    await page.goto("/users/create");
    await page.getByLabel("Nama").fill("Sari");
    await page.getByLabel("Email (untuk login)").fill("sari@jastip.test");
    await page.getByLabel("Password", { exact: true }).fill("password-sari");
    await page.getByLabel("Ulangi password").fill("password-sari");
    await page.getByRole("button", { name: "Buat Akun" }).click();

    await expect(page).toHaveURL(/\/users$/);
    await expect(page.getByRole("status").getByText("Akun Sari dibuat.")).toBeVisible();
    await expect(page.getByRole("cell", { name: "Sari sari@jastip.test" })).toBeVisible();

    const other = await browser.newPage();
    await loginAs(other, "sari@jastip.test", "password-sari");
    await other.close();
  });

  test("tombol reset password membuka form dengan fokus di kolom password baru", async ({ page }) => {
    await loginAs(page, "admin@jastip.test");
    await page.goto("/users");
    await page.getByRole("link", { name: "Reset password Tim Jastip" }).click();

    await expect(page.getByLabel("Password baru")).toBeFocused();
  });

  test("akun yang dinonaktifkan saat sedang login langsung keluar", async ({ page, browser }) => {
    const timPage = await browser.newPage();
    await loginAs(timPage, "tim@jastip.test");

    await loginAs(page, "admin@jastip.test");
    await page.goto(`/users/${ids.tim}/edit`);
    await page.getByLabel("Akun aktif (bisa login)").uncheck();
    await page.getByRole("button", { name: "Simpan Perubahan" }).click();
    await expect(page).toHaveURL(/\/users$/);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: ids.tim } })).toMatchObject({ isActive: false });

    await timPage.reload();
    await expect(timPage).toHaveURL(/\/login/);
    await expect(timPage.getByText("Akun Anda dinonaktifkan. Hubungi admin.")).toBeVisible();
    expect(await prisma.session.count({ where: { userId: ids.tim } })).toBe(0);
    await timPage.close();
  });

  test("admin melihat akun sendiri terkunci dari penurunan role dan penonaktifan", async ({ page }) => {
    await loginAs(page, "admin@jastip.test");
    await page.goto(`/users/${ids.admin}/edit`);

    await expect(page.getByLabel("Akun aktif (bisa login)")).toBeDisabled();
    await expect(page.getByText("Anda tidak bisa menurunkan role akun Anda sendiri.")).toBeVisible();
  });
});
