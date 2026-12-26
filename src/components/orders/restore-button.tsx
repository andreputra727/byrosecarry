"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUturnLeftIcon } from "@heroicons/react/24/outline";
import { restoreOrder } from "@/app/(app)/orders/actions";
import { showToast } from "@/components/ui/toast";
import { PESAN, pesanStatus } from "@/lib/order/form";

/** Pulihkan pesanan terhapus (khusus admin; server memeriksa role). */
export function RestoreButton({ orderId, kode }: { orderId: string; kode: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  async function restore() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await restoreOrder(orderId);
      if (result.status === 200) {
        showToast(result.message);
        router.refresh();
      } else showToast(result.status === 404 ? "Pesanan sudah dipulihkan. Muat ulang halaman." : pesanStatus(result.status));
    } catch {
      showToast(navigator.onLine ? PESAN.unreachable : PESAN.offline);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={restore}
      disabled={busy}
      aria-busy={busy}
      aria-label={`Pulihkan ${kode}`}
      className="btn-outline btn-sm"
    >
      <ArrowUturnLeftIcon className="h-4 w-4" aria-hidden />
      {busy ? "Memulihkan…" : "Pulihkan"}
    </button>
  );
}
