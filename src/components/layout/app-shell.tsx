import type { ComponentProps } from "react";
import { getKursView } from "@/lib/kurs/current";
import { navCounts } from "@/lib/order/stats";
import { AppShellClient } from "./app-shell-client";

/**
 * Kerangka halaman login: sidebar, topbar, judul. Kurs dibaca di server setiap halaman dimuat
 * (dan diambil ulang dari API bila sudah basi), lalu dikirim ke widget di header. Jumlah pesanan berjalan
 * dan DP dipakai badge sidebar, lonceng, dan kartu pengingat.
 */
export async function AppShell(props: Omit<ComponentProps<typeof AppShellClient>, "kurs" | "counts">) {
  const [kurs, counts] = await Promise.all([getKursView(), navCounts()]);
  return <AppShellClient {...props} kurs={kurs} counts={counts} />;
}
