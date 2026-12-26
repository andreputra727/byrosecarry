"use client";

import {
  type FormEvent,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Decimal from "decimal.js";
import {
  BanknotesIcon,
  DocumentTextIcon,
  EllipsisHorizontalIcon,
  ExclamationTriangleIcon,
  PencilSquareIcon,
  TrashIcon,
  TruckIcon,
} from "@heroicons/react/24/outline";
import {
  type OrderStatusResult,
  deleteOrder,
  getOrderForEdit,
  updatePayment,
  updateShipping,
} from "@/app/(app)/orders/actions";
import { ORDER_UPDATED, openOrderEdit } from "@/components/orders/open-order-modal";
import { showToast } from "@/components/ui/toast";
import { formatIdr } from "@/lib/format";
import { PESAN, pesanStatus } from "@/lib/order/form";
import {
  STATUS_BAYAR,
  STATUS_KIRIM,
  STATUS_KIRIM_BUTUH_LUNAS,
  type StatusBayar,
  type StatusKirim,
} from "@/lib/order/status";

/**
 * Data popup Bayar dan Status Kirim (SPEC § 4.1). Hanya kolom ini yang dikirim ke browser;
 * tidak ada angka modal atau profit. Uang dikirim sebagai teks supaya tidak lewat float.
 */
export type PopupOrder = {
  id: string;
  kode: string;
  pelanggan: string;
  total_tagihan: string;
  status_bayar: StatusBayar;
  nominal_dp: string | null;
  status_kirim: StatusKirim;
  resi_lokal: string | null;
  catatan: string | null;
};

type Opener = (order: PopupOrder, trigger: HTMLElement | null) => void;

const Context = createContext<{
  openPay: Opener;
  openShip: Opener;
  openDelete: Opener;
  highlight: string | null;
} | null>(null);

/**
 * Buka modal Edit Pesanan (SPEC § 11.2). Data diambil saat tombol ditekan, jadi nomor versinya selalu terbaru.
 * Mengembalikan false bila gagal (toast menjelaskan alasannya).
 */
export async function startOrderEdit(orderId: string) {
  try {
    const result = await getOrderForEdit(orderId);
    if (result.status === 200) {
      openOrderEdit(result.data);
      return true;
    }
    showToast(result.status === 404 ? "Pesanan tidak ditemukan atau sudah dihapus. Muat ulang halaman." : pesanStatus(result.status));
  } catch {
    showToast(navigator.onLine ? PESAN.unreachable : PESAN.offline);
  }
  return false;
}

function useOrderActions() {
  const value = useContext(Context);
  if (!value) throw new Error("Pakai di dalam <OrderActionsProvider>");
  return value;
}

const appRoot = () => document.querySelector("[data-app-root]");

type Popup = { kind: "pay" | "ship" | "delete"; order: PopupOrder; trigger: HTMLElement | null };

/**
 * Penampung popup Bayar, Status Kirim, dan Hapus untuk satu halaman (Tabel Pesanan, Detail, Dashboard).
 * Setelah simpan: popup tertutup, toast tampil, data halaman dimuat ulang, dan baris yang diubah berkedip sekali.
 * `afterDelete`: alamat tujuan setelah pesanan dihapus (Detail pindah ke Tabel Pesanan).
 */
export function OrderActionsProvider({ children, afterDelete }: { children: ReactNode; afterDelete?: string }) {
  const [popup, setPopup] = useState<Popup | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const router = useRouter();

  const openPay = useCallback<Opener>((order, trigger) => setPopup({ kind: "pay", order, trigger }), []);
  const openShip = useCallback<Opener>((order, trigger) => setPopup({ kind: "ship", order, trigger }), []);
  const openDelete = useCallback<Opener>((order, trigger) => setPopup({ kind: "delete", order, trigger }), []);

  const flash = useCallback((id: string) => {
    setHighlight(id);
    setTimeout(() => setHighlight((current) => (current === id ? null : current)), 1200);
  }, []);

  // Pesanan yang baru diedit lewat modal: barisnya berkedip sekali.
  useEffect(() => {
    const listener = (event: Event) => flash((event as CustomEvent<{ id: string }>).detail.id);
    window.addEventListener(ORDER_UPDATED, listener);
    return () => window.removeEventListener(ORDER_UPDATED, listener);
  }, [flash]);

  // Fokus kembali ke tombol pemicu setelah latar tidak inert lagi.
  const close = useCallback(() => {
    setPopup((current) => {
      const trigger = current?.trigger;
      if (trigger) setTimeout(() => trigger.isConnected && trigger.focus(), 0);
      return null;
    });
  }, []);

  const saved = useCallback(
    (result: { message: string; id: string }) => {
      close();
      showToast(result.message);
      router.refresh();
      flash(result.id);
    },
    [router, close, flash],
  );

  const deleted = useCallback(
    (result: { message: string; id: string }) => {
      setPopup(null);
      showToast(result.message);
      if (afterDelete) router.push(afterDelete);
      else router.refresh();
    },
    [router, afterDelete],
  );

  return (
    <Context.Provider value={{ openPay, openShip, openDelete, highlight }}>
      {children}
      {popup &&
        createPortal(
          popup.kind === "pay" ? (
            <PaymentDialog key={popup.order.id} order={popup.order} onClose={close} onSaved={saved} />
          ) : popup.kind === "ship" ? (
            <ShippingDialog key={popup.order.id} order={popup.order} onClose={close} onSaved={saved} />
          ) : (
            <DeleteDialog key={popup.order.id} order={popup.order} onClose={close} onSaved={deleted} />
          ),
          document.body,
        )}
    </Context.Provider>
  );
}

/** Baris tabel yang berkedip blush sekali setelah pesanannya diubah. */
export function HighlightRow({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  const { highlight } = useOrderActions();
  return (
    <tr data-order-row={id} className={`${className ?? ""} ${highlight === id ? "row-flash" : ""}`}>
      {children}
    </tr>
  );
}

export function PayButton({ order, size = "sm" }: { order: PopupOrder; size?: "sm" | "md" }) {
  const { openPay } = useOrderActions();
  if (size === "md") {
    return (
      <button type="button" onClick={(e) => openPay(order, e.currentTarget)} className="btn-primary">
        <BanknotesIcon className="h-4 w-4" aria-hidden /> Bayar
      </button>
    );
  }
  return (
    <button type="button" onClick={(e) => openPay(order, e.currentTarget)} className="btn-primary btn-sm">
      Bayar
    </button>
  );
}

export function ShipButton({ order }: { order: PopupOrder }) {
  const { openShip } = useOrderActions();
  return (
    <button type="button" onClick={(e) => openShip(order, e.currentTarget)} className="btn-outline">
      <TruckIcon className="h-4 w-4" aria-hidden /> Status Kirim
    </button>
  );
}

/** Tombol Edit di Detail Pesanan (admin dan tim). */
export function EditButton({ order }: { order: PopupOrder }) {
  const [loading, setLoading] = useState(false);
  return (
    <button
      type="button"
      disabled={loading}
      aria-busy={loading}
      onClick={async () => {
        setLoading(true);
        await startOrderEdit(order.id);
        setLoading(false);
      }}
      className="btn-outline"
    >
      <PencilSquareIcon className="h-4 w-4" aria-hidden /> Edit
    </button>
  );
}

/** Tombol Hapus di Detail Pesanan. Hanya dirender untuk admin; server tetap memeriksa role. */
export function DeleteButton({ order }: { order: PopupOrder }) {
  const { openDelete } = useOrderActions();
  return (
    <button type="button" onClick={(e) => openDelete(order, e.currentTarget)} className="btn-ghost text-red-700">
      <TrashIcon className="h-4 w-4" aria-hidden /> Hapus
    </button>
  );
}

/** Menu ⋯ di baris tabel: Edit, Status Kirim, Lihat detail, dan Hapus (khusus admin). */
export function RowMenu({
  order,
  detailHref,
  canDelete = false,
}: {
  order: PopupOrder;
  detailHref: string;
  canDelete?: boolean;
}) {
  const { openShip, openDelete } = useOrderActions();
  const [open, setOpen] = useState(false);
  const [loadingEdit, setLoadingEdit] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const item = "flex w-full items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-blush/60 hover:text-berry-700";

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={`Aksi lain untuk ${order.kode}`}
        className="btn-ghost btn-sm px-2 max-sm:min-w-11"
      >
        <EllipsisHorizontalIcon className="h-4 w-4" aria-hidden />
      </button>
      {open && (
        <div
          className="menu-muncul menu-diam absolute inset-e-0 z-20 mt-1 w-48 overflow-hidden py-1 text-start"
        >
          <button
            type="button"
            className={item}
            disabled={loadingEdit}
            aria-busy={loadingEdit}
            onClick={async () => {
              setLoadingEdit(true);
              const opened = await startOrderEdit(order.id);
              setLoadingEdit(false);
              if (opened) setOpen(false);
            }}
          >
            <PencilSquareIcon className="h-4 w-4" aria-hidden /> {loadingEdit ? "Memuat…" : "Edit"}
          </button>
          <button
            type="button"
            className={item}
            onClick={() => {
              setOpen(false);
              openShip(order, triggerRef.current);
            }}
          >
            <TruckIcon className="h-4 w-4" aria-hidden /> Status Kirim
          </button>
          <Link href={detailHref} className={item}>
            <DocumentTextIcon className="h-4 w-4" aria-hidden /> Lihat detail
          </Link>
          {canDelete && (
            <>
              <div className="my-1 border-t border-ink/10" />
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-700 hover:bg-red-50"
                onClick={() => {
                  setOpen(false);
                  openDelete(order, triggerRef.current);
                }}
              >
                <TrashIcon className="h-4 w-4" aria-hidden /> Hapus
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- Kerangka popup ----------

function useDialog(onClose: () => void, busy: boolean) {
  const dialogRef = useRef<HTMLDivElement>(null);

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape") {
      if (!busy) onClose();
      return;
    }
    // Fokus terkunci di popup: Tab dari kontrol terakhir kembali ke yang pertama, dan sebaliknya.
    if (event.key !== "Tab" || !dialogRef.current) return;
    const focusable = [
      ...dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]):not([type="radio"]), input[type="radio"]:checked, textarea:not([disabled]), select:not([disabled])',
      ),
    ].filter((el) => el.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const inside = dialogRef.current.contains(document.activeElement);
    if (event.shiftKey && (document.activeElement === first || !inside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
      event.preventDefault();
      first.focus();
    }
  });

  useEffect(() => {
    appRoot()?.setAttribute("inert", "");
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    document.addEventListener("keydown", listener);
    return () => {
      document.removeEventListener("keydown", listener);
      appRoot()?.removeAttribute("inert");
    };
  }, []);

  return dialogRef;
}

export function Shell({
  titleId,
  onClose,
  busy,
  children,
}: {
  titleId: string;
  onClose: () => void;
  busy: boolean;
  children: ReactNode;
}) {
  const dialogRef = useDialog(onClose, busy);
  return (
    <div
      className="modal-buka fixed inset-0 z-50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="modal-latar fixed inset-0" onClick={() => !busy && onClose()} />
      <div ref={dialogRef} className="relative mx-auto my-16 w-full max-w-md px-4">
        {children}
      </div>
    </div>
  );
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-xs text-red-600">
      {message}
    </p>
  );
}

function SaveButtons({ saving, onCancel }: { saving: boolean; onCancel: () => void }) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <button type="button" onClick={onCancel} disabled={saving} className="btn-secondary">
        Batal
      </button>
      <button type="submit" disabled={saving} aria-busy={saving} className="btn-primary">
        {saving && (
          <span className="spinner h-4 w-4 rounded-full border-2 border-white/40 border-t-white" aria-hidden />
        )}
        {saving ? "Menyimpan…" : "Simpan"}
      </button>
    </div>
  );
}

