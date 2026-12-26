"use client";

import { type KeyboardEvent, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  CategoryScale,
  Chart as ChartJS,
  type ChartData,
  type ChartOptions,
  Filler,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  type Scale,
  type ScriptableContext,
  Tooltip,
} from "chart.js";
import { Chart } from "react-chartjs-2";
import { angkaSumbu, rupiah, singkat, sumbuRupiah } from "./chart-axes";
import { applyChartDefaults, kurangiGerak, token, tokenAlpha } from "./chart-theme";
import {
  AKHIR_MASUK,
  DURASI_UBAH,
  type Gerak,
  LEBAR_SUMBU,
  OMSET,
  PROFIT,
  buatGerak,
  buatPlugin,
  pendamping,
} from "./omset-chart-gerak";

// Grafik Omset & Profit per bulan (SPEC § 7.9, § 11.14), KHUSUS ADMIN. Modul ini hanya diunduh bila grafiknya
// dirender. Satu sumbu Rupiah: garis Omset berry utuh dengan area bergradasi, garis Profit berry-700 putus-putus,
// keduanya monotone (lengkung tidak melewati titik datanya). Pita "Bulan ini" menandai bulan yang belum selesai.

ChartJS.register(LineController, LineElement, PointElement, Filler, CategoryScale, LinearScale, Tooltip);

export type MonthlyPoint = { label: string; omset: number; profit: number };
type Grafik = ChartJS<"line", number[], string>;

const lebarSumbu = (scale: Scale) => {
  scale.width = LEBAR_SUMBU;
};

/** Area di bawah garis: warna seri di atas, memudar ke transparan di dasar grafik. */
const area = (nama: string, atas: number) => (ctx: ScriptableContext<"line">) => {
  const { ctx: canvas, chartArea } = ctx.chart;
  if (!chartArea) return tokenAlpha(nama, atas / 2);
  const gradient = canvas.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
  gradient.addColorStop(0, tokenAlpha(nama, atas));
  gradient.addColorStop(1, tokenAlpha(nama, 0));
  return gradient;
};

/** Garis bersama: monotone, tanpa titik kecuali saat disorot. */
const GAYA_GARIS = {
  cubicInterpolationMode: "monotone" as const,
  tension: 0,
  borderCapStyle: "round" as const,
  borderJoinStyle: "round" as const,
  pointRadius: 0,
  pointHitRadius: 12,
  pointHoverRadius: 5,
  pointHoverBorderWidth: 2,
  clip: 8,
};

/** Data grafik: Omset (indeks 0, di depan) dan Profit (indeks 1). */
function bangunData(points: MonthlyPoint[], gerak: Gerak): ChartData<"line", number[], string> {
  // Masuk: garis langsung di tempatnya dan "digambar" kiri → kanan (plugin). Sesudahnya: bergeser halus.
  const animation = { duration: () => (gerak.selesai ? DURASI_UBAH : 0) };
  return {
    labels: points.map((m) => m.label),
    datasets: [
      {
        label: "Omset (nilai pesanan)",
        order: 0,
        data: points.map((m) => m.omset),
        ...GAYA_GARIS,
        borderColor: token("berry"),
        borderWidth: 2.5,
        backgroundColor: area("berry", 0.2),
        fill: "origin",
        pointHoverBackgroundColor: token("berry"),
        pointHoverBorderColor: token("white"),
        animation,
      },
      {
        label: "Profit (estimasi)",
        order: 1,
        data: points.map((m) => m.profit),
        ...GAYA_GARIS,
        borderColor: token("berry-700"),
        borderWidth: 2,
        borderDash: [5, 5],
        backgroundColor: area("berry-700", 0.07),
        fill: "origin",
        pointHoverBackgroundColor: token("white"),
        pointHoverBorderColor: token("berry-700"),
        animation,
      },
    ],
  };
}

