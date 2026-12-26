import type { CSSProperties } from "react";
import Link from "next/link";
import type Decimal from "decimal.js";
import { CountUp } from "@/components/ui/count-up";
import { formatIdr, formatInt } from "@/lib/format";
import { STATUS_BAYAR, type StatusBayar } from "@/lib/order/status";

// Status Pembayaran (SPEC § 11.14): diagram lingkaran (donut) SVG + daftar baris. Digambar di server tanpa
// library grafik, jadi Dashboard tim tidak mengunduh kode grafik. Angkanya ada di daftar; donut aria-hidden.
// Total tagihan bukan profit, aman untuk tim.
// Bentuk: cincin tebal, segmen bersudut sedikit membulat dengan celah. Tengah: persen Lunas; saat status disorot,
// tengah berganti ke persen status itu. Gerak (globals.css): cincin tersapu searah jarum jam sekali saat halaman
// dibuka; saat data berubah bentuk segmen bergeser halus dari nilai lama.

/** Warna = warna titik status bayar di tabel (caramel dan jasmine hanya sebagai isian, bukan teks). */
const WARNA: Record<StatusBayar, { titik: string; isi: string }> = {
  BELUM_LUNAS: { titik: "bg-jasmine", isi: "fill-jasmine stroke-jasmine" },
  DP: { titik: "bg-caramel", isi: "fill-caramel stroke-caramel" },
  LUNAS: { titik: "bg-success", isi: "fill-success stroke-success" },
  DIBATALKAN: { titik: "bg-gray-300", isi: "fill-gray-300 stroke-gray-300" },
  REFUNDED: { titik: "bg-gray-700", isi: "fill-gray-700 stroke-gray-700" },
};

export type StatusBayarRow = { kode: StatusBayar; jumlah: number; tagihan: Decimal };

const href = (kode: StatusBayar) => `/orders?status_bayar=${kode}`;

// Geometri donut (satuan viewBox 120, pusat 60): jari-jari luar 56, dalam 34 (tebal 22), sudut membulat 4,
// celah 3,5 di garis tengah cincin.
const PUSAT = 60;
const LUAR = 56;
const DALAM = 34;
const SUDUT = 4;
const CELAH = 3.5;
const TENGAH = (LUAR + DALAM) / 2;

const titik = (r: number, a: number) =>
  `${(PUSAT + r * Math.cos(a)).toFixed(2)} ${(PUSAT + r * Math.sin(a)).toFixed(2)}`;

/**
 * Path satu segmen: sektor cincin yang dikecilkan sebesar SUDUT di semua sisi, lalu digaris tepi selebar
 * 2 × SUDUT dengan sambungan bulat (CSS), jadi sudutnya membulat berjari-jari SUDUT dan ukurannya kembali penuh.
 * Sudut dalam radian, 0 = jam 12, searah jarum jam.
 */
export function pathSegmen(mulai: number, akhir: number) {
  const ro = LUAR - SUDUT;
  const ri = DALAM + SUDUT;
  const tengahSegmen = (mulai + akhir) / 2;
  // Sisi lurus segmen menyusut SUDUT; segmen yang sangat kecil menjadi garis tipis di tengahnya.
  const potong = (r: number) => Math.min(SUDUT / r, (akhir - mulai) / 2);
  const [o0, o1] = [mulai + potong(ro), akhir - potong(ro)];
  const [i0, i1] = [mulai + potong(ri), akhir - potong(ri)];
  const besar = o1 - o0 > Math.PI ? 1 : 0;
  const geser = -Math.PI / 2;
  if (o1 <= o0) return `M ${titik(ro, tengahSegmen + geser)} L ${titik(ri, tengahSegmen + geser)} Z`;
  return [
    `M ${titik(ro, o0 + geser)}`,
    `A ${ro} ${ro} 0 ${besar} 1 ${titik(ro, o1 + geser)}`,
    `L ${titik(ri, i1 + geser)}`,
    `A ${ri} ${ri} 0 ${besar} 0 ${titik(ri, i0 + geser)}`,
    "Z",
  ].join(" ");
}

