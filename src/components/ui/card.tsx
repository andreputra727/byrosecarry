import type { CSSProperties, ReactNode } from "react";

/**
 * Kartu = panel kaca (STYLE.md § Gaya glass). Judul cukup teks, tanpa kotak ikon (SPEC § 11.14).
 * `pekat`: kaca pekat untuk isi padat (form, rincian); kartu berisi tabel/form otomatis pekat lewat CSS.
 * `angkat`: naik 2px saat disorot (kartu grafik).
 */
export function Card({
  title,
  subtitle,
  actions,
  id,
  className = "",
  pekat = false,
  angkat = false,
  reveal,
  children,
}: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  id?: string;
  className?: string;
  pekat?: boolean;
  angkat?: boolean;
  /** Urutan kemunculan bertahap di Dashboard (data-reveal). */
  reveal?: number;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={`card ${pekat ? "card-pekat" : ""} ${angkat ? "card-angkat" : ""} ${className}`}
      data-reveal={reveal === undefined ? undefined : ""}
      style={reveal === undefined ? undefined : ({ "--i": reveal } as CSSProperties)}
    >
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          {title && (
            <div className="min-w-0">
              <h2 className="card-title">{title}</h2>
              {subtitle && <p className="card-subtitle">{subtitle}</p>}
            </div>
          )}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
