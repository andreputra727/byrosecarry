"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { InformationCircleIcon } from "@heroicons/react/24/outline";

/**
 * Ikon ⓘ dengan keterangan (SPEC § 11.14). Terbuka saat disorot mouse, saat tombol difokus keyboard, dan saat
 * diketuk (HP). Esc menutup walau fokus/mouse masih di sana (WCAG 1.4.13); ketuk di luar juga menutup.
 * Keterangannya selalu ada di DOM dan terhubung lewat aria-describedby, jadi pembaca layar ikut membacanya.
 * Posisi: menempel ke elemen induk terdekat yang `relative` (kolom panel), di bawah baris label.
 */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  // auto = ikut hover/fokus (CSS); open = dipaksa terbuka (ketuk); closed = ditutup Esc sampai mouse/fokus pergi.
  const [mode, setMode] = useState<"auto" | "open" | "closed">("auto");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMode("closed");
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setMode("auto");
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  return (
    <span
      ref={rootRef}
      className="info-tip inline-flex"
      data-mode={mode}
      onPointerLeave={() => mode === "closed" && setMode("auto")}
      onBlur={() => setMode("auto")}
    >
      <button
        type="button"
        aria-label={label}
        aria-describedby={id}
        aria-expanded={mode === "open"}
        onClick={() => setMode((m) => (m === "open" ? "closed" : "open"))}
        className="info-tip-tombol flex h-6 w-6 items-center justify-center rounded-full text-ink-muted hover:text-berry-700"
      >
        <InformationCircleIcon className="h-4 w-4" aria-hidden />
      </button>
      <span role="tooltip" id={id} className="info-tip-isi">
        {children}
      </span>
    </span>
  );
}
