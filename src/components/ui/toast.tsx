"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { CheckCircleIcon, XMarkIcon } from "@heroicons/react/24/outline";

const COOKIE = "jc_flash";
const VISIBLE_MS = 3000;

// Pesan flash diambil sekali dari cookie lalu disimpan di sini, jadi tetap tampil walau komponen dipasang ulang.
let current: string | null = null;
const listeners = new Set<() => void>();

function snapshot() {
  const match = document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([^;]*)`));
  if (match) {
    current = decodeURIComponent(match[1]);
    document.cookie = `${COOKIE}=; Max-Age=0; path=/`;
  }
  return current;
}

function dismiss() {
  current = null;
  listeners.forEach((listener) => listener());
}

/** Toast dari aksi yang tidak berpindah halaman (mis. simpan kurs manual). */
export function showToast(message: string) {
  current = message;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Pesan berhasil dari server. Hilang sendiri setelah 3 detik, berhenti saat disorot atau difokus.
export function Toast() {
  const message = useSyncExternalStore(subscribe, snapshot, () => null);
  const paused = useRef(false);

  useEffect(() => {
    if (!message) return;
    let remaining = VISIBLE_MS;
    const timer = setInterval(() => {
      if (paused.current) return;
      remaining -= 250;
      if (remaining <= 0) dismiss();
    }, 250);
    return () => clearInterval(timer);
  }, [message]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-70 flex flex-col items-end gap-2 sm:inset-x-auto sm:inset-e-6"
    >
      {message && (
        <div
          onMouseEnter={() => (paused.current = true)}
          onMouseLeave={() => (paused.current = false)}
          onFocus={() => (paused.current = true)}
          onBlur={() => (paused.current = false)}
          className="toast-masuk menu-kaca pointer-events-auto flex w-full max-w-sm items-start gap-3 p-3"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-success/15 text-success-700">
            <CheckCircleIcon className="h-4 w-4" aria-hidden />
          </span>
          <p className="min-w-0 flex-1 pt-1 text-sm text-gray-900">{message}</p>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Tutup pemberitahuan"
            className="rounded-lg p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
          >
            <XMarkIcon className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
