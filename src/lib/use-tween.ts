"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Angka yang mengejar nilai baru dalam `duration` ms (total di modal, SPEC § 7.8).
 * Dengan prefers-reduced-motion nilai akhir langsung tampil.
 */
export function useTween(target: number, duration = 200) {
  const [shown, setShown] = useState(target);
  const shownRef = useRef(target);

  useEffect(() => {
    const from = shownRef.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (from === target) return;
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = reduce ? 1 : Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      const value = t >= 1 ? target : from + (target - from) * eased;
      shownRef.current = value;
      setShown(value);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return shown;
}
