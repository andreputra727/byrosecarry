"use client";

import type { ComponentType, ReactNode, SVGProps } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowDownTrayIcon,
  ArrowRightStartOnRectangleIcon,
  BuildingOffice2Icon,
  ShoppingBagIcon,
  Squares2X2Icon,
  TagIcon,
  UserCircleIcon,
  UsersIcon,
} from "@heroicons/react/24/outline";
import { AppLogo } from "./app-logo";

export type ShellUser = { id: number; name: string; role: "admin" | "tim" };

/** Pesanan berjalan (badge menu Pesanan) dan pesanan DP yang menunggu pelunasan (SPEC § 2.3). */
export type NavCounts = { berjalan: number; dp: number };

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const LINK_BASE = "side-link group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition";
const LINK_IDLE = "text-gray-700 hover:text-berry-700";
const LINK_ACTIVE = "side-link-aktif font-semibold text-white";
const ICON_IDLE = "h-5 w-5 text-gray-500 group-hover:text-berry-700";

function SideLink({
  href,
  icon: IconComponent,
  active,
  badge,
  onNavigate,
  children,
}: {
  href: string;
  icon: Icon;
  active: boolean;
  badge?: number;
  onNavigate?: () => void;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`${LINK_BASE} ${active ? LINK_ACTIVE : LINK_IDLE}`}
    >
      <IconComponent className={active ? "h-5 w-5 text-white" : ICON_IDLE} aria-hidden />
      <span className="flex-1 truncate">{children}</span>
      {badge ? (
        <span
          className={`side-badge rounded-full bg-white px-2 py-0.5 text-xs font-semibold ${active ? "text-berry-700" : "text-gray-600"}`}
        >
          {badge}
        </span>
      ) : null}
    </Link>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="px-3 pb-2 text-xs font-medium text-gray-600">{label}</p>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

export function Sidebar({
  role,
  kursFallback = false,
  counts = { berjalan: 0, dp: 0 },
  onNavigate,
}: {
  role: ShellUser["role"];
  kursFallback?: boolean;
  counts?: NavCounts;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const link = (href: string, icon: Icon, label: string, badge?: number) => (
    <SideLink href={href} icon={icon} active={isActive(href)} badge={badge} onNavigate={onNavigate}>
      {label}
    </SideLink>
  );

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto px-4 py-5">
      <Link href="/dashboard" onClick={onNavigate} className="px-3">
        <AppLogo />
      </Link>

      <nav className="flex-1 space-y-6" aria-label="Menu utama">
        <Group label="Operasional">
          {link("/dashboard", Squares2X2Icon, "Dashboard")}
          {link("/orders", ShoppingBagIcon, "Pesanan", counts.berjalan)}
          {link("/customers", UsersIcon, "Pelanggan")}
          {link("/catalog", TagIcon, "Katalog Barang")}
          {link("/factory-visits", BuildingOffice2Icon, "Kunjungan Pabrik")}
        </Group>

        {role === "admin" && (
          <>
            <Group label="Keuangan">
              <a href="/export/rekap-keuangan" className={`${LINK_BASE} ${LINK_IDLE}`}>
                <ArrowDownTrayIcon className={ICON_IDLE} aria-hidden />
                <span className="flex-1 truncate">Rekap Keuangan (.xlsx)</span>
              </a>
            </Group>
            <Group label="Administrasi">{link("/users", UsersIcon, "Pengguna")}</Group>
          </>
        )}

        <Group label="Akun">
          {link("/profile", UserCircleIcon, "Profil")}
          <form method="post" action="/logout">
            <button type="submit" className={`${LINK_BASE} ${LINK_IDLE} w-full`}>
              <ArrowRightStartOnRectangleIcon className={ICON_IDLE} aria-hidden />
              Keluar
            </button>
          </form>
        </Group>
      </nav>

      {/* Urutan prioritas: Mode Fallback, lalu ada DP, lalu semua DP lunas (SPEC § 2.3, § 6.10 no. 13). */}
      <div className="kartu-promo rounded-2xl p-4">
        {kursFallback ? (
          <>
            <p className="text-base font-bold leading-snug text-ink">Mode Fallback: Kurs Terakhir</p>
            <p className="mt-1 text-xs text-gray-700">
              API kurs sedang gagal. Pesanan baru memakai kurs terakhir yang tersimpan.
            </p>
          </>
        ) : counts.dp > 0 ? (
          <>
            <p className="text-base font-bold leading-snug text-ink">{counts.dp} pesanan DP menunggu pelunasan</p>
            <p className="mt-1 text-xs text-gray-700">Tagih sisa pembayaran sebelum barang dikirim.</p>
            <Link href="/orders?status_bayar=DP" onClick={onNavigate} className="btn-primary mt-3 w-full rounded-full">
              Lihat pesanan
            </Link>
          </>
        ) : (
          <>
            <p className="text-base font-bold leading-snug text-ink">Semua DP sudah lunas</p>
            <p className="mt-1 text-xs text-gray-700">Tidak ada pesanan yang menunggu pelunasan.</p>
          </>
        )}
      </div>
    </div>
  );
}