type Saved = (result: { message: string; id: string }) => void;

/** Simpan lewat server action, anti klik ganda. Error validasi dikembalikan per kolom, isian tidak hilang. */
function useSave(onSaved: Saved) {
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [general, setGeneral] = useState("");
  const savingRef = useRef(false);

  async function save(run: () => Promise<OrderStatusResult>) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setGeneral("");
    try {
      const result = await run();
      if (result.status === 200) {
        onSaved(result);
        return;
      }
      if (result.status === 422) setErrors(result.errors);
      else
        setGeneral(result.status === 404 ? "Pesanan tidak ditemukan. Muat ulang halaman." : pesanStatus(result.status));
    } catch {
      setGeneral(navigator.onLine ? PESAN.unreachable : PESAN.offline);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return { saving, errors, general, save };
}

function OrderHeading({
  titleId,
  title,
  order,
  children,
}: {
  titleId: string;
  title: string;
  order: PopupOrder;
  children?: ReactNode;
}) {
  return (
    <div>
      <h2 id={titleId} className="text-xl font-bold tracking-tight text-ink">
        {title}
      </h2>
      <p className="text-sm text-gray-600">
        {order.kode} untuk {order.pelanggan}
      </p>
      {children}
    </div>
  );
}

// ---------- Popup Bayar ----------

function PaymentDialog({ order, onClose, onSaved }: { order: PopupOrder; onClose: () => void; onSaved: Saved }) {
  const [status, setStatus] = useState<StatusBayar>(order.status_bayar);
  const [nominal, setNominal] = useState(order.nominal_dp === null ? "" : new Decimal(order.nominal_dp).toString());
  const { saving, errors, general, save } = useSave(onSaved);
  const checkedRef = useRef<HTMLInputElement>(null);

  useEffect(() => checkedRef.current?.focus(), []);

  const nominalNumber = Number(nominal);
  const sisa =
    Number.isFinite(nominalNumber) && nominalNumber > 0
      ? Decimal.max(0, new Decimal(order.total_tagihan).minus(nominalNumber))
      : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    void save(() =>
      // Seperti kolom yang dinonaktifkan di Laravel: nominal DP hanya dikirim saat status DP.
      updatePayment(
        order.id,
        status === "DP" ? { status_bayar: status, nominal_dp: nominal } : { status_bayar: status },
      ),
    );
  }

  return (
    <Shell titleId="pay-title" onClose={onClose} busy={saving}>
      <form onSubmit={submit} className="modal-kaca modal-panel space-y-4 p-5 sm:p-6">
        <OrderHeading
          titleId="pay-title"
          title="Update Pembayaran"
          order={order}
        >
          <p className="mt-1 text-sm">
            Total tagihan <span className="font-semibold text-berry-700">{formatIdr(order.total_tagihan)}</span>
          </p>
        </OrderHeading>

        {general && (
          <p role="alert" className="alert-error">
            {general}
          </p>
        )}

        <fieldset className="space-y-2" aria-describedby={errors.status_bayar ? "pay-status-error" : undefined}>
          <legend className="text-sm font-medium text-gray-700">Status bayar</legend>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(STATUS_BAYAR) as StatusBayar[]).map((value) => (
              <label
                key={value}
                className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors duration-200 ease-out max-sm:min-h-11 ${
                  status === value
                    ? "border-berry bg-blush font-semibold text-berry-700"
                    : "border-gray-200 text-gray-700"
                }`}
              >
                <input
                  ref={status === value ? checkedRef : undefined}
                  type="radio"
                  name="status_bayar"
                  value={value}
                  checked={status === value}
                  onChange={() => setStatus(value)}
                  className="accent-berry"
                />
                {STATUS_BAYAR[value]}
              </label>
            ))}
          </div>
          <FieldError id="pay-status-error" message={errors.status_bayar?.[0]} />
        </fieldset>

        {status === "DP" && (
          <div>
            <label htmlFor="pay-dp" className="field-label">
              Nominal DP (Rp)
            </label>
            <input
              id="pay-dp"
              type="number"
              name="nominal_dp"
              min={1}
              step={1}
              value={nominal}
              onChange={(e) => setNominal(e.target.value)}
              aria-invalid={errors.nominal_dp ? true : undefined}
              aria-describedby={errors.nominal_dp ? "pay-dp-error" : undefined}
              className="field mt-1"
            />
            {sisa && (
              <p className="mt-1 text-xs text-gray-600">
                Sisa pelunasan: <span className="font-semibold">{formatIdr(sisa)}</span>
              </p>
            )}
            <FieldError id="pay-dp-error" message={errors.nominal_dp?.[0]} />
          </div>
        )}

        <SaveButtons saving={saving} onCancel={onClose} />
      </form>
    </Shell>
  );
}

// ---------- Popup Status Kirim ----------

function ShippingDialog({ order, onClose, onSaved }: { order: PopupOrder; onClose: () => void; onSaved: Saved }) {
  const [status, setStatus] = useState<StatusKirim>(order.status_kirim);
  const [resi, setResi] = useState(order.resi_lokal ?? "");
  const [catatan, setCatatan] = useState(order.catatan ?? "");
  const { saving, errors, general, save } = useSave(onSaved);
  const selectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => selectRef.current?.focus(), []);

  function submit(event: FormEvent) {
    event.preventDefault();
    void save(() => updateShipping(order.id, { status_kirim: status, resi_lokal: resi, catatan }));
  }

  const butuhLunas = STATUS_KIRIM_BUTUH_LUNAS.includes(status) && order.status_bayar !== "LUNAS";

  return (
    <Shell titleId="ship-title" onClose={onClose} busy={saving}>
      <form onSubmit={submit} className="modal-kaca modal-panel space-y-4 p-5 sm:p-6">
        <OrderHeading
          titleId="ship-title"
          title="Update Pengiriman"
          order={order}
        />

        {general && (
          <p role="alert" className="alert-error">
            {general}
          </p>
        )}

        <div>
          <label htmlFor="ship-status" className="field-label">
            Status kirim
          </label>
          <select
            ref={selectRef}
            id="ship-status"
            name="status_kirim"
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusKirim)}
            aria-invalid={errors.status_kirim ? true : undefined}
            aria-describedby={errors.status_kirim ? "ship-status-error" : undefined}
            className="field mt-1"
          >
            {(Object.keys(STATUS_KIRIM) as StatusKirim[]).map((value) => (
              <option key={value} value={value}>
                {STATUS_KIRIM[value]}
              </option>
            ))}
          </select>
          {butuhLunas && (
            <p className="mt-1 text-xs text-gray-600">
              Pesanan ini belum lunas. Kirim ke kurir lokal hanya bisa setelah lunas.
            </p>
          )}
          <FieldError id="ship-status-error" message={errors.status_kirim?.[0]} />
        </div>

        <div>
          <label htmlFor="ship-resi" className="field-label">
            Resi lokal <span className="font-normal text-gray-600">(opsional)</span>
          </label>
          <input
            id="ship-resi"
            type="text"
            name="resi_lokal"
            value={resi}
            onChange={(e) => setResi(e.target.value)}
            aria-invalid={errors.resi_lokal ? true : undefined}
            aria-describedby={errors.resi_lokal ? "ship-resi-error" : undefined}
            className="field mt-1"
          />
          <FieldError id="ship-resi-error" message={errors.resi_lokal?.[0]} />
        </div>

        <div>
          <label htmlFor="ship-catatan" className="field-label">
            Catatan <span className="font-normal text-gray-600">(mis. kendala bagasi)</span>
          </label>
          <textarea
            id="ship-catatan"
            name="catatan"
            rows={3}
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            aria-invalid={errors.catatan ? true : undefined}
            aria-describedby={errors.catatan ? "ship-catatan-error" : undefined}
            className="field mt-1"
          />
          <FieldError id="ship-catatan-error" message={errors.catatan?.[0]} />
        </div>

        <SaveButtons saving={saving} onCancel={onClose} />
      </form>
    </Shell>
  );
}

// ---------- Hapus pesanan (khusus admin, SPEC § 11.3) ----------

function DeleteDialog({ order, onClose, onSaved }: { order: PopupOrder; onClose: () => void; onSaved: Saved }) {
  const [konfirmasi, setKonfirmasi] = useState("");
  const { saving, errors, general, save } = useSave(onSaved);
  const inputRef = useRef<HTMLInputElement>(null);
  const cocok = konfirmasi.trim().toUpperCase() === order.kode;
  const batal = order.status_bayar !== "DIBATALKAN" && order.status_bayar !== "REFUNDED";

  useEffect(() => inputRef.current?.focus(), []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!cocok) return;
    void save(() => deleteOrder(order.id, { konfirmasi }));
  }

  return (
    <Shell titleId="delete-title" onClose={onClose} busy={saving}>
      <form onSubmit={submit} className="modal-kaca modal-panel space-y-4 p-5 sm:p-6">
        <OrderHeading
          titleId="delete-title"
          title="Hapus Pesanan"
          order={order}
        />

        {general && (
          <p role="alert" className="alert-error">
            {general}
          </p>
        )}

        {batal && (
          <div className="flex gap-2 rounded-xl bg-jasmine px-4 py-3 text-sm text-gray-900" data-testid="saran-dibatalkan">
            <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <p>
              <span className="font-semibold">Pesanannya batal?</span> Lebih baik ubah status bayar menjadi{" "}
              <span className="font-semibold">Dibatalkan</span> lewat tombol Bayar, supaya tetap tercatat di riwayat.
              Hapus hanya untuk pesanan yang salah input atau dobel.
            </p>
          </div>
        )}

        <p className="text-sm text-gray-700">
          Pesanan yang dihapus hilang dari tabel, dashboard, grafik, ekspor, dan pencarian, dan link invoice-nya tidak
          bisa dibuka lagi. Admin bisa memulihkannya dari halaman <span className="font-semibold">Terhapus</span>.
        </p>

        <div>
          <label htmlFor="delete-kode" className="field-label">
            Ketik <span className="font-mono font-semibold text-ink">{order.kode}</span> untuk menghapus
          </label>
          <input
            ref={inputRef}
            id="delete-kode"
            type="text"
            autoComplete="off"
            value={konfirmasi}
            onChange={(e) => setKonfirmasi(e.target.value)}
            aria-invalid={errors.konfirmasi ? true : undefined}
            aria-describedby={errors.konfirmasi ? "delete-kode-error" : undefined}
            className="field mt-1 font-mono"
          />
          <FieldError id="delete-kode-error" message={errors.konfirmasi?.[0]} />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} disabled={saving} className="btn-secondary">
            Batal
          </button>
          <button
            type="submit"
            disabled={!cocok || saving}
            aria-busy={saving}
            className="btn bg-red-700 text-white hover:bg-red-800"
          >
            {saving ? "Menghapus…" : "Hapus Pesanan"}
          </button>
        </div>
      </form>
    </Shell>
  );
}
