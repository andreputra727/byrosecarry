"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

/** Setelah pesanan baru dibuat dari modal di halaman ini: "Pesanan baru tersimpan." + tautan muat ulang tabel. */
export function NewOrderNotice() {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const listener = () => setShown(true);
    window.addEventListener("order-created", listener);
    return () => window.removeEventListener("order-created", listener);
  }, []);

  if (!shown) return null;
  return (
    <div
      role="status"
      className="card card-pekat flex items-center justify-between px-5 py-3 text-sm text-gray-800"
    >
      <span>Pesanan baru tersimpan.</span>
      <Link href="/orders" onClick={() => setShown(false)} className="font-semibold text-berry-700 hover:underline">
        Muat ulang tabel
      </Link>
    </div>
  );
}
