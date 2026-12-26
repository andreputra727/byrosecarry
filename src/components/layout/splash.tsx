"use client";

import { useLayoutEffect } from "react";
import { SPLASH_COOKIE } from "@/lib/splash";
import { AppLogo } from "./app-logo";

// Splash setelah login (SPEC § 7.8): hanya di Dashboard, hanya bila login baru saja terjadi (cookie sekali pakai),
// dan sekali per sesi browser (sessionStorage `jc-splash`), ±600 ms. Tanpa JavaScript tidak tampil.

/** Dipakai skrip sebaris (muat penuh) dan efek (navigasi dari login), jadi keputusannya selalu sama. */
const RUN = `(function(){try{document.cookie="${SPLASH_COOKIE}=; Max-Age=0; path=/";if(sessionStorage.getItem("jc-splash"))return;sessionStorage.setItem("jc-splash","1");var h=document.documentElement;h.classList.add("splash-aktif");setTimeout(function(){var s=document.getElementById("splash");if(s)s.classList.add("keluar");setTimeout(function(){h.classList.remove("splash-aktif");if(s)s.classList.remove("keluar")},220)},600)}catch(e){}})()`;

export function Splash() {
  // Setelah login, Dashboard dibuka lewat navigasi di dalam aplikasi; skrip sebaris tidak dijalankan React,
  // jadi keputusan yang sama diambil sebelum layar digambar.
  useLayoutEffect(() => {
    new Function(RUN)();
  }, []);

  return (
    <>
      <div id="splash" className="splash" aria-hidden>
        <div className="splash-logo scale-150">
          <AppLogo />
        </div>
      </div>
      {/* Muat penuh (mis. setelah refresh): diputuskan sebelum layar pertama digambar. Isinya teks tetap, bukan data. */}
      <script dangerouslySetInnerHTML={{ __html: RUN }} />
    </>
  );
}
