import { createHmac } from "node:crypto";
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as exportCustomersRoute } from "@/app/(app)/export/pelanggan/route";
import { GET as exportOrdersRoute } from "@/app/(app)/export/pesanan/route";
import OrderDetailPage from "@/app/(app)/orders/[id]/page";
import { createOrder } from "@/app/(app)/orders/actions";
import InvoicePage from "@/app/invoice/[token]/page";
import { prisma } from "@/lib/db";
import { exportFilename } from "@/lib/excel";
import { ensureInvoiceToken, hasValidLegacySignature, invoiceBase, invoiceUrl, legacyInvoiceTarget, originOf } from "@/lib/invoice";
import { loadOrderDetail } from "@/lib/order/detail";
import { ORDER_ROW_SELECT } from "@/lib/order/queries";
import { orderLinks } from "@/lib/order/view";
import { orderWaText, orderWaUrl, rawurlencode } from "@/lib/whatsapp-message";
import { createUser, makeOrder } from "../helpers/factories";
import { request } from "../helpers/request-state";
import { actingAs, asGuest, navigationOf } from "../helpers/session";

let admin: Awaited<ReturnType<typeof createUser>>;
let tim: Awaited<ReturnType<typeof createUser>>;

beforeEach(async () => {
  await prisma.cacheEntry.create({ data: { key: "kurs:attempt-lock", value: "1", expiration: 2_000_000_000 } });
  admin = await createUser({ role: "admin" });
  tim = await createUser({ role: "tim", name: "Rina" });
  await actingAs(tim);
});

const ORIGIN = "http://localhost:3000";
const row = (id: bigint) => prisma.order.findUniqueOrThrow({ where: { id }, select: ORDER_ROW_SELECT });
const json = (value: unknown) => JSON.stringify(value, (_, v) => (typeof v === "bigint" ? String(v) : v));
const deepText = (value: unknown) => json(value).toLowerCase();

describe("Pesan WhatsApp (SPEC § 2.9, § 6.7 no. 12–13)", () => {
  it("12. pesan WA berisi kode, nama, barang, total, sisa DP, dan link invoice token", async () => {
    const order = await makeOrder({ statusBayar: "DP", nominalDp: 200000 });
    const { wa, invoice } = await orderLinks(await row(order.id), ORIGIN);
    expect(wa).toMatch(/^https:\/\/wa\.me\/6281234567890\?text=/);

    const text = decodeURIComponent(wa!.split("?text=")[1]);
    expect(text).toBe(
      [
        "Halo Siti Aminah, berikut tagihan pesanan BYROSECARRY:",
        "",
        "Kode: JST-CN-0001",
        "Barang:",
        "1. Tas Kulit x2 = Rp 455.000",
        "2. Sepatu x1 = Rp 101.000",
        "",
        "Total tagihan: Rp 556.000",
        "Sudah DP: Rp 200.000",
        "Sisa pelunasan: Rp 356.000",
        "",
        `Invoice: ${invoice}`,
      ].join("\n"),
    );
    expect(text).toMatch(/\/invoice\/[A-Za-z0-9]{40}$/);
  });

  it("status Lunas: 'Status: LUNAS. Terima kasih!'; teks memakai percent-encoding penuh seperti rawurlencode", async () => {
    const order = await makeOrder({ statusBayar: "LUNAS" });
    const r = await row(order.id);
    const base = {
      ...r,
      totalTagihan: r.totalTagihan.toFixed(2),
      nominalDp: null,
      items: r.items.map((i) => ({ ...i, subtotalIdr: i.subtotalIdr.toFixed(2) })),
    };
    expect(orderWaText(base, "X")).toContain("\nStatus: LUNAS. Terima kasih!\n");
    expect(rawurlencode("a b!'()*~\n")).toBe("a%20b%21%27%28%29%2A~%0A");
  });

  it("13. nomor WA rusak tidak menghasilkan link", async () => {
    const order = await makeOrder({}, { whatsapp: "12345" });
    const { wa } = await orderLinks(await row(order.id), ORIGIN);
    expect(wa).toBeNull();
    const r = await row(order.id);
    expect(orderWaUrl({ ...r, items: [], nominalDp: null }, "x")).toBeNull();
  });
});

