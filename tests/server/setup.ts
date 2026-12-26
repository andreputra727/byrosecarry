import { afterAll, beforeEach, vi } from "vitest";
import { assertTestDatabase } from "../helpers/test-database";
import { resetTables } from "../helpers/factories";
import { NavigationError, request } from "../helpers/request-state";

assertTestDatabase();

vi.mock("next/headers", () => ({
  headers: async () => request.headers,
  cookies: async () => ({
    get: (name: string) => (request.cookies.has(name) ? { name, value: request.cookies.get(name) } : undefined),
    getAll: () => [...request.cookies].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => void request.cookies.set(name, value),
    delete: (name: string) => void request.cookies.delete(name),
    has: (name: string) => request.cookies.has(name),
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new NavigationError("redirect", url);
  },
  notFound: () => {
    throw new NavigationError("notFound");
  },
  forbidden: () => {
    throw new NavigationError("forbidden");
  },
}));

// Sesi login disimulasikan; selebihnya Better Auth berjalan sungguhan terhadap database tes.
vi.mock("@/lib/auth", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/auth")>();
  const { auth } = original;
  const { prisma } = await import("@/lib/db");
  const getSession = async () => {
    if (request.userId === null) return null;
    // Seperti Better Auth: sesi yang sudah lewat masa berlakunya dianggap tidak ada.
    const session = await prisma.session.findFirst({
      where: { userId: request.userId, expiresAt: { gt: new Date() } },
      orderBy: { id: "desc" },
    });
    return session ? { session, user: { id: String(request.userId) } } : null;
  };
  return { ...original, auth: { ...auth, api: { ...auth.api, getSession } } };
});

beforeEach(async () => {
  request.headers = new Headers({ "x-forwarded-for": "10.0.0.1", host: "localhost:3000" });
  request.cookies.clear();
  request.userId = null;
  await resetTables();
});

afterAll(async () => {
  const { prisma } = await import("@/lib/db");
  await prisma.$disconnect();
});
