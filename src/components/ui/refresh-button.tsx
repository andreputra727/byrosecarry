"use client";

import { useEffect, useEffectEvent, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowPathIcon } from "@heroicons/react/24/outline";

const JAM_WIB = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Data dianggap basi setelah 30 detik: tab yang aktif kembali memuat ulang sendiri. */
export const BASI_MS = 30_000;

/**
 * Tombol ↻ Muat ulang (SPEC § 11.9) di Tabel Pesanan dan Daftar Pelanggan.
 * Memuat ulang data halaman tanpa reload penuh: URL (filter, tab, pencarian, halaman) tidak berubah, kartu ringkasan
 * dan angka di pil ikut diperbarui. Selama memuat, tombol berputar dan tabel menampilkan skeleton.
 * Otomatis memuat ulang saat tab browser aktif kembali bila data sudah lebih dari 30 detik. Tidak ada refresh berkala.
 * `renderedAt` = waktu server membuat halaman (ISO), dipakai untuk keterangan "Diperbarui HH.MM" WIB.
 */
export function RefreshButton({ renderedAt }: { renderedAt: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Waktu (jam browser) data terakhir diterima; jam server dan browser tim lewat Tailscale bisa berbeda.
  const lastUpdated = useRef(0);

  useEffect(() => {
    lastUpdated.current = Date.now();
  }, [renderedAt]);

  // Skeleton tabel: kartu [data-muat-tabel] diberi aria-busy selama memuat (sama dengan navigasi filter).
  useEffect(() => {
    const card = buttonRef.current?.closest("[data-muat-tabel]");
    if (!card) return;
    if (pending) card.setAttribute("aria-busy", "true");
    else card.removeAttribute("aria-busy");
  }, [pending]);

  const refresh = () => startTransition(() => router.refresh());

  const onVisible = useEffectEvent(() => {
    if (document.visibilityState !== "visible" || pending) return;
    if (Date.now() - lastUpdated.current > BASI_MS) refresh();
  });

  useEffect(() => {
    const listener = () => onVisible();
    document.addEventListener("visibilitychange", listener);
    return () => document.removeEventListener("visibilitychange", listener);
  }, []);

  const jam = JAM_WIB.format(new Date(renderedAt)).replace(":", ".");

  return (
    <div className="flex items-center gap-2">
      <button
        ref={buttonRef}
        type="button"
        onClick={refresh}
        disabled={pending}
        aria-busy={pending}
        title="Muat ulang data"
        aria-label="Muat ulang data"
        className="btn-ghost h-10 w-10 shrink-0 p-0 max-sm:min-w-11"
      >
        <ArrowPathIcon className={`h-5 w-5 ${pending ? "animate-spin" : ""}`} aria-hidden />
      </button>
      <p className="text-xs whitespace-nowrap text-gray-600" role="status" data-testid="diperbarui">
        {pending ? "Memuat…" : `Diperbarui ${jam}`}
      </p>
    </div>
  );
}