describe("Detail pesanan (SPEC § 6.8)", () => {
  async function seedDetail() {
    return makeOrder({ statusBayar: "DP", nominalDp: 200000, createdBy: tim.id, catatan: "Koper biru" });
  }

  it("1. detail memuat invoice, status, pelanggan, dan rincian internal", async () => {
    const order = await seedDetail();
    const detail = (await loadOrderDetail(order.id, "tim"))!;
    expect(detail.order).toMatchObject({ kode: "JST-CN-0001", statusBayar: "DP", catatan: "Koper biru" });
    expect(detail.order.creator?.name).toBe("Rina");
    expect(detail.order.customer).toMatchObject({ nama: "Siti Aminah", alamat: "Medan" });
    expect(detail.order.kursSnapshot.toFixed(2)).toBe("2000.00");
    expect(detail.order.totalModalYuan.toFixed(2)).toBe("250.50");
    expect(detail.order.items.map((i) => [i.namaBarang, i.feePersen.toFixed(0), i.subtotalIdr.toFixed(0)])).toEqual([
      ["Tas Kulit", "10", "455000"],
      ["Sepatu", "0", "101000"],
    ]);
  });

  it("2. link invoice di detail sama dengan yang ada di pesan WA", async () => {
    const order = await seedDetail();
    const { invoice, wa } = await orderLinks(await row(order.id), ORIGIN);
    expect(decodeURIComponent(wa!.split("?text=")[1])).toContain(`Invoice: ${invoice}`);
    expect(invoice).toBe(
      `${ORIGIN}/invoice/${(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).invoiceToken}`,
    );
  });

  it("3. admin menerima rincian profit: modal Rp 501.000, ongkir Rp 15.000, profit Rp 40.000", async () => {
    const order = await seedDetail();
    const detail = (await loadOrderDetail(order.id, "admin"))!;
    expect(detail.keuangan!.modalIdr.toFixed(0)).toBe("501000");
    expect(detail.keuangan!.ongkir.toFixed(0)).toBe("15000");
    expect(detail.keuangan!.profit.toFixed(0)).toBe("40000");
  });

  it("4. tim tidak menerima profit sama sekali: kuncinya tidak ada dan angkanya tidak dihitung", async () => {
    const order = await seedDetail();
    const detail = (await loadOrderDetail(order.id, "tim"))!;
    expect(detail).not.toHaveProperty("keuangan");
    const text = deepText(detail);
    expect(text).not.toMatch(/profit|laba|keuangan/);
    expect(text).not.toContain("40000");
    expect(text).not.toContain("501000");
  });

  it("7. pesanan tidak ada dijawab 404, dan tamu dialihkan ke login", async () => {
    const order = await seedDetail();
    const page = (id: string) => () => OrderDetailPage({ params: Promise.resolve({ id }) } as never);
    expect(await navigationOf(page("999"))).toMatchObject({ kind: "notFound" });
    expect(await navigationOf(page("abc"))).toMatchObject({ kind: "notFound" });
    expect(await navigationOf(page(String(order.id)))).toBeNull();
    asGuest();
    expect(await navigationOf(page(String(order.id)))).toMatchObject({ kind: "redirect" });
  });
});

