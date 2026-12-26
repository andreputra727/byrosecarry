"use client";

import type { Chart as ChartJS, Plugin } from "chart.js";
import { token, tokenAlpha } from "./chart-theme";

// Gerak dan lapisan tambahan grafik Omset & Profit (SPEC § 11.14), sebagai satu plugin Chart.js:
// - pita "Bulan ini" di kolom bulan berjalan (angkanya belum final), dengan label bila muat;
// - kedua garis tergambar kiri → kanan sekali saat grafik dibuat (area gambar dipotong melebar);
// - garis bantu vertikal putus-putus pada bulan yang disorot.

/** Indeks dataset. Omset digambar di atas Profit. */
export const OMSET = 0;
export const PROFIT = 1;
/** Lebar tetap sumbu Y, jadi lebar area gambar tidak berubah-ubah. */
export const LEBAR_SUMBU = 52;

// Jadwal animasi masuk (ms sejak grafik dibuat). Semuanya selesai dalam ±900 ms.
const MULAI_GARIS = 80;
const DURASI_GARIS = 760;
export const DURASI_UBAH = 450;
export const AKHIR_MASUK = 900;

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/**
 * Keadaan animasi masuk satu grafik. Animasi masuk hanya sekali: setelah `selesai`, perubahan data bergeser
 * halus dari nilai lama. `reduce` (kurangi gerak): langsung dianggap selesai.
 */
export function buatGerak(reduce: boolean) {
  let mulai = 0;
  let selesai = reduce;
  return {
    /** Dipanggil saat grafik dibuat. */
    catatMulai() {
      mulai = reduce ? 0 : performance.now();
      selesai = reduce;
    },
    selesaikan() {
      selesai = true;
    },
    /** performance.now() saat grafik dibuat; 0 = tanpa animasi masuk. */
    get mulai() {
      return mulai;
    },
    get selesai() {
      return selesai;
    },
    /** Bagian garis yang sudah tergambar, 0–1. */
    progres(now = performance.now()) {
      if (selesai || !mulai) return 1;
      return easeOutCubic(Math.min(1, Math.max(0, (now - mulai - MULAI_GARIS) / DURASI_GARIS)));
    },
  };
}
export type Gerak = ReturnType<typeof buatGerak>;

/** Elemen HTML pendamping kanvas (tooltip): saudara kanvas di wadah yang sama. */
export const pendamping = (chart: ChartJS, selector: string) =>
  chart.canvas?.parentElement?.querySelector<HTMLElement>(selector) ?? null;

const LABEL_PITA = "Bulan ini";

export function buatPlugin(gerak: Gerak): Plugin<"line"> {
  let terpotong = false;
  return {
    id: "jastipGrafik",
    beforeInit() {
      gerak.catatMulai();
    },
    // Pita bulan berjalan + garis bantu, di belakang garis data.
    beforeDatasetsDraw(chart) {
      const { ctx, chartArea: area } = chart;
      const titik = chart.getDatasetMeta(OMSET).data;
      const n = titik.length;
      if (n >= 2) {
        // Satu kolom utuh berpusat di titik bulan terakhir (sumbu X ber-offset: tiap bulan punya kolom sama lebar).
        const kolom = titik[n - 1].x - titik[n - 2].x;
        const lebar = kolom - 8;
        const kiri = titik[n - 1].x - lebar / 2;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(kiri, area.top - 4, lebar, area.bottom - area.top + 8, 12);
        ctx.fillStyle = tokenAlpha("ink", 0.045);
        ctx.fill();
        ctx.font = `600 12px ${getComputedStyle(chart.canvas).fontFamily}`;
        ctx.textBaseline = "top";
        ctx.textAlign = "center";
        if (ctx.measureText(LABEL_PITA).width + 12 <= lebar) {
          ctx.fillStyle = token("ink-muted");
          ctx.fillText(LABEL_PITA, titik[n - 1].x, area.top + 6);
        }
        ctx.restore();
      }
      const aktif = chart.tooltip?.getActiveElements() ?? [];
      if (!aktif.length) return;
      const x = Math.round(aktif[0].element.x) + 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([3, 4]);
      ctx.moveTo(x, area.top);
      ctx.lineTo(x, area.bottom);
      ctx.lineWidth = 1;
      ctx.strokeStyle = tokenAlpha("ink", 0.35);
      ctx.stroke();
      ctx.restore();
    },
    beforeDatasetDraw(chart) {
      const p = gerak.progres();
      if (p >= 1) return;
      const { ctx, chartArea: area } = chart;
      ctx.save();
      ctx.beginPath();
      ctx.rect(area.left - 12, area.top - 12, (area.width + 24) * p, area.height + 24);
      ctx.clip();
      terpotong = true;
    },
    afterDatasetDraw(chart) {
      if (!terpotong) return;
      chart.ctx.restore();
      terpotong = false;
    },
  };
}
