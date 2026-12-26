"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

// false saat HTML dari server tampil, true setelah React aktif di browser.
// Form dikunci sampai true, supaya isian sebelum React aktif tidak hilang dan form tidak terkirim tanpa JavaScript.
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
