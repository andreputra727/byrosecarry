/**
 * Skeleton tabel (SPEC § 7.8): disiapkan di HTML tetapi tersembunyi. Baru tampil (menutupi isi tabel, kepala tetap)
 * saat kartu induk [data-muat-tabel] diberi aria-busy oleh progress bar navigasi.
 */
export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="tabel-skeleton" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4">
          <div className="skeleton h-4 w-24" />
          <div className="skeleton h-4 flex-1" />
          <div className="skeleton hidden h-4 w-28 md:block" />
          <div className="skeleton h-8 w-20" />
        </div>
      ))}
    </div>
  );
}
