"use client";

import { useEffect, useState } from "react";

// Keterangan "Tersimpan." yang hilang sendiri setelah 2 detik. Ganti `token` untuk menampilkannya lagi.
export function SavedNote({ token }: { token: number }) {
  const [hiddenToken, setHiddenToken] = useState(0);

  useEffect(() => {
    if (!token) return;
    const timer = setTimeout(() => setHiddenToken(token), 2000);
    return () => clearTimeout(timer);
  }, [token]);

  if (!token || hiddenToken === token) return null;
  return (
    <p role="status" className="text-sm font-medium text-success-700">
      Tersimpan.
    </p>
  );
}
