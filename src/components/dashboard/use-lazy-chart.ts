"use client";

import { useEffect, useState } from "react";

type State<T> = { module: T | null; failed: boolean };

/**
 * Memuat kode grafik terpisah dari halaman. Selama dimuat tampil skeleton; bila gagal (mis. koneksi Tailscale
 * putus) tampil pesan dan tombol Muat ulang yang mencoba lagi tanpa memuat ulang seluruh halaman (§ 7.8).
 */
export function useLazyChart<T>(load: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State<T>>({ module: null, failed: false });

  useEffect(() => {
    let alive = true;
    load().then(
      (module) => alive && setState({ module, failed: false }),
      () => alive && setState({ module: null, failed: true }),
    );
    return () => {
      alive = false;
    };
  }, [load, attempt]);

  return {
    module: state.module,
    failed: state.failed,
    retry: () => {
      setState({ module: null, failed: false });
      setAttempt((n) => n + 1);
    },
  };
}
