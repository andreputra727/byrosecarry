// Sparkline mini 6 bulan untuk panel ringkasan (SPEC § 11.14): SVG statis dari server, tanpa library, tanpa sumbu.
// Hiasan pendukung saja: nilainya dibacakan lewat teks sr-only, gambarnya aria-hidden.
// Gerak (globals.css): garis tergambar kiri → kanan sekali saat halaman dibuka, lalu titik bulan berjalan muncul.
// Saat data berubah, bentuk garis dan posisi titik bergeser halus dari nilai lama (bukan digambar ulang dari nol).

const W = 100;
const H = 32;
const PAD = 3;

export function Sparkline({
  values,
  tone,
  id,
  description,
}: {
  values: number[];
  /** caramel = area + garis (Uang masuk), pinkmist = garis (Profit). */
  tone: "caramel" | "pinkmist";
  /** Id unik gradasi di halaman. */
  id: string;
  /** Nilai per bulan untuk pembaca layar. */
  description: string;
}) {
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  const x = (i: number) => (values.length < 2 ? W : (i / (values.length - 1)) * W);
  const y = (v: number) => PAD + (1 - (v - min) / span) * (H - 2 * PAD);
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
  const last = values.length - 1;

  return (
    <div className={`sparkline sparkline-${tone} relative mt-auto h-8 w-full pt-1`}>
      <span className="sr-only">{description}</span>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="sparkline-gambar h-full w-full overflow-visible"
        aria-hidden
      >
        {tone === "caramel" && (
          <>
            <defs>
              <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-caramel)" stopOpacity="0.55" />
                <stop offset="100%" stopColor="var(--color-caramel)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={`${line} L${x(last)},${H} L${x(0)},${H} Z`} fill={`url(#${id})`} />
          </>
        )}
        <path
          d={line}
          fill="none"
          stroke={tone === "caramel" ? "var(--color-caramel)" : "var(--color-pinkmist)"}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {/* Titik bulan berjalan: HTML, supaya tetap bulat walau SVG ditarik melebar */}
      <span
        className="sparkline-titik absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-berry ring-2 ring-white"
        // SVG setinggi 1,75rem dimulai 0,25rem dari atas wadah (pt-1).
        style={{ left: `${x(last)}%`, top: `calc(0.25rem + ${((y(values[last] ?? 0) / H) * 1.75).toFixed(3)}rem)` }}
        aria-hidden
      />
    </div>
  );
}
