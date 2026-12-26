"use client";

import { useLayoutEffect } from "react";

// Kemunculan bertahap Dashboard (SPEC § 7.8): hanya kunjungan pertama per sesi browser (`jc-dasbor-reveal`).
// Tanpa JavaScript, blok langsung tampil. Kurangi gerak: CSS global mematikan animasinya.

const RUN = `(function(){try{if(sessionStorage.getItem("jc-dasbor-reveal"))return;sessionStorage.setItem("jc-dasbor-reveal","1");var h=document.documentElement;h.classList.add("reveal-once");setTimeout(function(){h.classList.remove("reveal-once")},2200)}catch(e){}})()`;

export function RevealOnce() {
  // Navigasi di dalam aplikasi: skrip sebaris tidak dijalankan React, jadi diputuskan sebelum layar digambar.
  useLayoutEffect(() => {
    new Function(RUN)();
  }, []);
  // Muat penuh: diputuskan sebelum layar pertama digambar. Isinya teks tetap, bukan data.
  return <script dangerouslySetInnerHTML={{ __html: RUN }} />;
}
