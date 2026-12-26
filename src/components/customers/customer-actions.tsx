"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  ArchiveBoxArrowDownIcon,
  ArrowUturnLeftIcon,
  PencilSquareIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import {
  type CustomerResult,
  archiveCustomer,
  deleteCustomer,
  unarchiveCustomer,
  updateCustomer,
} from "@/app/(app)/customers/actions";
import { FieldError, Shell } from "@/components/orders/order-actions";
import { showToast } from "@/components/ui/toast";
import { PESAN, pesanStatus } from "@/lib/order/form";
import { BATAS } from "@/lib/order/parse";

// Kelola pelanggan dari Daftar Pelanggan dan Detail Pesanan (fitur baru setelah port, SPEC § 11.1, § 11.5).

export type EditableCustomer = {
  id: string;
  nama: string;
  whatsapp: string;
  alamat: string | null;
  catatan: string | null;
};

/** Jalankan action pelanggan: toast + muat ulang bila berhasil, pesan bila gagal. */
function useCustomerAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  async function run(action: () => Promise<CustomerResult>, onError?: (result: CustomerResult) => void) {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await action();
      if (result.status === 200) {
        showToast(result.message);
        router.refresh();
      } else if (onError) onError(result);
      else showToast(result.status === 422 ? result.message : result.status === 404 ? result.message : pesanStatus(result.status));
      return result;
    } catch {
      showToast(navigator.onLine ? PESAN.unreachable : PESAN.offline);
      return null;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  return { busy, run };
}

export function EditCustomerButton({ customer, compact = false }: { customer: EditableCustomer; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        title={`Edit ${customer.nama}`}
        aria-label={compact ? `Edit ${customer.nama}` : undefined}
        className={compact ? "btn-ghost btn-sm h-8 w-8 p-0 max-sm:min-w-11" : "btn-outline btn-sm"}
      >
        <PencilSquareIcon className="h-4 w-4" aria-hidden />
        {!compact && "Edit pelanggan"}
      </button>
      {open &&
        createPortal(
          <CustomerDialog
            customer={customer}
            onClose={() => {
              setOpen(false);
              setTimeout(() => triggerRef.current?.focus(), 0);
            }}
          />,
          document.body,
        )}
    </>
  );
}

function CustomerDialog({ customer, onClose }: { customer: EditableCustomer; onClose: () => void }) {
  const [values, setValues] = useState({
    nama: customer.nama,
    whatsapp: customer.whatsapp,
    alamat: customer.alamat ?? "",
    catatan: customer.catatan ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [general, setGeneral] = useState("");
  const { busy, run } = useCustomerAction();
  const firstRef = useRef<HTMLInputElement>(null);

  useEffect(() => firstRef.current?.focus(), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setGeneral("");
    const result = await run(
      () => updateCustomer(customer.id, values),
      (failed) => {
        if (failed.status === 422) setErrors(failed.errors);
        else setGeneral(failed.status === 404 ? failed.message : pesanStatus(failed.status));
      },
    );
    if (result?.status === 200) onClose();
  }

  const field = (name: keyof typeof values) => ({
    id: `cust-${name}`,
    name,
    value: values[name],
    onChange: (event: { target: { value: string } }) => {
      setValues((current) => ({ ...current, [name]: event.target.value }));
      if (errors[name]) setErrors((current) => ({ ...current, [name]: [] }));
    },
    "aria-invalid": errors[name]?.length ? true : undefined,
    "aria-describedby": errors[name]?.length ? `cust-${name}-error` : undefined,
    className: "field mt-1",
  });

  return (
    <Shell titleId="cust-title" onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="modal-kaca modal-panel space-y-4 p-5 sm:p-6" noValidate>
        <div>
          <h2 id="cust-title" className="text-xl font-bold tracking-tight text-ink">
            Edit Pelanggan
          </h2>
          <p className="text-sm text-gray-600">Berlaku untuk semua pesanan pelanggan ini.</p>
        </div>

        {general && (
          <p role="alert" className="alert-error">
            {general}
          </p>
        )}

        <div>
          <label htmlFor="cust-nama" className="field-label">
            Nama
          </label>
          <input ref={firstRef} type="text" maxLength={BATAS.teks} autoComplete="off" {...field("nama")} />
          <FieldError id="cust-nama-error" message={errors.nama?.[0]} />
        </div>
        <div>
          <label htmlFor="cust-whatsapp" className="field-label">
            No. WhatsApp
          </label>
          <input type="tel" maxLength={BATAS.wa} autoComplete="off" placeholder="081234567890" {...field("whatsapp")} />
          <p className="field-hint">Disimpan dalam format 628…, mis. 0812-3456-7890 menjadi 6281234567890.</p>
          <FieldError id="cust-whatsapp-error" message={errors.whatsapp?.[0]} />
        </div>
        <div>
          <label htmlFor="cust-alamat" className="field-label">
            Alamat <span className="font-normal text-gray-600">(opsional)</span>
          </label>
          <textarea rows={2} maxLength={BATAS.alamat} {...field("alamat")} />
          <FieldError id="cust-alamat-error" message={errors.alamat?.[0]} />
        </div>
        <div>
          <label htmlFor="cust-catatan" className="field-label">
            Catatan <span className="font-normal text-gray-600">(opsional)</span>
          </label>
          <textarea rows={2} maxLength={BATAS.catatan} {...field("catatan")} />
          <FieldError id="cust-catatan-error" message={errors.catatan?.[0]} />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary">
            Batal
          </button>
          <button type="submit" disabled={busy} aria-busy={busy} className="btn-primary">
            {busy ? "Menyimpan…" : "Simpan"}
          </button>
        </div>
      </form>
    </Shell>
  );
}

/** Arsipkan / Aktifkan lagi (admin dan tim). */
export function ArchiveCustomerButton({ customer, archived }: { customer: EditableCustomer; archived: boolean }) {
  const { busy, run } = useCustomerAction();
  const label = archived ? `Aktifkan lagi ${customer.nama}` : `Arsipkan ${customer.nama}`;
  return (
    <button
      type="button"
      disabled={busy}
      aria-busy={busy}
      title={label}
      aria-label={label}
      onClick={() => void run(() => (archived ? unarchiveCustomer(customer.id) : archiveCustomer(customer.id)))}
      className="btn-ghost btn-sm h-8 w-8 p-0 max-sm:min-w-11"
    >
      {archived ? (
        <ArrowUturnLeftIcon className="h-4 w-4" aria-hidden />
      ) : (
        <ArchiveBoxArrowDownIcon className="h-4 w-4" aria-hidden />
      )}
    </button>
  );
}

/** Hapus permanen: hanya tampil (dan hanya diizinkan server) bila pelanggan tidak punya pesanan sama sekali. */
export function DeleteCustomerButton({ customer }: { customer: EditableCustomer }) {
  const { busy, run } = useCustomerAction();
  const label = `Hapus ${customer.nama}`;
  return (
    <button
      type="button"
      disabled={busy}
      aria-busy={busy}
      title={label}
      aria-label={label}
      onClick={() => {
        if (!window.confirm(`Hapus ${customer.nama} secara permanen? Pelanggan ini belum punya pesanan.`)) return;
        void run(() => deleteCustomer(customer.id));
      }}
      className="btn-ghost btn-sm h-8 w-8 p-0 text-red-700 max-sm:min-w-11"
    >
      <TrashIcon className="h-4 w-4" aria-hidden />
    </button>
  );
}
