"use client";

import { useFormStatus } from "react-dom";
import { TrashIcon } from "@heroicons/react/24/outline";
import { openOrderModal } from "@/components/orders/open-order-modal";
import { ICON_BUTTON } from "@/components/ui/icon-button";

/** Hitung / Pesan: membuka modal Buat Pesanan dengan nama barang dan harga Yuan dari katalog (SPEC § 1.2). */
export function HitungPesanButton({ namaBarang, hargaYuan }: { namaBarang: string; hargaYuan: number }) {
  return (
    <button
      type="button"
      onClick={() => openOrderModal({ nama_barang: namaBarang, harga_yuan: hargaYuan })}
      className="btn-primary btn-sm flex-1"
    >
      Hitung / Pesan
    </button>
  );
}

function TrashSubmit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-label={label} title={label} className={ICON_BUTTON.danger}>
      <TrashIcon className="h-4 w-4" aria-hidden />
    </button>
  );
}

/** Tombol hapus dengan konfirmasi browser, seperti form DELETE + confirm() di Laravel. */
export function DeleteButton({
  action,
  label,
  confirmText,
}: {
  action: () => Promise<void>;
  label: string;
  confirmText: string;
}) {
  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (!window.confirm(confirmText)) event.preventDefault();
      }}
    >
      <TrashSubmit label={label} />
    </form>
  );
}
