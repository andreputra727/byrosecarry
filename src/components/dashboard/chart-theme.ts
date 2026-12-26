"use client";

import { Chart as ChartJS } from "chart.js";

// Tema Chart.js (SPEC § 7.9, § 11.14). Warna dibaca dari token :root (globals.css), tidak ditulis ulang di sini.

export const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim() || "#000000";

/** Token dengan opasitas: "#eeb17d" → "rgba(238, 177, 125, 0.45)". */
export function tokenAlpha(name: string, alpha: number) {
  const hex = token(name).replace("#", "");
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const kurangiGerak = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** Huruf dan warna teks bawaan grafik. Animasi diatur per grafik (lihat omset-chart-impl.tsx). */
export function applyChartDefaults() {
  const root = getComputedStyle(document.documentElement);
  ChartJS.defaults.font.family = root.getPropertyValue("--font-sans").trim() || "sans-serif";
  ChartJS.defaults.color = token("ink-muted");
}
