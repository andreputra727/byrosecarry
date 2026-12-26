import { isValidElement } from "react";
import { describe, expect, it } from "vitest";
import DashboardPage from "@/app/(app)/dashboard/page";
import { login } from "@/app/login/actions";
import { SPLASH_COOKIE } from "@/lib/splash";
import { PASSWORD, createUser } from "../helpers/factories";
import { request } from "../helpers/request-state";
import { actingAs, navigationOf } from "../helpers/session";

// SPEC § 6.16 (loading dan gerak) bagian yang bisa diperiksa di server. Perilaku di browser ada di tests/e2e/motion.spec.ts.

/** Semua elemen di pohon React yang dikembalikan halaman (tanpa menjalankan komponen fungsi). */
function elements(node: unknown, out: { type: unknown; props: Record<string, unknown> }[] = []) {
  if (Array.isArray(node)) node.forEach((n) => elements(n, out));
  else if (isValidElement(node)) {
    const props = node.props as Record<string, unknown>;
    out.push({ type: node.type, props });
    // Komponen server lokal yang sinkron dan tanpa hook (panel ringkasan) dijalankan supaya isinya ikut terbaca.
    if (PANEL.includes(typeName(node.type))) elements((node.type as (p: unknown) => unknown)(props), out);
    for (const value of Object.values(props)) if (value && typeof value === "object") elements(value, out);
  }
  return out;
}

const typeName = (type: unknown) => (typeof type === "function" ? type.name : String(type));
/** SummaryPanel (Dashboard) → RingkasanPanel (panel generik) → Isi (label, angka, catatan per kolom). */
const PANEL = ["SummaryPanel", "RingkasanPanel", "Isi"];

describe("Splash setelah login (SPEC § 6.16 no. 2–3, § 7.8)", () => {
  it("2. login yang menuju Dashboard menandai splash sekali pakai", async () => {
    await createUser({ email: "tim@jastip.test" });
    const nav = await navigationOf(() => login({ email: "tim@jastip.test", password: PASSWORD, remember: false }));
    expect(nav).toMatchObject({ kind: "redirect", url: "/dashboard" });
    expect(request.cookies.get(SPLASH_COOKIE)).toBe("1");
  });

  it("3. login yang menuju halaman lain (next=/orders) tidak menandai splash", async () => {
    await createUser({ email: "tim@jastip.test" });
    const nav = await navigationOf(() =>
      login({ email: "tim@jastip.test", password: PASSWORD, remember: false, next: "/orders" }),
    );
    expect(nav).toMatchObject({ kind: "redirect", url: "/orders" });
    expect(request.cookies.has(SPLASH_COOKIE)).toBe(false);
  });

  it("login gagal tidak menandai splash", async () => {
    await createUser({ email: "tim@jastip.test" });
    await login({ email: "tim@jastip.test", password: "password-salah", remember: false });
    expect(request.cookies.has(SPLASH_COOKIE)).toBe(false);
  });

  it("Dashboard merender splash hanya bila tanda login ada", async () => {
    await actingAs(await createUser({ role: "admin" }));
    expect(elements(await DashboardPage()).some((e) => typeName(e.type) === "Splash")).toBe(false);
    request.cookies.set(SPLASH_COOKIE, "1");
    expect(elements(await DashboardPage()).some((e) => typeName(e.type) === "Splash")).toBe(true);
  });
});

describe("Dashboard: count-up dan kemunculan bertahap (SPEC § 6.16 no. 10)", () => {
  it("4 blok bertahap (panel ringkasan + grafik + status pembayaran + tabel), count-up per kolom dengan nilai akhir dari server", async () => {
    await actingAs(await createUser({ role: "admin" }));
    const tree = elements(await DashboardPage());
    // SummaryPanel meneruskan urutannya ke RingkasanPanel, jadi yang dihitung elemen halaman saja.
    const reveal = tree
      .filter((e) => typeof e.props.reveal === "number" && typeName(e.type) !== "RingkasanPanel")
      .map((e) => e.props.reveal);
    expect(reveal.sort()).toEqual([0, 1, 2, 3]);
    const counts = tree
      .filter((e) => typeName(e.type) === "CountUp")
      .map((e) => [e.props.text, { value: e.props.value, format: e.props.format }]);
    // Tanpa data: Uang masuk Rp 0 tidak dianimasikan tetapi tetap disiapkan dengan format idr.
    expect(counts).toEqual([
      ["Rp 0", { value: 0, format: "idr" }],
      ["Rp 0", { value: 0, format: "idr" }],
      ["¥ 0,00", { value: 0, format: "yuan" }],
      ["0", { value: 0, format: "int" }],
      ["0", { value: 0, format: "int" }],
    ]);
    expect(tree.some((e) => typeName(e.type) === "RevealOnce")).toBe(true);
  });

  it("tim: 3 blok bertahap (panel ringkasan + status pembayaran + tabel), tanpa kolom profit dan grafik", async () => {
    await actingAs(await createUser({ role: "tim" }));
    const reveal = elements(await DashboardPage())
      .filter((e) => typeof e.props.reveal === "number" && typeName(e.type) !== "RingkasanPanel")
      .map((e) => e.props.reveal);
    expect(reveal.sort()).toEqual([0, 2, 3]);
  });
});