describe("Link invoice (SPEC § 6.9, § 6.7 no. 14–15)", () => {
  const LARAVEL_KEY = "base64:dGVzdC1rdW5jaS1wYWxzdS11bnR1ay11amktc2FqYQ=="; // kunci uji palsu, bukan APP_KEY asli

  async function twoOrders() {
    asGuest();
    const a = await makeOrder({ invoiceToken: null, totalTagihan: 111000 });
    const b = await makeOrder({ invoiceToken: null, totalTagihan: 222000 });
    return { a, b };
  }

  it("1. setiap pesanan punya token acak unik dan link tanpa nomor urut", async () => {
    await actingAs(tim);
    await prisma.exchangeRate.create({ data: { rate: 2000, source: "manual", fetchedAt: new Date() } });
    const item = { nama_barang: "Tas", harga_yuan: 1, qty: 1, fee_persen: 0, ongkir_idr: 0 };
    const base = { kurs: 2000, tanggal: "2026-11-09", nama: "Siti", whatsapp: "081234567890", items: [item] };
    await createOrder(base);
    await createOrder(base);
    const [a, b] = await prisma.order.findMany({ orderBy: { id: "asc" } });
    expect(a.invoiceToken).toMatch(/^[A-Za-z0-9]{40}$/);
    expect(a.invoiceToken).not.toBe(b.invoiceToken);
    const url = invoiceUrl(ORIGIN, a.invoiceToken!);
    expect(url).toBe(`${ORIGIN}/invoice/${a.invoiceToken}`);
    expect(url).not.toContain(`/invoice/${a.id}`);
    expect(url).not.toContain("signature=");
  });

  it("2. / 14. link token membuka invoice yang benar tanpa login, tanpa modal dan profit", async () => {
    const { a } = await twoOrders();
    const token = await ensureInvoiceToken(a);
    const element = await InvoicePage({ params: Promise.resolve({ token }) } as never);
    const text = deepText(element);
    expect(text).toContain("jst-cn-0001");
    expect(text).not.toContain("jst-cn-0002");
    expect(text).not.toMatch(/profit|laba|modal|kurssnapshot|250\.5|createdby|catatan/);
  });

  it("3. / 15. menebak nomor urut atau token selalu mendapat 404 yang sama", async () => {
    const { a } = await twoOrders();
    const token = await ensureInvoiceToken(a);
    const guesses = [
      String(a.id),
      "999",
      "x".repeat(40),
      (token[0] === "a" ? "b" : "a") + token.slice(1),
      token.slice(0, 39),
      `${token}a`,
    ];
    for (const guess of guesses) {
      expect(
        await navigationOf(() => InvoicePage({ params: Promise.resolve({ token: guess }) } as never)),
        guess,
      ).toMatchObject({
        kind: "notFound",
      });
    }
  });

  it("4. link lama bertanda tangan (dibuat oleh Laravel) dialihkan ke link token", async () => {
    const { a, b } = await twoOrders();
    expect(a.id).toBe(BigInt(1));
    // Dibuat dengan URL::signedRoute('invoice.lama', ['id' => 5]) di aplikasi Laravel, memakai kunci uji di atas.
    const sig5 = "?signature=4e4adcb415577789c8602a9f6720c6e040605eda084a21403b3eca745da3868c";
    expect(hasValidLegacySignature("http://jastip-china.test", "/invoice/5", sig5, LARAVEL_KEY)).toBe(true);
    // temporarySignedRoute (berlaku 40 tahun) dan yang sudah kedaluwarsa.
    const sig7 = "?expires=3056714926&signature=10e232cf0887180bcd1eae371624482c6f8eaa30443e7e51eb2058dd4cc19353";
    const expired = "?expires=1794324526&signature=bb3ac129f90e79ef075e5ca22307ce1a7141a3df052119cb053a8b77f0cff043";
    expect(hasValidLegacySignature("http://jastip-china.test", "/invoice/7", sig7, LARAVEL_KEY)).toBe(true);
    expect(hasValidLegacySignature("http://jastip-china.test", "/invoice/7", expired, LARAVEL_KEY)).toBe(false);

    // Tanpa kunci di environment, semua link lama ditolak.
    expect(hasValidLegacySignature("http://jastip-china.test", "/invoice/5", sig5, "")).toBe(false);

    process.env.LARAVEL_APP_KEY = LARAVEL_KEY;
    try {
      const signed = (id: bigint) => {
        const original = `http://jastip-china.test/invoice/${id}`;
        // Sama dengan cara Laravel menandatangani: HMAC-SHA256 URL lengkap dengan kunci teks.
        return `?signature=${createHmac("sha256", LARAVEL_KEY).update(original).digest("hex")}`;
      };
      const target = await legacyInvoiceTarget("http://jastip-china.test", `/invoice/${a.id}`, signed(a.id));
      const token = (await prisma.order.findUniqueOrThrow({ where: { id: a.id } })).invoiceToken;
      expect(token).toMatch(/^[A-Za-z0-9]{40}$/);
      expect(target).toBe(`http://jastip-china.test/invoice/${token}`);
      expect(b.id).toBe(BigInt(2));
    } finally {
      delete process.env.LARAVEL_APP_KEY;
    }
  });

  it("5. link lama tidak bisa dipakai menebak pesanan lain", async () => {
    const { a, b } = await twoOrders();
    process.env.LARAVEL_APP_KEY = LARAVEL_KEY;
    try {
      const sig = `signature=${createHmac("sha256", LARAVEL_KEY).update(`http://jastip-china.test/invoice/${a.id}`).digest("hex")}`;
      const host = "http://jastip-china.test";
      expect(await legacyInvoiceTarget(host, `/invoice/${a.id}`, `?${sig}`)).not.toBeNull();
      // Tanda tangan pesanan A dipakai untuk B atau nomor yang tidak ada, diubah, atau ditambah parameter → null (404).
      expect(await legacyInvoiceTarget(host, `/invoice/${b.id}`, `?${sig}`)).toBeNull();
      expect(await legacyInvoiceTarget(host, "/invoice/999", `?${sig}`)).toBeNull();
      expect(
        await legacyInvoiceTarget(host, `/invoice/${a.id}`, `?${sig.slice(0, -1)}${sig.endsWith("a") ? "b" : "a"}`),
      ).toBeNull();
      expect(await legacyInvoiceTarget(host, `/invoice/${a.id}`, `?${sig}&x=1`)).toBeNull();
      expect(await legacyInvoiceTarget(host, `/invoice/${a.id}`, "")).toBeNull();
      // Nomor urut biasa diteruskan ke halaman invoice yang menjawab 404 sama seperti token salah.
      expect(
        await navigationOf(() => InvoicePage({ params: Promise.resolve({ token: String(a.id) }) } as never)),
      ).toMatchObject({
        kind: "notFound",
      });
    } finally {
      delete process.env.LARAVEL_APP_KEY;
    }
  });

  it("6. token tidak ikut di data popup atau baris yang dikirim ke browser", async () => {
    const order = await makeOrder();
    const r = await row(order.id);
    const { toPopup } = await import("@/lib/order/view");
    expect(json(toPopup(r))).not.toContain(r.invoiceToken!);
  });

  it("7. pesanan lama tanpa token otomatis dibuatkan (sekali, lalu tetap)", async () => {
    const order = await makeOrder({ invoiceToken: null });
    const first = await ensureInvoiceToken(order);
    expect(first).toMatch(/^[A-Za-z0-9]{40}$/);
    expect(await ensureInvoiceToken({ id: order.id, invoiceToken: null })).toBe(first);
    expect(await navigationOf(() => InvoicePage({ params: Promise.resolve({ token: first }) } as never))).toBeNull();
  });

  it("§ 9.15: link bertoken dari Laravel tetap jalan setelah migrasi data, tanpa LARAVEL_APP_KEY", async () => {
    const before = process.env.LARAVEL_APP_KEY;
    delete process.env.LARAVEL_APP_KEY;
    try {
      // Token seperti Str::random(40) Laravel yang sudah terkirim lewat WA; disalin apa adanya saat migrasi.
      const laravelToken = "q7ZkD2mVx9LwR4tBn8YcH1sJf6PeUa3GiKo5NbTl";
      const order = await makeOrder({ invoiceToken: laravelToken });

      const element = await InvoicePage({ params: Promise.resolve({ token: laravelToken }) } as never);
      expect(deepText(element)).toContain("jst-cn-0001");
      // Token lama tidak diganti: link di WA baru sama dengan link yang sudah pernah dikirim.
      expect(await ensureInvoiceToken(await row(order.id))).toBe(laravelToken);
      const { wa } = await orderLinks(await row(order.id), ORIGIN);
      expect(decodeURIComponent(wa!.split("?text=")[1])).toContain(`Invoice: ${ORIGIN}/invoice/${laravelToken}`);
      // Link lama bertanda tangan tanpa kunci: 404, bukan error.
      expect(
        await legacyInvoiceTarget(ORIGIN, `/invoice/${order.id}`, "?signature=" + "a".repeat(64)),
      ).toBeNull();
    } finally {
      if (before === undefined) delete process.env.LARAVEL_APP_KEY;
      else process.env.LARAVEL_APP_KEY = before;
    }
  });

  it("8. URL invoice mengikuti alamat yang sedang dibuka (.test atau Tailscale)", async () => {
    expect(originOf(new Headers({ host: "jastip-china.test" }))).toBe("http://jastip-china.test");
    expect(originOf(new Headers({ host: "100.64.1.2:8000" }))).toBe("http://100.64.1.2:8000");
    expect(originOf(new Headers({ host: "laptop-kantor:8000", "x-forwarded-proto": "http" }))).toBe(
      "http://laptop-kantor:8000",
    );
    request.headers = new Headers({ host: "100.64.1.2:8000" });
    const order = await makeOrder();
    const { requestOrigin } = await import("@/lib/invoice");
    const { invoice } = await orderLinks(await row(order.id), await requestOrigin());
    expect(invoice.startsWith("http://100.64.1.2:8000/invoice/")).toBe(true);
  });

  it("INVOICE_BASE_URL dari jalankan.bat: link invoice & WA memakai alamat tim walau dibuka dari localhost (§ 11.13)", async () => {
    expect(invoiceBase("http://localhost:8000", "http://jastip:8000")).toBe("http://jastip:8000");
    expect(invoiceBase("http://localhost:8000", "http://jastip:8000/")).toBe("http://jastip:8000");
    expect(invoiceBase("http://localhost:8000", "")).toBe("http://localhost:8000");
    expect(invoiceBase("http://localhost:8000", "bukan url")).toBe("http://localhost:8000");
    expect(invoiceBase("http://localhost:8000", "javascript:alert(1)")).toBe("http://localhost:8000");

    const before = process.env.INVOICE_BASE_URL;
    process.env.INVOICE_BASE_URL = "http://jastip:8000";
    try {
      const order = await makeOrder();
      const { invoice, wa } = await orderLinks(await row(order.id), "http://localhost:8000");
      expect(invoice).toMatch(/^http:\/\/jastip:8000\/invoice\/[A-Za-z0-9]{40}$/);
      expect(decodeURIComponent(wa ?? "")).toContain(invoice);
    } finally {
      if (before === undefined) delete process.env.INVOICE_BASE_URL;
      else process.env.INVOICE_BASE_URL = before;
    }
  });
});

