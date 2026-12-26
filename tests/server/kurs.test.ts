import Decimal from "decimal.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveManualKurs } from "@/app/(app)/kurs/actions";
import { prisma } from "@/lib/db";
import { KURS_TIMEOUT_MS } from "@/lib/kurs/config";
import { currentKurs, fetchKurs } from "@/lib/kurs/engine";
import { runKursFetch } from "../../scripts/kurs-task";
import { createUser } from "../helpers/factories";
import { actingAs, navigationOf } from "../helpers/session";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const PRIMARY = "open.er-api.com";
const SECONDARY = "cdn.jsdelivr.net";

type Reply = { status?: number; body?: unknown } | "timeout";

/** Jawaban palsu per API. Satu API bisa diberi beberapa jawaban berurutan. */
function fakeApis(replies: Record<string, Reply | Reply[]>) {
  const calls: string[] = [];
  const queues = Object.fromEntries(Object.entries(replies).map(([host, reply]) => [host, [reply].flat()]));
  const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    const host = Object.keys(queues).find((key) => url.includes(key)) ?? "*";
    const queue = queues[host] ?? queues["*"];
    if (!queue) throw new Error(`Tidak ada jawaban palsu untuk ${url}`);
    const reply = queue.length > 1 ? queue.shift()! : queue[0];
    if (reply === "timeout") {
      // Menunggu sampai batas waktu memutus permintaan, seperti API yang menggantung.
      return new Promise<Response>((_, reject) =>
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)),
      );
    }
    const body = typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body ?? {});
    return new Response(body, { status: reply.status ?? 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

async function storedRate(rate: number, fetchedAt: Date) {
  return prisma.exchangeRate.create({ data: { rate, source: "api", provider: "x", fetchedAt } });
}

async function asAdmin() {
  const admin = await createUser({ role: "admin" });
  await actingAs(admin);
  return admin;
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Kurs engine (SPEC § 6.11, § 7.1)", () => {
  it("1. API utama berhasil dan kurs tersimpan", async () => {
    fakeApis({ [PRIMARY]: { body: { result: "success", rates: { IDR: 2710.0271 } } } });

    const row = await fetchKurs();

    expect(row).toMatchObject({ source: "api", provider: "open.er-api.com" });
    expect(row!.rate.toFixed(4)).toBe("2710.0271");
    expect((await currentKurs({ refreshIfStale: false })).fallback).toBe(false);
  });

  it("2. API utama gagal, API cadangan dipakai", async () => {
    fakeApis({
      [PRIMARY]: { status: 500, body: "error" },
      [SECONDARY]: { body: { date: "2026-11-06", cny: { idr: 2718.7793 } } },
    });

    const row = await fetchKurs();

    expect(row?.provider).toBe("currency-api");
    expect(row!.rate.toFixed(4)).toBe("2718.7793");
  });

  it("3. semua API gagal: kurs terakhir dipakai dan Mode Fallback aktif", async () => {
    await storedRate(2700, minutesAgo(24 * 60));
    fakeApis({ "*": { status: 503, body: "down" } });

    const current = await currentKurs();

    expect(current.rate?.toNumber()).toBe(2700);
    expect(current.fallback).toBe(true);
    expect(await prisma.exchangeRate.count()).toBe(1);
  });

  it("3b. API yang menggantung diputus setelah 5 detik, lalu Mode Fallback aktif", async () => {
    await storedRate(2700, minutesAgo(24 * 60));
    fakeApis({ "*": "timeout" });
    // Batas waktu sungguhan 5 detik per API; di tes dipercepat tetapi nilainya tetap diperiksa.
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("Waktu habis", "TimeoutError")), 20);
      return controller.signal;
    });

    const current = await currentKurs();

    expect(timeout).toHaveBeenCalledWith(KURS_TIMEOUT_MS);
    expect(KURS_TIMEOUT_MS).toBe(5000);
    expect(timeout).toHaveBeenCalledTimes(2);
    expect(current.rate?.toNumber()).toBe(2700);
    expect(current.fallback).toBe(true);
  });

  it("4. data API yang tidak wajar ditolak", async () => {
    fakeApis({
      [PRIMARY]: { body: { result: "success", rates: { IDR: 0.5 } } },
      [SECONDARY]: { body: { cny: { idr: "abc" } } },
    });

    expect(await fetchKurs()).toBeNull();
    expect(await prisma.exchangeRate.count()).toBe(0);
    expect((await currentKurs({ refreshIfStale: false })).fallback).toBe(true);
  });

  it("4b. jawaban open.er-api.com tanpa result success tidak dipakai", async () => {
    fakeApis({
      [PRIMARY]: { body: { result: "error", rates: { IDR: 2710 } } },
      [SECONDARY]: { status: 404, body: "not found" },
    });

    expect(await fetchKurs()).toBeNull();
  });

  it("5. kurs yang masih segar tidak memanggil API", async () => {
    await storedRate(2700, minutesAgo(5));
    const calls = fakeApis({});

    await currentKurs();

    expect(calls).toHaveLength(0);
  });

  it("5b. kurs lebih tua dari 60 menit diambil ulang saat halaman dibuka", async () => {
    await storedRate(2700, minutesAgo(61));
    fakeApis({ [PRIMARY]: { body: { result: "success", rates: { IDR: 2711 } } } });

    expect((await currentKurs()).rate?.toNumber()).toBe(2711);
  });

  it("6. setelah gagal, tidak mencoba lagi sebelum jeda habis", async () => {
    const calls = fakeApis({ "*": { status: 503, body: "down" } });

    await currentKurs();
    await currentKurs();

    expect(calls).toHaveLength(2); // 2 API × 1 percobaan saja
  });

  it("7. berhasil setelah fallback menghapus badge", async () => {
    fakeApis({
      [PRIMARY]: [
        { status: 503, body: "down" },
        { body: { result: "success", rates: { IDR: 2710 } } },
      ],
      [SECONDARY]: { status: 503, body: "down" },
    });

    expect(await fetchKurs()).toBeNull();
    expect((await currentKurs({ refreshIfStale: false })).fallback).toBe(true);

    expect(await fetchKurs()).not.toBeNull();
    expect((await currentKurs({ refreshIfStale: false })).fallback).toBe(false);
  });

  it("kurs berlaku: fetched_at terbaru, lalu id terbaru", async () => {
    const same = minutesAgo(1);
    await storedRate(2700, same);
    await storedRate(2705, same);
    await storedRate(2800, minutesAgo(30));

    expect((await currentKurs({ refreshIfStale: false })).rate?.toNumber()).toBe(2705);
  });

  it("nilai dibulatkan 4 desimal", async () => {
    fakeApis({ [PRIMARY]: { body: { result: "success", rates: { IDR: 2710.123456 } } } });

    expect((await fetchKurs())!.rate.toFixed(4)).toBe("2710.1235");
  });
});

