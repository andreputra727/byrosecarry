"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * Nama pelanggan di Tabel Pesanan: turun paling banyak 2 baris. Bila masih terpotong, nama lengkap tampil
 * sebagai tooltip saat disorot atau difokus (nama bisa difokus dengan Tab), dan Escape menyembunyikannya.
 * Pembaca layar selalu membaca nama lengkap karena pemotongan hanya visual.
 */
export function ClampedName({ name }: { name: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setClipped(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [name]);

  return (
    <span className="group relative block" onMouseLeave={() => setDismissed(false)}>
      <span
        ref={ref}
        tabIndex={clipped ? 0 : undefined}
        onKeyDown={(event) => event.key === "Escape" && setDismissed(true)}
        onBlur={() => setDismissed(false)}
        className="line-clamp-2 rounded-sm font-medium wrap-break-word text-gray-900"
      >
        {name}
      </span>
      {clipped && !dismissed && (
        <span
          aria-hidden
          data-tooltip
          className="pointer-events-none invisible absolute inset-s-0 top-full z-20 mt-1 w-max max-w-72 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium wrap-break-word text-white opacity-0 shadow-lg transition-opacity duration-150 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
        >
          {name}
        </span>
      )}
    </span>
  );
}
