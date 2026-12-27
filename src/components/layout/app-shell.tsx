import type { ComponentProps } from "react";
import { getHcRateView } from "@/lib/hc/engine";
import { getKursView } from "@/lib/kurs/current";
import { navCounts } from "@/lib/order/stats";
import { AppShellClient } from "./app-shell-client";

/**
 * Kerangka halaman login: sidebar, topbar, judul. Kurs dan tarif Fee HC dibaca di server setiap halaman dimuat
 * (dan kurs diambil ulang dari API bila sudah basi), lalu dikirim ke widget di header dan modal pesanan.
 */
export async function AppShell(props: Omit<ComponentProps<typeof AppShellClient>, "kurs" | "hcRate" | "counts">) {
  const [kurs, hcRate, counts] = await Promise.all([getKursView(), getHcRateView(), navCounts()]);
  return <AppShellClient {...props} kurs={kurs} hcRate={hcRate} counts={counts} />;
}
