"use client";

import { type Ref, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bars3Icon, BellIcon, ChevronDownIcon, MagnifyingGlassIcon, PlusIcon } from "@heroicons/react/24/outline";
import { openOrderModal } from "@/components/orders/open-order-modal";
import { KursCapsule, KursChip, KursMenuSection } from "@/components/kurs/kurs-widget";
import type { HcRateView } from "@/lib/hc/config";
import type { KursView } from "@/lib/kurs/config";
import { AppLogo } from "./app-logo";
import type { ShellUser } from "./sidebar";

const ROLE_LABEL = { admin: "Admin", tim: "Tim" } as const;

function AccountMenu({ user, kurs, hcRate }: { user: ShellUser; kurs: KursView; hcRate?: HcRateView }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const itemClass = "block w-full px-4 py-2 text-start text-sm text-gray-700 hover:bg-blush hover:text-berry-700";

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label="Menu akun"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="kapsul flex items-center gap-2 rounded-full p-1 xl:pe-3"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-caramel/70 text-sm font-bold text-gray-900">
          {user.name.charAt(0).toUpperCase()}
        </span>
        <span className="hidden text-start leading-tight xl:block">
          <span className="block text-sm font-semibold text-gray-900">{user.name}</span>
          <span className="block text-xs text-gray-600">{ROLE_LABEL[user.role]}</span>
        </span>
        <ChevronDownIcon className="hidden h-4 w-4 text-gray-500 xl:block" aria-hidden />
      </button>

      {open && (
        <div className="menu-muncul menu-kaca absolute inset-e-0 z-40 mt-2 w-56 overflow-hidden py-1">
          <div className="border-b border-ink/10 px-4 py-2">
            <p className="text-sm font-semibold text-gray-900">{user.name}</p>
            <p className="text-xs text-gray-600">{ROLE_LABEL[user.role]}</p>
          </div>
          {/* Layar < 1280px: chip kurs lengkap tidak tampil, jadi detail dan kurs manual ada di sini */}
          <KursMenuSection kurs={kurs} hcRate={hcRate} isAdmin={user.role === "admin"} onSaved={() => setOpen(false)} />
          <Link href="/profile" className={itemClass}>
            Profil
          </Link>
          <form method="post" action="/logout">
            <button type="submit" className={itemClass}>
              Keluar
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export function Topbar({
  user,
  kurs,
  hcRate,
  dpCount,
  onOpenMenu,
  menuButtonRef,
}: {
  user: ShellUser;
  kurs: KursView;
  hcRate?: HcRateView;
  /** Pesanan DP yang menunggu pelunasan. */
  dpCount: number;
  onOpenMenu: () => void;
  menuButtonRef: Ref<HTMLButtonElement>;
}) {
  return (
    <div className="relative z-30 px-4 pt-4 sm:px-6 lg:px-8">
      <div className="flex max-w-384 items-center gap-2 sm:gap-3">
        <button
          ref={menuButtonRef}
          type="button"
          aria-label="Buka menu"
          onClick={onOpenMenu}
          className="kapsul flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-600 hover:text-berry-700 lg:hidden"
        >
          <Bars3Icon className="h-6 w-6" aria-hidden />
        </button>
        <Link href="/dashboard" className="tautan-sentuh shrink-0 lg:hidden">
          {/* HP sempit: logo mengecil mengikuti sisa ruang (287px = tombol, kurs, menu akun, jarak) */}
          <AppLogo className="text-[clamp(0.6875rem,calc((100vw-287px)/7.2),1rem)] sm:text-lg" />
        </Link>

        <form method="get" action="/orders" role="search" className="hidden min-w-0 flex-1 md:block md:max-w-md">
          <label htmlFor="cari-global" className="sr-only">
            Cari pesanan
          </label>
          <div className="relative">
            <MagnifyingGlassIcon
              className="pointer-events-none absolute inset-s-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-gray-500"
              aria-hidden
            />
            <input
              id="cari-global"
              type="search"
              name="q"
              placeholder="Cari pesanan…"
              className="kapsul h-11 w-full rounded-full ps-9 pe-4 text-sm placeholder:text-gray-600"
            />
          </div>
        </form>

        <div className="ms-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => openOrderModal()}
            className="topbar-utama inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-semibold sm:px-4"
          >
            <PlusIcon className="h-4 w-4" aria-hidden />
            <span className="sr-only sm:not-sr-only">Buat Pesanan</span>
          </button>

          <Link
            href="/orders?status_bayar=DP"
            title={`Pelunasan DP tertunda: ${dpCount}`}
            className="kapsul relative hidden h-11 w-11 items-center justify-center rounded-full text-gray-600 hover:text-berry-700 sm:flex"
          >
            <BellIcon className="h-5 w-5" aria-hidden />
            <span className="sr-only">Pengingat pelunasan DP</span>
            {dpCount > 0 && (
              <span className="absolute -inset-e-0.5 -top-0.5 min-w-5 rounded-full bg-berry px-1 text-center text-[10px] leading-5 font-bold text-white">
                {dpCount}
              </span>
            )}
          </Link>

          <KursCapsule kurs={kurs} />
          <KursChip kurs={kurs} hcRate={hcRate} isAdmin={user.role === "admin"} />

          <AccountMenu user={user} kurs={kurs} hcRate={hcRate} />
        </div>
      </div>
    </div>
  );
}