/** Tooltip sebagai kartu HTML kecil (bulan, Omset, Profit) di samping garis bantu. */
function tampilkanTip(chart: Grafik, tip: HTMLElement, index: number) {
  const isi = tip.querySelectorAll<HTMLElement>("[data-isi]");
  const n = chart.data.datasets[OMSET].data.length;
  isi[0].textContent = `${chart.data.labels?.[index] ?? ""}${index === n - 1 ? " · bulan ini" : ""}`;
  isi[1].textContent = rupiah(Number(chart.data.datasets[OMSET].data[index] ?? 0));
  isi[2].textContent = rupiah(Number(chart.data.datasets[PROFIT].data[index] ?? 0));
  const titik = chart.getDatasetMeta(OMSET).data[index];
  if (!titik) return;
  const area = chart.chartArea;
  const lebar = tip.offsetWidth;
  // Paruh kiri grafik: kartu di kanan garis bantu. Paruh kanan: di kiri.
  const diKanan = index < n / 2 && titik.x + 14 + lebar <= area.right;
  const kiri = diKanan ? titik.x + 14 : titik.x - 14 - lebar;
  tip.style.transform = `translate(${Math.round(Math.max(area.left, kiri))}px, ${Math.round(area.top + 24)}px)`;
  tip.setAttribute("data-tampil", "");
}

function bangunOpsi(points: MonthlyPoint[], reduce: boolean): ChartOptions<"line"> {
  const sumbu = sumbuRupiah(points.flatMap((m) => [m.omset, m.profit]));
  const kisi = tokenAlpha("ink", 0.07);
  const kisiNol = tokenAlpha("ink", 0.2);

  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: reduce ? false : { easing: "easeOutCubic" },
    interaction: { mode: "index", intersect: false },
    layout: { padding: { top: 8, right: 4 } },
    plugins: {
      legend: { display: false },
      tooltip: {
        enabled: false,
        external({ chart, tooltip }) {
          const el = pendamping(chart, ".grafik-tip");
          if (!el) return;
          const index = tooltip.dataPoints?.[0]?.dataIndex;
          if (tooltip.opacity === 0 || index === undefined) el.removeAttribute("data-tampil");
          else tampilkanTip(chart as Grafik, el, index);
        },
      },
    },
    scales: {
      // Nama bulan saja; tahun ada di tooltip dan aria-label. Tiap bulan satu kolom sama lebar, titik di tengahnya,
      // jadi pita "Bulan ini" selebar satu kolom utuh (tidak terpotong di tepi).
      x: {
        offset: true,
        grid: { display: false },
        border: { display: false },
        ticks: {
          maxRotation: 0,
          autoSkipPadding: 8,
          padding: 8,
          color: token("ink-muted"),
          callback(value) {
            return this.getLabelForValue(Number(value)).split(" ")[0];
          },
        },
      },
      // Satu sumbu Rupiah, angka abu tenang; angka dan garis kisi hanya di kelipatan langkah.
      y: {
        min: sumbu.min,
        max: sumbu.max,
        afterFit: lebarSumbu,
        afterBuildTicks: (scale) => {
          scale.ticks = angkaSumbu(sumbu).map((value) => ({ value }));
        },
        border: { display: false },
        grid: { drawTicks: false, color: (ctx) => (ctx.tick.value === 0 ? kisiNol : kisi) },
        ticks: {
          padding: 10,
          color: token("ink-muted"),
          font: { size: 12, weight: 500 as const },
          callback: singkat,
        },
      },
    },
  };
}

