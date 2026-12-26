import type { EditOrderData } from "@/app/(app)/orders/actions";
import type { Prefill } from "@/lib/order/form";

export const OPEN_ORDER_MODAL = "open-order-modal";
export const OPEN_ORDER_EDIT = "open-order-edit";
/** Dikirim setelah pesanan diedit: detail = { id }. Baris tabelnya berkedip sekali. */
export const ORDER_UPDATED = "order-updated";

/**
 * Buka modal Buat Pesanan dari mana saja (topbar, Dashboard, Katalog).
 * Dengan prefill, barang ditambahkan ke draf yang sedang dibuat:
 *   openOrderModal({ nama_barang: "Tas", harga_yuan: 12.5 })
 */
export function openOrderModal(prefill: Prefill = {}) {
  window.dispatchEvent(new CustomEvent<Prefill>(OPEN_ORDER_MODAL, { detail: prefill }));
}

/** Buka modal yang sama dalam mode edit (SPEC § 11.2), dengan data dari getOrderForEdit(). */
export function openOrderEdit(data: EditOrderData) {
  window.dispatchEvent(new CustomEvent<EditOrderData>(OPEN_ORDER_EDIT, { detail: data }));
}