describe("Perintah kurs:fetch (SPEC § 7.2)", () => {
  it("keluar 0 dan mencatat kurs bila berhasil", async () => {
    fakeApis({ [PRIMARY]: { body: { result: "success", rates: { IDR: 2710.0271 } } } });
    const log = vi.spyOn(console, "log").mockImplementation(() => {});

    expect(await runKursFetch()).toBe(0);
    expect(log).toHaveBeenCalledWith("Kurs tersimpan: ¥1 = Rp 2710.0271 (sumber: open.er-api.com)");
  });

  it("keluar 1 bila semua API gagal, dengan kurs terakhir atau tanpa kurs", async () => {
    fakeApis({ "*": { status: 503, body: "down" } });
    const warn = vi.mocked(console.warn);

    expect(await runKursFetch()).toBe(1);
    expect(warn).toHaveBeenLastCalledWith("Semua API kurs gagal. Mode Fallback aktif, dan belum ada kurs tersimpan.");

    await storedRate(2700, minutesAgo(90));
    expect(await runKursFetch()).toBe(1);
    expect(warn).toHaveBeenLastCalledWith("Semua API kurs gagal. Mode Fallback aktif, memakai kurs terakhir Rp 2700.");
  });
});

describe("Kurs manual (SPEC § 6.11)", () => {
  it("8. admin bisa input kurs manual", async () => {
    const admin = await asAdmin();
    await prisma.cacheEntry.create({ data: { key: "kurs:fallback", value: "1", expiration: 2_000_000_000 } });

    const result = await saveManualKurs({ rate: "2750.5" });

    expect(result).toEqual({ errors: {}, message: "Kurs manual disimpan: ¥1 = Rp 2.750,50." });
    const latest = await currentKurs({ refreshIfStale: false });
    expect(latest).toMatchObject({ source: "manual", fallback: false });
    expect(latest.rate?.equals(new Decimal("2750.5"))).toBe(true);
    expect((await prisma.exchangeRate.findFirstOrThrow()).createdBy).toBe(admin.id);
  });

  it("9. tim tidak bisa input kurs manual (403)", async () => {
    await actingAs(await createUser({ role: "tim" }));

    expect(await navigationOf(() => saveManualKurs({ rate: 1000 }))).toEqual(
      expect.objectContaining({ kind: "forbidden" }),
    );
    expect(await prisma.exchangeRate.count()).toBe(0);
  });

  it("9b. tamu tidak bisa input kurs manual", async () => {
    expect(await navigationOf(() => saveManualKurs({ rate: 2750 }))).toEqual(
      expect.objectContaining({ kind: "redirect" }),
    );
    expect(await prisma.exchangeRate.count()).toBe(0);
  });

  it("10. kurs manual yang tidak wajar ditolak", async () => {
    await asAdmin();

    expect((await saveManualKurs({ rate: 5 })).errors.rate).toBe("Kurs terlalu kecil (minimal Rp 500).");
    expect((await saveManualKurs({ rate: "20000" })).errors.rate).toBe("Kurs terlalu besar (maksimal Rp 10000).");
    expect((await saveManualKurs({ rate: "" })).errors.rate).toBe("Kurs wajib diisi.");
    expect((await saveManualKurs({ rate: "abc" })).errors.rate).toBe("Kurs harus berupa angka.");
    expect(await prisma.exchangeRate.count()).toBe(0);
  });

  it("§ 9.12: kurs manual menerima sampai 4 desimal seperti kurs API, lebih dari itu ditolak", async () => {
    await asAdmin();

    expect((await saveManualKurs({ rate: "2710.02715" })).errors.rate).toBe("Kurs maksimal 4 angka di belakang koma.");
    expect(await prisma.exchangeRate.count()).toBe(0);

    const result = await saveManualKurs({ rate: "2710.0271" });
    expect(result).toEqual({ errors: {}, message: "Kurs manual disimpan: ¥1 = Rp 2.710,03." });
    const saved = await prisma.exchangeRate.findFirstOrThrow();
    expect(saved).toMatchObject({ source: "manual" });
    expect(saved.rate.toFixed(4)).toBe("2710.0271");
  });
});