describe("Ekspor Excel pesanan dan pelanggan (SPEC § 6.12 no. 1–3, 7–8)", () => {
  async function seedExport() {
    const siti = { nama: "Siti", whatsapp: "6281234567890", alamat: "Medan" };
    const budi = { nama: "Budi", whatsapp: "6289999999999", alamat: null };
    await makeOrder({ kode: "JST-CN-0001", tanggal: "2026-10-10", statusBayar: "LUNAS" }, siti);
    await makeOrder({ kode: "JST-CN-0002", tanggal: "2026-11-03", statusBayar: "DP", nominalDp: 100000 }, budi);
    await makeOrder({ kode: "JST-CN-0003", tanggal: "2026-11-04", statusBayar: "DIBATALKAN" }, budi);
  }

  async function sheets(response: Response) {
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toMatch(/\.xlsx"$/);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(await response.arrayBuffer()) as never);
    const out: Record<string, unknown[][]> = {};
    book.eachSheet((sheet) => {
      const rows: unknown[][] = [];
      sheet.eachRow((r) => rows.push((r.values as unknown[]).slice(1)));
      out[sheet.name] = rows;
    });
    return out;
  }

  const get = (route: (r: Request) => Promise<Response>, path: string) =>
    route(new Request(`http://localhost:3000${path}`));

  it("1. ekspor pesanan lengkap tanpa profit (tim)", async () => {
    await seedExport();
    const rows = (await sheets(await get(exportOrdersRoute, "/export/pesanan"))).Pesanan;
    expect(rows[0]).toEqual([
      "Kode",
      "Tanggal",
      "Pelanggan",
      "WhatsApp",
      "Barang",
      "Jumlah Item",
      "Kurs (Rp/¥)",
      "Total Modal (¥)",
      "Total Tagihan (Rp)",
      "Status Bayar",
      "Nominal DP (Rp)",
      "Sisa Tagihan (Rp)",
      "Status Kirim",
      "Resi Lokal",
      "Catatan",
    ]);
    expect(json(rows).toLowerCase()).not.toMatch(/profit|laba/);
    expect(rows).toHaveLength(4);
    expect(rows[2].slice(0, 13)).toEqual([
      "JST-CN-0002",
      "2026-11-03",
      "Budi",
      "6289999999999",
      "Tas Kulit x2; Sepatu x1",
      3,
      2000,
      250.5,
      556000,
      "DP",
      100000,
      456000,
      "Menunggu Pembelian",
    ]);
  });

  it("2. ekspor pesanan mengikuti filter", async () => {
    await seedExport();
    let rows = (await sheets(await get(exportOrdersRoute, "/export/pesanan?status_bayar=LUNAS"))).Pesanan;
    expect(rows.map((r) => r[0])).toEqual(["Kode", "JST-CN-0001"]);
    rows = (await sheets(await get(exportOrdersRoute, "/export/pesanan?q=budi"))).Pesanan;
    expect(rows.slice(1).map((r) => r[0])).toEqual(["JST-CN-0002", "JST-CN-0003"]);
  });

  it("3. nomor WA di ekspor pelanggan tetap berupa teks; yang dibatalkan tidak dihitung ke total belanja", async () => {
    await seedExport();
    const response = await get(exportCustomersRoute, "/export/pelanggan");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(await response.clone().arrayBuffer()) as never);
    expect(book.getWorksheet("Pelanggan")!.getCell("B2").numFmt).toBe("@");

    const rows = (await sheets(response)).Pelanggan;
    expect(rows[0]).toEqual([
      "Nama",
      "WhatsApp",
      "Alamat",
      "Catatan",
      "Jumlah Pesanan",
      "Total Belanja (Rp)",
      "Pesanan Terakhir",
    ]);
    expect(rows.slice(1).map((r) => r[0])).toEqual(["Budi", "Siti"]);
    expect(rows[1][1]).toBe("6289999999999");
    expect(rows[1][4]).toBe(2);
    expect(rows[1][5]).toBe(556000);
    expect(rows[1][6]).toBe("2026-11-04");
  });

  it("7. tamu tidak bisa mengekspor apa pun", async () => {
    asGuest();
    expect(await navigationOf(() => get(exportOrdersRoute, "/export/pesanan"))).toMatchObject({ kind: "redirect" });
    expect(await navigationOf(() => get(exportCustomersRoute, "/export/pelanggan"))).toMatchObject({
      kind: "redirect",
    });
  });

  it("filter ekspor tidak sah ditolak; nama file {nama}_YYYY-MM-DD_HHmmss.xlsx (WIB)", async () => {
    expect(await navigationOf(() => get(exportOrdersRoute, "/export/pesanan?status_bayar=GRATIS"))).toMatchObject({
      kind: "redirect",
      url: "/orders",
    });
    expect(exportFilename("pesanan", new Date("2026-11-07T17:05:09Z"))).toBe("pesanan_2026-11-08_000509.xlsx");
  });

  it("admin juga mendapat file yang sama tanpa profit", async () => {
    await seedExport();
    await actingAs(admin);
    const rows = (await sheets(await get(exportOrdersRoute, "/export/pesanan"))).Pesanan;
    expect(json(rows).toLowerCase()).not.toMatch(/profit|laba/);
  });
});