// Splash setelah login: grafik baru dipasang (dan beranimasi) setelah splash hilang.
const splashSelesai = () => !document.documentElement.classList.contains("splash-aktif");
function pantauSplash(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

export default function OmsetChartImpl({ data, label }: { data: MonthlyPoint[]; label: string }) {
  const siap = useSyncExternalStore(pantauSplash, splashSelesai, () => false);
  return siap ? <GrafikOmset data={data} label={label} /> : null;
}

function GrafikOmset({ data, label }: { data: MonthlyPoint[]; label: string }) {
  const chartRef = useRef<Grafik | null>(null);
  const wadahRef = useRef<HTMLDivElement>(null);
  const suaraRef = useRef<HTMLParagraphElement>(null);

  // Keadaan animasi masuk dan plugin dibuat sekali per grafik: perubahan data tidak mengulang animasi masuk.
  const { gerak, plugins } = useMemo(() => {
    const gerak = buatGerak(kurangiGerak());
    return { gerak, plugins: [buatPlugin(gerak)] };
  }, []);

  // Data yang sama (mis. halaman dimuat ulang tanpa perubahan) tidak memicu update grafik.
  const kunci = JSON.stringify(data);
  const { chartData, options } = useMemo(() => {
    const points = JSON.parse(kunci) as MonthlyPoint[];
    applyChartDefaults();
    return { chartData: bangunData(points, gerak), options: bangunOpsi(points, kurangiGerak()) };
  }, [kunci, gerak]);

  // Animasi masuk: selama ±900 ms grafik digambar ulang tiap frame supaya garis terlihat tergambar kiri → kanan.
  // Hanya sekali; hover dan ubah ukuran tidak mengulanginya. data-siap di wadah menandai animasi masuk selesai.
  useEffect(() => {
    const chart = chartRef.current;
    const tandai = () => {
      gerak.selesaikan();
      wadahRef.current?.setAttribute("data-siap", "");
    };
    if (!chart || !gerak.mulai) {
      tandai();
      return;
    }
    let frame = 0;
    const tick = (now: number) => {
      if (now - gerak.mulai >= AKHIR_MASUK) tandai();
      chart.draw();
      if (!gerak.selesai) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [gerak]);

  /** Sorot satu bulan (garis bantu + tooltip), atau lepas sorotan bila null. */
  const sorot = (index: number | null, bacakan = false) => {
    const chart = chartRef.current;
    if (!chart) return;
    const n = chart.data.datasets[OMSET].data.length;
    if (index === null || n === 0) {
      chart.setActiveElements([]);
      chart.tooltip?.setActiveElements([], { x: 0, y: 0 });
    } else {
      const i = Math.min(n - 1, Math.max(0, index));
      const aktif = [
        { datasetIndex: OMSET, index: i },
        { datasetIndex: PROFIT, index: i },
      ];
      const titik = chart.getDatasetMeta(OMSET).data[i];
      chart.setActiveElements(aktif);
      chart.tooltip?.setActiveElements(aktif, { x: titik.x, y: titik.y });
      if (bacakan && suaraRef.current) {
        const omset = rupiah(Number(chart.data.datasets[OMSET].data[i] ?? 0));
        const profit = rupiah(Number(chart.data.datasets[PROFIT].data[i] ?? 0));
        suaraRef.current.textContent = `${chart.data.labels?.[i] ?? ""}: omset ${omset}, profit ${profit}`;
      }
    }
    chart.draw();
  };

  // HP: ketuk di luar grafik melepas sorotan (di kanvas sendiri Chart.js yang mengurus).
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (wadahRef.current?.contains(event.target as Node)) return;
      const chart = chartRef.current;
      if (!chart?.getActiveElements().length) return;
      chart.setActiveElements([]);
      chart.tooltip?.setActiveElements([], { x: 0, y: 0 });
      chart.draw();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const chart = chartRef.current;
    if (!chart) return;
    const n = chart.data.datasets[OMSET].data.length;
    const kini = chart.getActiveElements()[0]?.index;
    const tujuan: Record<string, number | null> = {
      ArrowLeft: kini === undefined ? n - 1 : kini - 1,
      ArrowRight: kini === undefined ? n - 1 : kini + 1,
      Home: 0,
      End: n - 1,
      Escape: null,
    };
    if (!(event.key in tujuan)) return;
    event.preventDefault();
    sorot(tujuan[event.key], true);
  };

  return (
    <div
      ref={wadahRef}
      className="absolute inset-0 rounded-xl"
      data-grafik
      role="group"
      tabIndex={0}
      aria-label="Grafik Omset vs Profit. Tekan panah kiri atau kanan untuk melihat angka tiap bulan."
      onKeyDown={onKeyDown}
      onFocus={(event) => event.currentTarget.matches(":focus-visible") && sorot(data.length - 1, true)}
      onBlur={() => sorot(null)}
    >
      <Chart ref={chartRef} type="line" data={chartData} options={options} plugins={plugins} role="img" aria-label={label} />
      <div className="grafik-tip" aria-hidden>
        <p className="grafik-tip-judul" data-isi />
        <p className="grafik-tip-baris">
          <span className="grafik-kunci-omset" />
          Omset
          <strong data-isi />
        </p>
        <p className="grafik-tip-baris">
          <span className="grafik-kunci-profit" />
          Profit
          <strong data-isi />
        </p>
      </div>
      {/* Navigasi keyboard dibacakan di sini; sorotan mouse tidak. */}
      <p ref={suaraRef} className="sr-only" aria-live="polite" />
    </div>
  );
}