/** Cincin penuh (satu status saja): tanpa celah dan tanpa sudut. */
const CINCIN_PENUH = [
  `M ${PUSAT} ${PUSAT - LUAR + SUDUT} A ${LUAR - SUDUT} ${LUAR - SUDUT} 0 1 1 ${PUSAT} ${PUSAT + LUAR - SUDUT}`,
  `A ${LUAR - SUDUT} ${LUAR - SUDUT} 0 1 1 ${PUSAT} ${PUSAT - LUAR + SUDUT} Z`,
  `M ${PUSAT} ${PUSAT - DALAM - SUDUT} A ${DALAM + SUDUT} ${DALAM + SUDUT} 0 1 0 ${PUSAT} ${PUSAT + DALAM + SUDUT}`,
  `A ${DALAM + SUDUT} ${DALAM + SUDUT} 0 1 0 ${PUSAT} ${PUSAT - DALAM - SUDUT} Z`,
].join(" ");

/** Segmen tiap status yang ada isinya: path, rentang sudut (derajat, untuk tes & transisi), urutan. */
export function segmenDonut(rows: StatusBayarRow[], total: number) {
  const terisi = rows.filter((row) => row.jumlah > 0);
  const celah = terisi.length > 1 ? CELAH / TENGAH : 0;
  let awal = 0;
  return terisi.map((row) => {
    const penuh = (row.jumlah / total) * 2 * Math.PI;
    const d = terisi.length === 1 ? CINCIN_PENUH : pathSegmen(awal + celah / 2, awal + penuh - celah / 2);
    awal += penuh;
    return { kode: row.kode, jumlah: row.jumlah, d, derajat: Math.round((penuh * 180) / Math.PI) };
  });
}

export function StatusBayarBar({ rows, total }: { rows: StatusBayarRow[]; total: number }) {
  const persen = (jumlah: number) => (total ? Math.round((jumlah / total) * 100) : 0);
  const segmen = total ? segmenDonut(rows, total) : [];
  const lunas = persen(rows.find((row) => row.kode === "LUNAS")?.jumlah ?? 0);

  return (
    <div className="status-bayar flex flex-1 flex-col">
      <div className="donat" data-testid="status-donat">
        <svg viewBox="0 0 120 120" aria-hidden>
          {/* Penyapu: cincin putih di mask yang memanjang searah jarum jam sekali saat halaman dibuka. */}
          <defs>
            <mask id="donat-sapu" maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120">
              <circle className="donat-sapu" cx={PUSAT} cy={PUSAT} r={TENGAH} pathLength={100} />
            </mask>
          </defs>
          <circle className="donat-jalur" cx={PUSAT} cy={PUSAT} r={TENGAH} />
          <g mask="url(#donat-sapu)">
            {segmen.map((s) => (
              <path
                key={s.kode}
                className={`donat-segmen ${WARNA[s.kode].isi}`}
                data-kode={s.kode}
                data-derajat={s.derajat}
                d={s.d}
                style={{ d: `path("${s.d}")` } as CSSProperties}
              >
                <title>{`${STATUS_BAYAR[s.kode]}: ${formatInt(s.jumlah)} pesanan (${persen(s.jumlah)}%)`}</title>
              </path>
            ))}
          </g>
        </svg>
        {/* Tengah: persen Lunas; saat satu status disorot (segmen atau barisnya) berganti ke status itu. */}
        <div className="donat-tengah">
          <p className="donat-info" data-utama>
            <strong className="donat-angka">
              <CountUp value={lunas} format="int" text={formatInt(lunas)} />%
            </strong>
            <span className="donat-ket">lunas dari {formatInt(total)} pesanan</span>
          </p>
          {segmen.map((s) => (
            <p key={s.kode} className="donat-info" data-kode={s.kode}>
              <strong className="donat-angka">{persen(s.jumlah)}%</strong>
              <span className="donat-ket">{STATUS_BAYAR[s.kode]}</span>
            </p>
          ))}
        </div>
      </div>

      <ul className="-mx-2.5 mt-5 flex flex-1 flex-col justify-between gap-0.5">
        {rows.map((row) => (
          <li key={row.kode}>
            <Link href={href(row.kode)} data-kode={row.kode} className="status-baris">
              <span className={`status-kotak self-center ${WARNA[row.kode].titik}`} aria-hidden />
              <span className="truncate text-sm font-medium text-gray-800" title={STATUS_BAYAR[row.kode]}>
                {STATUS_BAYAR[row.kode]}
              </span>
              <span className="text-end text-sm font-semibold text-ink">
                {formatInt(row.jumlah)}
                <span className="sr-only"> pesanan,</span>
              </span>
              <span className="text-end text-xs text-ink-muted">{persen(row.jumlah)}%</span>
              <span className="col-span-3 col-start-2 text-xs text-ink-muted">
                <span className="sr-only">total tagihan </span>
                {formatIdr(row.tagihan)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
