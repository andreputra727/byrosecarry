"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { OrderModal } from "@/components/orders/order-modal";
import { Toast } from "@/components/ui/toast";
import type { HcRateView } from "@/lib/hc/config";
import type { KursView } from "@/lib/kurs/config";
import { PageHeader } from "./page-header";
import { type NavCounts, Sidebar, type ShellUser } from "./sidebar";
import { Topbar } from "./topbar";

export function AppShellClient({
  user,
  kurs,
  hcRate,
  counts,
  title,
  back,
  backLabel,
  actions,
  children,
}: {
  user: ShellUser;
  kurs: KursView;
  hcRate?: HcRateView;
  counts: NavCounts;
  title: string;
  back?: string;
  backLabel?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const closeDrawer = useCallback(() => {
    // Tombol menu baru bisa difokus setelah atribut inert benar-benar hilang dari DOM.
    flushSync(() => setDrawerOpen(false));
    menuButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeDrawer();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, closeDrawer]);

  return (
    <>
      {/* data-app-root: dibuat inert saat modal Buat Pesanan terbuka, jadi fokus tidak bisa keluar dari modal */}
      <div data-app-root>
        <a href="#konten" className="skip-link">
          Lewati ke konten
        </a>

        <div className="min-h-screen lg:flex">
          <aside className="shell-sidebar sticky top-4 m-4 me-0 hidden h-[calc(100vh-2rem)] w-64 shrink-0 lg:block">
            <Sidebar role={user.role} kursFallback={kurs.fallback} counts={counts} />
          </aside>

          {drawerOpen && (
            <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
              <div className="laci-latar absolute inset-0" onClick={closeDrawer} />
              <aside className="laci-panel shell-sidebar relative m-3 h-[calc(100%-1.5rem)] w-72 max-w-[85%]">
                <button
                  ref={closeButtonRef}
                  type="button"
                  aria-label="Tutup menu"
                  onClick={closeDrawer}
                  className="absolute inset-e-3 top-4 rounded-lg p-2 text-gray-600 hover:bg-blush"
                >
                  <XMarkIcon className="h-5 w-5" aria-hidden />
                </button>
                <Sidebar
                  role={user.role}
                  kursFallback={kurs.fallback}
                  counts={counts}
                  onNavigate={() => setDrawerOpen(false)}
                />
              </aside>
            </div>
          )}

          <div className="min-w-0 flex-1" inert={drawerOpen}>
            <Topbar
              user={user}
              kurs={kurs}
              hcRate={hcRate}
              dpCount={counts.dp}
              onOpenMenu={() => setDrawerOpen(true)}
              menuButtonRef={menuButtonRef}
            />
            <PageHeader title={title} role={user.role} back={back} backLabel={backLabel} actions={actions} />
            <main id="konten" tabIndex={-1} className="focus:outline-none">
              {children}
            </main>
          </div>
        </div>
      </div>
      <OrderModal userId={user.id} kurs={kurs.rate} hcRate={hcRate} />
      <OrderModal userId={user.id} kurs={kurs.rate} hcRate={hcRate} mode="edit" />
      <Toast />
    </>
  );
}
