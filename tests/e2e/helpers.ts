import { type Page, expect } from "@playwright/test";
import { prisma } from "../../src/lib/db";
import { createUser, resetTables } from "../helpers/factories";

export const PASSWORD = "rahasia-uji-123";

const FAR_FUTURE = 2_000_000_000; // detik, tahun 2033

/**
 * Database tes dikosongkan, lalu diisi satu admin dan satu tim.
 * Kunci jeda kurs dipasang supaya server tes tidak pernah memanggil API kurs sungguhan.
 */
export async function seedAccounts() {
  await resetTables();
  await prisma.cacheEntry.create({ data: { key: "kurs:attempt-lock", value: "1", expiration: FAR_FUTURE } });
  const admin = await createUser({ name: "Admin Jastip", email: "admin@jastip.test", role: "admin" });
  const tim = await createUser({ name: "Tim Jastip", email: "tim@jastip.test", role: "tim" });
  return { admin, tim };
}

/** Kurs tersimpan untuk tes header. */
export async function seedKurs({
  rate,
  source = "api",
  fetchedAt = new Date(),
  fallback = false,
}: {
  rate: number;
  source?: "api" | "manual";
  fetchedAt?: Date;
  fallback?: boolean;
}) {
  await prisma.exchangeRate.create({
    data: { rate, source, provider: source === "api" ? "open.er-api.com" : null, fetchedAt },
  });
  if (fallback) await prisma.cacheEntry.create({ data: { key: "kurs:fallback", value: "1", expiration: FAR_FUTURE } });
}

export async function loginAs(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  // Login memakai bcrypt dan beberapa query; beri waktu lebih saat laptop sedang sibuk.
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible({ timeout: 20_000 });
  // Splash setelah login (±600 ms) menutupi layar; tunggu sampai hilang supaya klik dan screenshot tidak tertutup.
  await expect(page.locator("html")).not.toHaveClass(/splash-aktif/);
}
