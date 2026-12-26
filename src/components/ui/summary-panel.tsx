import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ArrowDownIcon, ArrowUpIcon } from "@heroicons/react/16/solid";
import { ArrowUpRightIcon } from "@heroicons/react/24/outline";
import { numberFormat } from "@/lib/format";
import { type CountFormat, CountUp } from "./count-up";

// Panel ringkasan (SPEC § 11.14): satu panel kaca, kolom dipisah garis tipis, tanpa kotak ikon dan tanpa pil.
// Hierarki teks sama di semua halaman: label kecil ink-muted, angka besar ink, teks pendukung kecil ink-muted.
// Dipakai Dashboard, Tabel Pesanan, dan Daftar Pelanggan.

export type RingkasanKolom = {
  key: string;
  label: string;
  /** Tombol ⓘ di samping label (InfoTip). */
  info?: ReactNode;
  /** Teks angka akhir, sudah diformat. */
  value: string;
  /** Angka untuk count-up (Dashboard); tanpa ini angka langsung tampil. */
  count?: { value: number; format: CountFormat };
  /** Kolom utama: angka lebih besar. */
  besar?: boolean;
  /** Teks pendukung dari data asli. */
  note?: ReactNode;
  /** Isi tambahan di dasar kolom (sparkline). */
  extra?: ReactNode;
  /** Seluruh kolom menjadi tautan. `hrefLabel` dibacakan pembaca layar setelah isi kolom. */
  href?: string;
  hrefLabel?: string;
};

/** Posisi tiap kolom di tampilan 2 kolom: selebar penuh, di baris pertama, atau di kolom kanan. */
function tataDuaKolom(columns: RingkasanKolom[], firstFull: boolean) {
  const cells: { kolom: RingkasanKolom; full: boolean; atas: boolean; kanan: boolean }[] = [];
  let col = 0;
  let row = 0;
  for (const [i, kolom] of columns.entries()) {
    const full = (firstFull && i === 0) || (i === columns.length - 1 && col === 0);
    cells.push({ kolom, full, atas: row === 0, kanan: !full && col === 1 });
    if (full || col === 1) {
      col = 0;
      row += 1;
    } else {
      col = 1;
    }
  }
  return cells;
}

/**
 * Perkiraan lebar teks angka dalam em (Instrument Sans tebal, tabular-nums), sedikit dilebihkan. Dipakai CSS untuk
 * mengecilkan angka yang terlalu panjang bagi kolomnya, tanpa mengukur di browser.
 */
export function lebarTeks(teks: string) {
  let em = 0;
  for (const huruf of teks) em += /[.,\s]/.test(huruf) ? 0.27 : 0.64;
  return Math.max(1, Math.round(em * 100) / 100);
}

function Isi({ kolom }: { kolom: RingkasanKolom }) {
  return (
    <>
      <div className="ringkasan-label">
        <p>{kolom.label}</p>
        {kolom.info}
      </div>
      <p
        className="ringkasan-nilai"
        data-besar={kolom.besar ? "" : undefined}
        style={{ "--lebar-teks": lebarTeks(kolom.value) } as CSSProperties}
      >
        {kolom.count ? (
          <CountUp value={kolom.count.value} format={kolom.count.format} text={kolom.value} />
        ) : (
          kolom.value
        )}
      </p>
      {kolom.note && <p className="ringkasan-catatan">{kolom.note}</p>}
      {kolom.extra}
    </>
  );
}

export function RingkasanPanel({
  columns,
  lebar,
  firstFull = false,
  reveal,
}: {
  columns: RingkasanKolom[];
  /** Perbandingan lebar kolom saat satu baris, mis. [1.45, 1.45, 1, 1, 1]. Bawaan: sama lebar. */
  lebar?: number[];
  /** Tampilan 2 kolom (HP): kolom pertama selebar penuh. */
  firstFull?: boolean;
  /** Urutan kemunculan bertahap di Dashboard (data-reveal). */
  reveal?: number;
}) {
  // Tampilan 2 kolom: kolom pertama bisa selebar penuh, dan kolom terakhir yang sendirian juga selebar penuh.
  // Saat panel cukup lebar (container query di globals.css) semuanya menjadi satu baris.
  const cells = tataDuaKolom(columns, firstFull);
  const bobot = columns.map((_, i) => lebar?.[i] ?? 1);
  const total = bobot.reduce((a, b) => a + b, 0);

  return (
    <section
      aria-label="Ringkasan"
      className="ringkasan card p-0!"
      data-reveal={reveal === undefined ? undefined : ""}
      style={reveal === undefined ? undefined : ({ "--i": reveal } as CSSProperties)}
    >
      <div
        className="ringkasan-grid"
        data-jumlah={columns.length}
        style={{ "--ringkasan-kolom": bobot.map((b) => `minmax(0, ${b}fr)`).join(" ") } as CSSProperties}
      >
        {cells.map(({ kolom, full, atas, kanan }, i) => (
          <div
            key={kolom.key}
            className="ringkasan-sel"
            data-kolom={kolom.key}
            data-penuh={full ? "" : undefined}
            data-atas={atas ? "" : undefined}
            data-kanan={kanan ? "" : undefined}
            style={{ "--bagian-baris": (bobot[i] / total).toFixed(4) } as CSSProperties}
          >
            {kolom.href ? (
              <Link href={kolom.href} className="ringkasan-isi ringkasan-tautan group">
                <Isi kolom={kolom} />
                {kolom.hrefLabel && <span className="sr-only">, {kolom.hrefLabel}</span>}
                <ArrowUpRightIcon
                  className="absolute inset-e-4 top-4 h-4 w-4 text-ink-muted transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-berry-700"
                  aria-hidden
                />
              </Link>
            ) : (
              <div className="ringkasan-isi">
                <Isi kolom={kolom} />
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Tren dalam kalimat biasa, tanpa pil: panah kecil + "naik 12,5%" / "turun 12,5%" berwarna, lalu
 * "dari bulan lalu" ink-muted. Tidak berubah: "Sama dengan bulan lalu". Persen bulat tanpa ",0".
 */
export function Tren({ persen, pembanding = "bulan lalu" }: { persen: number; pembanding?: string }) {
  const nilai = Math.abs(persen);
  const desimal = Math.round(nilai * 10) % 10 === 0 ? 0 : 1;
  if (Math.round(nilai * 10) === 0) return <>Sama dengan {pembanding}</>;
  const naik = persen > 0;
  const Panah = naik ? ArrowUpIcon : ArrowDownIcon;
  return (
    <>
      <span className={`inline-flex items-center gap-0.5 font-semibold ${naik ? "text-success-700" : "text-red-700"}`}>
        <Panah className="h-3 w-3" aria-hidden />
        {naik ? "naik" : "turun"} {numberFormat(nilai, desimal)}%
      </span>{" "}
      dari {pembanding}
    </>
  );
}
