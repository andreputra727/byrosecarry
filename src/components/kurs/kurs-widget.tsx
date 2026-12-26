"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CurrencyYenIcon, PencilIcon } from "@heroicons/react/24/outline";
import { Badge } from "@/components/ui/badge";
import { formatKurs } from "@/lib/format";
import type { KursView } from "@/lib/kurs/config";
import { KursForm } from "./kurs-form";

const FALLBACK = "Mode Fallback: Kurs Terakhir";

const fallbackTitle = (kurs: KursView) =>
  kurs.rate
    ? `API kurs gagal diakses. Sistem memakai kurs terakhir yang tersimpan (${kurs.asal}).`
    : "API kurs gagal diakses dan belum ada kurs tersimpan.";

function YenBubble() {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blush text-berry">
      <CurrencyYenIcon className="h-4 w-4" aria-hidden />
    </span>
  );
}

/** Chip kurs lengkap untuk layar ≥ 1280px. Admin bisa membuka popover Kurs Manual. */
export function KursChip({ kurs, isAdmin }: { kurs: KursView; isAdmin: boolean }) {
  const [edit, setEdit] = useState(false);
  const [saving, setSaving] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverId = useId();

  useEffect(() => {
    if (!edit) return;
    rootRef.current?.querySelector<HTMLInputElement>("#kurs-rate")?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setEdit(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setEdit(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [edit]);

  return (
    <div ref={rootRef} className="relative hidden items-center gap-2 whitespace-nowrap text-sm xl:flex">
      <div className="kurs-chip flex items-center gap-2 rounded-full py-1 ps-1 pe-3">
        <YenBubble />
        {kurs.rate ? (
          <span className="leading-tight">
            <span className={`block font-semibold tabular-nums text-gray-900 ${saving ? "skeleton text-transparent" : ""}`}>
              ¥1 = {formatKurs(kurs.rate)}
            </span>
            {kurs.fallback ? (
              // Badge di dalam chip agar judul halaman di topbar tidak terpotong.
              <Badge variant="jasmine" className="text-[11px]! leading-4!" title={fallbackTitle(kurs)}>
                {FALLBACK}
              </Badge>
            ) : (
              <span className="block text-[11px] tabular-nums text-gray-600">{kurs.asal}</span>
            )}
          </span>
        ) : (
          <span className="text-gray-600">Kurs belum tersedia</span>
        )}
        {isAdmin && (
          <button
            ref={buttonRef}
            type="button"
            onClick={() => setEdit((value) => !value)}
            aria-expanded={edit}
            aria-controls={popoverId}
            title="Ubah kurs manual"
            aria-label="Ubah kurs manual"
            className="-me-1 ms-1 flex h-8 w-8 items-center justify-center rounded-full text-berry hover:bg-blush hover:text-berry-700"
          >
            <PencilIcon className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>

      {kurs.fallback && !kurs.rate && (
        <Badge variant="jasmine" title={fallbackTitle(kurs)}>
          {FALLBACK}
        </Badge>
      )}

      {isAdmin && (
        // Tetap terpasang saat tertutup, supaya pesan error dari server bisa ditampilkan lagi.
        <div
          id={popoverId}
          hidden={!edit}
          className="menu-muncul menu-kaca absolute inset-e-0 top-full z-50 mt-2 w-72 p-4 whitespace-normal"
        >
          <div className="mb-3">
            <p className="card-title">Kurs Manual</p>
            <p className="card-subtitle">Khusus admin</p>
          </div>
          <KursForm
            key={kurs.rate ?? "kosong"}
            variant="popover"
            rate={kurs.rate}
            onPendingChange={(pending) => {
              setSaving(pending);
              if (pending) setEdit(false);
            }}
            onError={() => setEdit(true)}
          />
        </div>
      )}
    </div>
  );
}

/** Kapsul ringkas untuk layar < 1280px: hanya angka. Detail dan ubah kurs ada di menu akun. */
export function KursCapsule({ kurs }: { kurs: KursView }) {
  return (
    <span
      title={kurs.fallback ? FALLBACK : "Kurs saat ini"}
      className="kapsul flex h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-gray-900 max-sm:max-w-24 max-sm:text-center max-sm:leading-tight sm:whitespace-nowrap sm:ps-1.5 xl:hidden"
    >
      {/* HP sempit: ikon ¥ disembunyikan agar topbar muat di layar 390px */}
      <span className="hidden sm:flex">
        <YenBubble />
      </span>
      {kurs.rate ? (
        <span className="whitespace-nowrap tabular-nums">
          <span className="sr-only">Kurs saat ini: ¥1 = </span>
          {formatKurs(kurs.rate)}
        </span>
      ) : (
        <span>Kurs belum ada</span>
      )}
      {kurs.fallback && (
        <>
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-jasmine ring-2 ring-white" aria-hidden />
          <span className="sr-only">{FALLBACK}</span>
        </>
      )}
    </span>
  );
}

/** Bagian kurs di menu akun, hanya tampil di layar < 1280px. */
export function KursMenuSection({ kurs, isAdmin, onSaved }: { kurs: KursView; isAdmin: boolean; onSaved: () => void }) {
  return (
    <div className="border-b border-ink/10 px-4 py-2 xl:hidden">
      <p className="text-xs text-gray-600">Kurs saat ini</p>
      <p className="text-sm font-semibold tabular-nums text-berry-700">
        {kurs.rate ? `¥1 = ${formatKurs(kurs.rate)}` : "Belum tersedia"}
      </p>
      {kurs.fallback && (
        <Badge variant="jasmine" className="mt-1">
          {FALLBACK}
        </Badge>
      )}
      {isAdmin && <KursForm key={kurs.rate ?? "kosong"} variant="menu" rate={kurs.rate} onSaved={onSaved} />}
    </div>
  );
}
