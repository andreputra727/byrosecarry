"use client";

import { useEffect, useRef } from "react";

// Count-up angka kartu Dashboard (SPEC § 7.8): naik dari 0 selama 600 ms setiap halaman dimuat, teks akhir sama
// persis dengan server, angka 0 tidak dianimasikan, menunggu splash bila ada. Kurangi gerak: nilai akhir langsung.
// Pembaca layar selalu membaca teks akhir (sr-only); yang bergerak hanya salinan aria-hidden.

export type CountFormat = "idr" | "yuan" | "int";

const FORMAT: Record<CountFormat, (n: number) => string> = {
  idr: (n) => `Rp ${Math.round(n).toLocaleString("id-ID")}`,
  yuan: (n) => `¥ ${n.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  int: (n) => Math.round(n).toLocaleString("id-ID"),
};

const DURATION = 600;

export function CountUp({ value, format = "int", text }: { value: number; format?: CountFormat; text: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const node = ref.current?.firstChild;
    if (!node || node.nodeType !== Node.TEXT_NODE) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !Number.isFinite(value) || value === 0) return;

    const fmt = FORMAT[format];
    // Teks node yang sama diubah (bukan diganti), jadi React tetap bisa memperbaruinya.
    const show = (n: number) => (node.nodeValue = fmt(n));
    const delay = document.documentElement.classList.contains("splash-aktif") ? 820 : 0;
    let frame = 0;
    show(0);
    const timer = setTimeout(() => {
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / DURATION);
        if (t < 1) {
          show(value * (1 - (1 - t) ** 3));
          frame = requestAnimationFrame(step);
        } else {
          node.nodeValue = text;
        }
      };
      frame = requestAnimationFrame(step);
    }, delay);

    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      node.nodeValue = text;
    };
  }, [value, format, text]);

  return (
    <>
      <span className="sr-only">{text}</span>
      <span ref={ref} aria-hidden data-countup={format}>
        {text}
      </span>
    </>
  );
}
