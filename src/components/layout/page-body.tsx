import type { ReactNode } from "react";

/**
 * Badan halaman (SPEC § 11.14): tepi kiri/kanan sama dengan topbar dan judul halaman, lebar konten sama, dan
 * jarak antar panel seragam di semua halaman (16px di HP, 24px mulai 640px).
 */
export function PageBody({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className="halaman">
      <div className={`halaman-isi ${className}`}>{children}</div>
    </div>
  );
}
