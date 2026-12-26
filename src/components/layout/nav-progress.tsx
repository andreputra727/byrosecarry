"use client";

import { useEffect, useRef } from "react";

// Progress bar navigasi (SPEC § 7.8): garis 3px berry di atas. Muncul hanya bila navigasi atau submit lebih dari
// 150 ms, lari ke 80%, lalu selesai ke 100% dan pudar saat halaman berikut tampil. Tidak untuk tab baru, unduhan,
// atau anchor. Hanya transform dan opacity yang dianimasikan; dengan kurangi gerak bar diam di 80%.
// Bila asal navigasi ada di dalam [data-muat-tabel], kartu itu diberi aria-busy sehingga skeleton tabel tampil.

const DELAY = 150;
const TIMEOUT = 10_000;

export function NavProgress() {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    let showTimer: ReturnType<typeof setTimeout> | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let busy: Element | null = null;
    let startedAt = 0;

    const reset = () => {
      if (showTimer) clearTimeout(showTimer);
      if (poll) clearInterval(poll);
      showTimer = poll = null;
      busy?.removeAttribute("aria-busy");
      busy = null;
    };

    const finish = () => {
      const shown = bar.classList.contains("aktif");
      reset();
      if (!shown) return;
      bar.style.setProperty("--progres", "1");
      setTimeout(() => bar.classList.add("selesai"), 200);
      setTimeout(() => {
        bar.classList.remove("aktif", "selesai");
        bar.classList.add("tanpa-transisi");
        bar.style.setProperty("--progres", "0");
        void bar.offsetWidth;
        bar.classList.remove("tanpa-transisi");
      }, 450);
    };

    /** Mulai menunggu; `done` dicek berkala, mis. URL berubah atau tombol simpan selesai memuat. */
    const start = (origin: Element | null, done: () => boolean) => {
      reset();
      startedAt = Date.now();
      showTimer = setTimeout(() => {
        bar.classList.remove("selesai");
        bar.classList.add("aktif");
        requestAnimationFrame(() => bar.style.setProperty("--progres", "0.8"));
        busy = origin?.closest("[data-muat-tabel]") ?? null;
        busy?.setAttribute("aria-busy", "true");
      }, DELAY);
      poll = setInterval(() => {
        if (done() || Date.now() - startedAt > TIMEOUT) finish();
      }, 50);
    };

    // Fase capture: Link Next.js selalu memanggil preventDefault() untuk navigasi di dalam aplikasi, jadi
    // `defaultPrevented` tidak bisa dipakai untuk membedakan klik yang dibatalkan. Klik yang dibatalkan kode lain
    // tidak mengubah URL, jadi bar berhenti sendiri lewat batas waktu.
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.hasAttribute("download") || link.hasAttribute("data-unduh")) return;
      if (link.target && link.target !== "_self") return;
      const raw = link.getAttribute("href") ?? "";
      if (raw.startsWith("#") || raw.startsWith("javascript:")) return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname.startsWith("/export/") || url.pathname.startsWith("/storage/")) return;
      const from = location.href;
      if (url.href === from || (url.pathname === location.pathname && url.search === location.search && url.hash)) return;
      start(link, () => location.href !== from);
    };

    const onSubmit = (event: SubmitEvent) => {
      // Tunggu handler lain (confirm(), validasi) memutuskan lebih dulu.
      // Form GET (filter, cari) menunggu URL berubah; form server action menunggu tombol simpannya selesai memuat.
      setTimeout(() => {
        const form = event.target as HTMLFormElement;
        const from = location.href;
        const submitter = event.submitter as HTMLButtonElement | null;
        start(form, () => {
          if (location.href !== from) return true;
          if (!form.isConnected) return true;
          // Tidak ada tombol yang memuat (gagal validasi di browser, atau simpan sudah selesai): berhenti.
          // Batas 100 ms < 150 ms, jadi validasi browser yang gagal tidak pernah memunculkan bar.
          const loading = form.querySelector('[aria-busy="true"], button[type="submit"]:disabled');
          return Date.now() - startedAt >= 100 && !loading && !submitter?.disabled;
        });
      }, 0);
    };

    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) finish();
    };

    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      reset();
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  return <div ref={barRef} id="progres-nav" className="progres-nav" aria-hidden />;
}
