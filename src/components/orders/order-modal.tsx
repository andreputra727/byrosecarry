"use client";

import {
  type CSSProperties,
  type InputHTMLAttributes,
  type Ref,
  type RefObject,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { type UseFormRegisterReturn, useFieldArray, useForm, useWatch } from "react-hook-form";
import {
  BookOpenIcon,
  LockClosedIcon,
  MinusIcon,
  PencilSquareIcon,
  PlusIcon,
  ShoppingBagIcon,
  TrashIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { type CreatedOrder, type EditOrderData, createOrder, updateOrder } from "@/app/(app)/orders/actions";
import { Badge } from "@/components/ui/badge";
import { showToast } from "@/components/ui/toast";
import type { CatalogOption } from "@/lib/catalog";
import { formatBerat, formatIdr, formatKurs, formatYuan } from "@/lib/format";
import { DEFAULT_HC_RATE, type HcRateView, resolveHcRateForDate } from "@/lib/hc/config";
import {
  type OrderFormValues,
  type Prefill,
  PESAN,
  addPrefill,
  adaDraf,
  barisBerisi,
  terapkanKatalog,
  bacaanOngkir,
  bacaanYuan,
  buildPayload,
  draftKey,
  emptyCustomer,
  emptyForm,
  emptyItem,
  emptyJastip,
  formErrors,
  hargaSatuanItem,
  orderTotals,
  pesanStatus,
  readJastip,
  restoreDraft,
  ringkasanDraf,
  serializeDraft,
  subtotalItem,
} from "@/lib/order/form";
import { BATAS, saring, type SARINGAN } from "@/lib/order/parse";
import { useHydrated } from "@/lib/use-hydrated";
import { useTween } from "@/lib/use-tween";
import { CatalogPicker } from "./catalog-picker";
import { OPEN_ORDER_EDIT, OPEN_ORDER_MODAL, ORDER_UPDATED } from "./open-order-modal";

type Customer = {
  id: number;
  nama: string;
  whatsapp: string;
  alamat: string | null;
};
type Phase = "closed" | "open" | "closing";

const CLOSE_MS = 150;

const storage = {
  read(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  write(key: string, value: string) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {
      // localStorage diblokir (mode privat): modal tetap berjalan tanpa draf.
    }
  },
};

const appRoot = () => document.querySelector("[data-app-root]");

/** Kolom number bawaan browser masih menerima e, E, + dan - ("1e3"); tolak saat diketik. */
function tolakHurufAngka(event: ReactKeyboardEvent<HTMLInputElement>) {
  if (["e", "E", "+", "-"].includes(event.key)) event.preventDefault();
}

/** Isian tanpa penanda tampilan (mis. animasi barang baru), untuk membandingkan apakah ada yang diubah. */
const isianNormal = (v: OrderFormValues) =>
  JSON.stringify({
    mode: v.mode,
    tipePesanan: v.tipePesanan,
    customer: v.customer,
    tanggal: v.tanggal,
    catatan: v.catatan,
    items: v.items.map(({ nama_barang, harga_yuan, qty, fee_persen, ongkir_idr }) => ({ nama_barang, harga_yuan, qty, fee_persen, ongkir_idr })),
    jastip: v.jastip,
  });

/** Isian modal dari pesanan yang diedit: pelanggan terpilih dari CRM, barang/jastip apa adanya. */
const valuesFromEdit = (data: EditOrderData, fallbackHcRate: string): OrderFormValues => ({
  mode: "crm",
  tipePesanan: data.tipe_pesanan ?? "BARANG",
  customer: { ...data.customer },
  tanggal: data.tanggal,
  catatan: data.catatan,
  items: data.items.length > 0 ? data.items.map((item) => ({ ...item })) : [emptyItem()],
  jastip: data.jastip ? { ...data.jastip } : emptyJastip(fallbackHcRate),
});

const FALLBACK_HC: HcRateView = { currentRate: DEFAULT_HC_RATE, effectiveFrom: null, history: [] };

/**
 * Modal Buat Pesanan (SPEC § 1.2, § 3.2–3.5, § 8.4). Dipasang sekali di kerangka halaman login dan
 * dibuka lewat openOrderModal(). Menutup modal tidak menghapus isian: isian menjadi tab draf di kiri bawah.
 *
 * mode="edit" (SPEC § 11.2): instance kedua yang dibuka lewat openOrderEdit(). Validasi dan hitungannya sama,
 * memakai kurs pesanan, tanpa draf (draf Buat Pesanan tidak pernah tertimpa isian edit).
 */
export function OrderModal({
  userId,
  kurs: kursProp,
  hcRate = FALLBACK_HC,
  mode = "create",
}: {
  userId: number;
  kurs: string | null;
  hcRate?: HcRateView;
  mode?: "create" | "edit";
}) {
  const hydrated = useHydrated();
  const key = draftKey(userId);
  const isEdit = mode === "edit";
  const router = useRouter();
  const defaultHcRate = hcRate.currentRate || DEFAULT_HC_RATE;

  // Draf dibaca saat render pertama di browser. Modal dan tab draf baru tampil setelah hydrated,
  // jadi HTML dari server tetap sama.
  const [initial] = useState<OrderFormValues>(() =>
    isEdit || typeof window === "undefined"
      ? emptyForm(defaultHcRate)
      : (restoreDraft(storage.read(key)) ?? emptyForm(defaultHcRate)),
  );
  const [edit, setEdit] = useState<EditOrderData | null>(null);
  const { register, control, getValues, setValue, reset } = useForm<OrderFormValues>({ defaultValues: initial });
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const values = useWatch({ control }) as OrderFormValues;
  const [customHcRate, setCustomHcRate] = useState(false);

  // Kurs mengikuti header; setelah server menolak karena kurs berubah, kurs terbaru dari server dipakai.
  const [kurs, setKurs] = useState(kursProp);
  const [kursAsal, setKursAsal] = useState(kursProp);
  if (kursProp !== kursAsal) {
    setKursAsal(kursProp);
    setKurs(kursProp);
  }

  const [phase, setPhase] = useState<Phase>("closed");
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeSeq, setNoticeSeq] = useState(0);
  const [serverErrors, setServerErrors] = useState<Record<string, string[]>>({});
  const [success, setSuccess] = useState<CreatedOrder | null>(null);
  const [infoDraf, setInfoDraf] = useState("");
  const [tolakan, setTolakan] = useState<Record<string, boolean>>({});
  // Baris yang panel Katalog-nya terbuka (SPEC § 11.8), atau null.
  const [katalogRow, setKatalogRow] = useState<number | null>(null);
  // Konfirmasi tombol X "Tutup dan buang" (SPEC § 11.11).
  const [confirmBuang, setConfirmBuang] = useState(false);
  const confirmBoxRef = useRef<HTMLDivElement>(null);
  const batalBuangRef = useRef<HTMLButtonElement>(null);
  const tutupRef = useRef<HTMLButtonElement>(null);

  const [crmQuery, setCrmQuery] = useState("");
  const [crmResults, setCrmResults] = useState<Customer[]>([]);
  const [crmLoading, setCrmLoading] = useState(false);
  const [crmFailed, setCrmFailed] = useState(false);

  const savingRef = useRef(false); // anti klik ganda: dicek sebelum React sempat menggambar ulang
  const openerRef = useRef<HTMLElement | null>(null);
  const searchSeq = useRef(0); // jawaban CRM lama tidak boleh menimpa jawaban baru
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tolakanTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const noticeRef = useRef<HTMLDivElement>(null);
  const firstFieldRef = useRef<HTMLInputElement | null>(null);
  const crmSearchRef = useRef<HTMLInputElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const focusAfterAdd = useRef<number | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const open = phase !== "closed";
  // Edit memakai kurs saat pesanan dibuat (kurs_snapshot), bukan kurs header.
  const kursDipakai = isEdit ? (edit?.kurs ?? null) : kurs;
  const locked = Boolean(edit?.barang_terkunci);
  const errors = formErrors(values, kursDipakai);
  const { totalTagihan, totalModalYuan, biayaHcIdr, hargaBarangIdr } = orderTotals(values, kursDipakai);
  // DP: total baru harus tetap lebih besar dari uang yang sudah dibayar.
  const dpError =
    edit?.status_bayar === "DP" && edit.nominal_dp && !locked && !totalTagihan.gt(edit.nominal_dp)
      ? `Total harus lebih besar dari DP yang sudah dibayar (${formatIdr(edit.nominal_dp)}).`
      : "";
  const isValid = Object.keys(errors).length === 0 && !dpError;
  // Sudah ada isian (Buat) atau ada yang diubah sejak modal Edit dibuka: tombol X minta konfirmasi dulu.
  const berubah = isEdit
    ? Boolean(edit) && isianNormal(values) !== isianNormal(valuesFromEdit(edit!, defaultHcRate))
    : adaDraf(values);
  const shownTagihan = useTween(totalTagihan.toNumber());
  const shownModalYuan = useTween(totalModalYuan.toNumber());
  const draftJson = success ? "" : serializeDraft(values);

  // Setiap perubahan tanggal pesanan di mode Buat Pesanan otomatis menyesuaikan Tarif Fee HC sesuai riwayat tanggal.
  useEffect(() => {
    if (isEdit || customHcRate || !values.tanggal) return;
    const resolved = resolveHcRateForDate(hcRate.history, values.tanggal);
    if (values.jastip?.hc_rate_per_kg !== resolved) {
      setValue("jastip.hc_rate_per_kg", resolved);
    }
  }, [isEdit, customHcRate, values.tanggal, values.jastip?.hc_rate_per_kg, hcRate.history, setValue]);

  // Setiap perubahan isian langsung disimpan; draf dihapus bila kosong atau pesanan sudah tersimpan.
  useEffect(() => {
    if (hydrated && !isEdit) storage.write(key, draftJson);
  }, [hydrated, isEdit, key, draftJson]);

  // ---------- Buka dan tutup ----------

  function resetForm() {
    reset(emptyForm(defaultHcRate));
    setCustomHcRate(false);
    setTouched(false);
    setServerErrors({});
    setNotice("");
    setInfoDraf("");
    setSuccess(null);
    setCrmQuery("");
    setCrmResults([]);
    setCrmFailed(false);
    setKatalogRow(null);
  }

  function openModal(prefill: Prefill) {
    clearTimeout(closeTimer.current);
    // Draf yang belum disimpan selalu dipertahankan; diulang dari awal hanya setelah pesanan tersimpan.
    const base = success ? emptyForm(defaultHcRate) : getValues();
    if (success) resetForm();
    setInfoDraf("");
    if (prefill.nama_barang || prefill.harga_yuan) {
      const { items, info } = addPrefill(base, prefill);
      reset({ ...base, tipePesanan: "BARANG", items });
      setInfoDraf(info);
    }
    if (phase !== "open") openerRef.current = document.activeElement as HTMLElement | null;
    appRoot()?.setAttribute("inert", "");
    setPhase("open");
  }

  function openEdit(data: EditOrderData) {
    clearTimeout(closeTimer.current);
    // Edit pesanan yang sama sedang diminimalkan: lanjutkan perubahan yang belum disimpan, jangan dimuat ulang.
    if (edit && edit.id === data.id && phase === "closed") {
      resumeEdit();
      return;
    }
    resetForm();
    reset(valuesFromEdit(data, resolveHcRateForDate(hcRate.history, data.tanggal)));
    setEdit(data);
    if (phase !== "open") openerRef.current = document.activeElement as HTMLElement | null;
    appRoot()?.setAttribute("inert", "");
    setPhase("open");
  }

  const onOpenEvent = useEffectEvent((prefill: Prefill) => openModal(prefill));
  const onEditEvent = useEffectEvent((data: EditOrderData) => openEdit(data));
  useEffect(() => {
    if (isEdit) {
      const listener = (event: Event) => onEditEvent((event as CustomEvent<EditOrderData>).detail);
      window.addEventListener(OPEN_ORDER_EDIT, listener);
      return () => window.removeEventListener(OPEN_ORDER_EDIT, listener);
    }
    const listener = (event: Event) => onOpenEvent((event as CustomEvent<Prefill>).detail ?? {});
    window.addEventListener(OPEN_ORDER_MODAL, listener);
    return () => window.removeEventListener(OPEN_ORDER_MODAL, listener);
  }, [isEdit]);

  /** Lanjutkan edit yang diminimalkan (perubahan yang belum disimpan tetap ada). */
  function resumeEdit() {
    clearTimeout(closeTimer.current);
    if (phase !== "open") openerRef.current = document.activeElement as HTMLElement | null;
    appRoot()?.setAttribute("inert", "");
    setPhase("open");
  }

  /** Sembunyikan modal dengan animasi; `after` dijalankan setelah modal hilang. */
  function hide(after?: () => void) {
    setConfirmBuang(false);
    setPhase("closing");
    appRoot()?.removeAttribute("inert");
    if (openerRef.current?.isConnected) openerRef.current.focus();
    openerRef.current = null;
    closeTimer.current = setTimeout(() => {
      setPhase("closed");
      after?.();
    }, CLOSE_MS);
  }

  /**
   * Minimalkan (tombol –, klik di luar, Esc; SPEC § 11.11): isian TETAP disimpan. Buat Pesanan: draf per akun di
   * localStorage. Edit: perubahan disimpan sementara di halaman ini. Setelah pesanan tersimpan: tutup biasa.
   */
  function close() {
    if (isEdit) {
      hide();
      return;
    }
    const done = success;
    // Konfirmasi sudah tampil di modal; toast baru muncul saat modal ditutup agar tidak dobel.
    if (done) {
      showToast(done.message);
      // Isian dikosongkan saat ini juga (draf ikut terhapus); panel sukses tetap tampil selama animasi tutup.
      reset(emptyForm());
    }
    hide(done ? resetForm : undefined);
  }

  /** Tutup dan buang (tombol X): draf (termasuk yang tersimpan per akun) atau perubahan edit dihapus. */
  function discard() {
    if (success) {
      close();
      return;
    }
    const adaIsian = berubah;
    if (isEdit) {
      hide(() => {
        setEdit(null);
        resetForm();
      });
      if (adaIsian) showToast("Perubahan dibatalkan.");
      return;
    }
    // Draf di localStorage dihapus saat ini juga, jadi tidak muncul lagi walau halaman di-refresh.
    storage.write(key, "");
    hide(resetForm);
    if (adaIsian) showToast("Pesanan dibuang.");
  }

  /** Tombol X: konfirmasi dulu bila sudah ada isian (Buat) atau ada yang diubah (Edit). */
  function requestDiscard() {
    if (success || !berubah) discard();
    else setConfirmBuang(true);
  }

  function cancelBuang() {
    setConfirmBuang(false);
    requestAnimationFrame(() => tutupRef.current?.focus());
  }

  const dialogRef = useRef<HTMLDivElement>(null);

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape") {
      // Konfirmasi buang yang terbuka: Esc = Batal.
      if (confirmBuang) {
        cancelBuang();
        return;
      }
      // Panel Katalog yang terbuka ditutup lebih dulu; fokus kembali ke tombolnya.
      if (katalogRow !== null) {
        const row = katalogRow;
        setKatalogRow(null);
        requestAnimationFrame(() => document.getElementById(`om-katalog-btn-${row}`)?.focus());
        return;
      }
      close();
      return;
    }
    // Fokus terkunci di modal (atau di kotak konfirmasi buang): Tab dari kontrol terakhir kembali ke yang pertama.
    const scope = confirmBuang ? confirmBoxRef.current : dialogRef.current;
    if (event.key !== "Tab" || !scope) return;
    const focusable = [
      ...scope.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((el) => el.offsetParent !== null);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    const inside = scope.contains(active);
    if (event.shiftKey && (active === first || !inside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !inside)) {
      event.preventDefault();
      first.focus();
    }
  });

  useEffect(() => {
    if (phase !== "open") return;
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, [phase]);

  // Fokus ke kolom pertama saat modal terbuka.
  const focusFirst = useEffectEvent(() => {
    if (success) againRef.current?.focus();
    else if (values.mode === "crm")
      (crmSearchRef.current?.offsetParent ? crmSearchRef.current : document.getElementById("om-crm-ganti"))?.focus();
    else firstFieldRef.current?.focus();
  });
  useEffect(() => {
    if (phase === "open") focusFirst();
  }, [phase]);

  // Konfirmasi buang: fokus ke Batal (pilihan aman).
  useEffect(() => {
    if (confirmBuang) batalBuangRef.current?.focus();
  }, [confirmBuang]);

  // Setelah berhasil: fokus ke "Buat Pesanan Lain".
  useEffect(() => {
    if (success) againRef.current?.focus();
  }, [success]);

  // Pesan error umum menerima fokus agar langsung dibacakan.
  useEffect(() => {
    if (noticeSeq) noticeRef.current?.focus();
  }, [noticeSeq]);

  // Barang baru dari "Tambah Barang" langsung difokus.
  useEffect(() => {
    if (focusAfterAdd.current === null) return;
    document.getElementById(`om-nama-${focusAfterAdd.current}`)?.focus();
    focusAfterAdd.current = null;
  }, [fields.length]);

  useEffect(
    () => () => {
      appRoot()?.removeAttribute("inert");
      clearTimeout(searchTimer.current);
      clearTimeout(closeTimer.current);
      Object.values(tolakanTimers.current).forEach(clearTimeout);
    },
    [],
  );

  // ---------- Isian ----------

  /** Buang karakter yang tidak boleh saat diketik atau ditempel; "Rp 25.000" yang ditempel menjadi "25.000". */
  function filtered(field: UseFormRegisterReturn, pola: keyof typeof SARINGAN, kunci: string): UseFormRegisterReturn {
    return {
      ...field,
      onChange: (event: Parameters<UseFormRegisterReturn["onChange"]>[0]) => {
        const el = event.target as HTMLInputElement;
        const asli = el.value;
        const bersih = saring(asli, pola);
        if (bersih !== asli) {
          const caret = Math.max(0, (el.selectionStart ?? bersih.length) - (asli.length - bersih.length));
          el.value = bersih;
          try {
            el.setSelectionRange(caret, caret);
          } catch {
            // jenis input tertentu tidak mendukung posisi kursor
          }
          setTolakan((t) => ({ ...t, [kunci]: true }));
          clearTimeout(tolakanTimers.current[kunci]);
          tolakanTimers.current[kunci] = setTimeout(() => setTolakan((t) => ({ ...t, [kunci]: false })), 2500);
        }
        return field.onChange(event);
      },
    };
  }

  /** Isian diubah setelah server menolak: pesan server lama disembunyikan agar tidak menyesatkan. */
  function isianBerubah() {
    if (Object.keys(serverErrors).length) setServerErrors({});
  }

  const server = (name: string) => serverErrors[name]?.[0] ?? "";
  const galat = (name: string) => (touched && errors[name]) || server(name);

  /** Barang dari katalog: nama dan harga Yuan DISALIN ke baris (SPEC § 11.8). */
  function pilihKatalog(item: CatalogOption, mode: "isi" | "baru") {
    if (katalogRow === null) return;
    const result = terapkanKatalog(getValues().items, katalogRow, item, mode);
    if (!result.ok) {
      showToast(result.error);
      return;
    }
    if (mode === "baru") {
      append(result.items[result.index], { shouldFocus: false });
    } else {
      setValue(`items.${result.index}.nama_barang`, result.items[result.index].nama_barang, { shouldDirty: true });
      setValue(`items.${result.index}.harga_yuan`, result.items[result.index].harga_yuan, { shouldDirty: true });
    }
    isianBerubah();
    setKatalogRow(null);
    setInfoDraf(
      mode === "baru"
        ? `“${item.judul}” dari katalog ditambahkan sebagai barang ${result.index + 1}.`
        : `Barang ${result.index + 1} diisi “${item.judul}” dari katalog.`,
    );
    // Lanjut mengisi qty barang itu.
    requestAnimationFrame(() => document.getElementById(`om-qty-${result.index}`)?.focus());
  }

  function addItem() {
    if (fields.length >= BATAS.item) return;
    focusAfterAdd.current = fields.length;
    append(emptyItem({}, true), { shouldFocus: false });
  }

  // ---------- CRM ----------

  async function searchCustomers(q: string) {
    const nomor = ++searchSeq.current;
    clearTimeout(searchTimer.current);
    setCrmLoading(true);
    setCrmFailed(false);
    try {
      const response = await fetch(`/customers/search?q=${encodeURIComponent(q)}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as Customer[];
      if (nomor !== searchSeq.current) return; // sudah ada pencarian yang lebih baru
      setCrmResults(data);
    } catch {
      if (nomor !== searchSeq.current) return;
      setCrmResults([]);
      setCrmFailed(true);
    } finally {
      if (nomor === searchSeq.current) setCrmLoading(false);
    }
  }

  function onCrmQuery(q: string) {
    setCrmQuery(q);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => searchCustomers(q), 300);
  }

  function useCrm() {
    setValue("mode", "crm");
    setCrmQuery("");
    searchCustomers("");
    requestAnimationFrame(() => crmSearchRef.current?.focus());
  }

  function useManual() {
    setValue("mode", "manual");
    setValue("customer", emptyCustomer());
  }

  function pickCustomer(c: Customer) {
    setValue("customer", {
      id: c.id,
      nama: c.nama,
      whatsapp: c.whatsapp,
      alamat: c.alamat ?? "",
    });
    setCrmResults([]);
  }

  // ---------- Simpan ----------

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (!isValid || !kursDipakai || savingRef.current) return;
    if (isEdit) {
      if (edit) await submitEdit(edit);
      return;
    }
    if (!kurs) return;

    savingRef.current = true;
    setSaving(true);
    setServerErrors({});
    setNotice("");
    const fail = (message: string) => {
      setNotice(message);
      setNoticeSeq((n) => n + 1);
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), 20_000);
    });
    try {
      const request = createOrder(buildPayload(getValues(), kurs));
      request.catch(() => {}); // jawaban yang datang setelah batas waktu diabaikan
      const result = await Promise.race([request, timeout]);
      if (result === "timeout") fail(PESAN.timeout);
      else if (result.status === 201) {
        setSuccess(result.data);
        window.dispatchEvent(new CustomEvent("order-created", { detail: result.data }));
      } else if (result.status === 422) {
        setServerErrors(result.errors);
        fail(
          result.errors.items?.[0] ??
            `Server menolak ${Object.keys(result.errors).length} isian. Periksa kolom bertanda merah.`,
        );
      } else if (result.status === 409) {
        if (result.kurs_terbaru) setKurs(String(result.kurs_terbaru));
        fail(result.message);
      } else fail(pesanStatus(result.status));
    } catch (error) {
      // Server action gagal di server membawa digest; selain itu jaringan yang putus.
      if (error && typeof error === "object" && "digest" in error) fail(pesanStatus(500));
      else if (navigator.onLine === false) fail(PESAN.offline);
      else fail(PESAN.unreachable);
    } finally {
      clearTimeout(timer);
      savingRef.current = false;
      setSaving(false);
    }
  }

  /** Simpan edit (SPEC § 11.2). Ditolak 409 bila pesanan diubah orang lain sejak modal dibuka. */
  async function submitEdit(data: EditOrderData) {
    savingRef.current = true;
    setSaving(true);
    setServerErrors({});
    setNotice("");
    const fail = (message: string) => {
      setNotice(message);
      setNoticeSeq((n) => n + 1);
    };
    try {
      const result = await updateOrder(data.id, buildPayload(getValues(), data.kurs), data.version);
      if (result.status === 200) {
        showToast(result.message);
        window.dispatchEvent(new CustomEvent(ORDER_UPDATED, { detail: { id: result.id } }));
        router.refresh();
        // Tersimpan: perubahan sementara dibersihkan (bukan diminimalkan).
        hide(() => {
          setEdit(null);
          resetForm();
        });
      } else if (result.status === 422) {
        setServerErrors(result.errors);
        fail(
          result.errors.items?.[0] ??
            `Server menolak ${Object.keys(result.errors).length} isian. Periksa kolom bertanda merah.`,
        );
      } else if (result.status === 409) fail(result.message);
      else if (result.status === 404) fail("Pesanan tidak ditemukan atau sudah dihapus. Muat ulang halaman.");
      else fail(pesanStatus(result.status));
    } catch (error) {
      if (error && typeof error === "object" && "digest" in error) fail(pesanStatus(500));
      else if (navigator.onLine === false) fail(PESAN.offline);
      else fail(PESAN.unreachable);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  if (!hydrated) return null;

  const showDraftTab = !isEdit && phase === "closed" && !success && adaDraf(values);
  const showEditTab = isEdit && phase === "closed" && edit !== null;
  const nama = register("customer.nama");
  const closeLabel = success ? "Tutup" : "Tutup dan buang";
  const waError = (touched || values.customer.whatsapp.length >= 9) && errors.whatsapp;

  return (
    <>
      {open && (
        <div
          className={`fixed inset-0 z-50 overflow-y-auto ${phase === "closing" ? "modal-tutup" : "modal-buka"}`}
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-modal-title"
        >
          <div
            className="modal-latar fixed inset-0"
            // Klik di luar sering tidak sengaja: minimalkan saja, isian tetap disimpan.
            onClick={() => (confirmBuang ? cancelBuang() : close())}
            data-testid="order-modal-latar"
          />

          <div className="pointer-events-none relative mx-auto my-6 w-full max-w-5xl px-4">
            <div className="modal-panel modal-kaca pointer-events-auto relative">
              <div inert={confirmBuang}>
              {/* Kepala */}
              <div className="flex items-center justify-between gap-3 border-b border-pinkmist/20 px-5 py-4 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="min-w-0">
                    <h2 id="order-modal-title" className="text-xl font-bold tracking-tight text-ink">
                      {isEdit ? `Edit Pesanan ${edit?.kode ?? ""}` : "Buat Pesanan"}
                    </h2>
                    <p className="text-xs text-gray-600">
                      {isEdit
                        ? "Kode, link invoice, dan kurs pesanan tidak berubah. Total dihitung ulang otomatis."
                        : "Isi data pemesan dan barang. Total dihitung otomatis."}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="hidden rounded-xl bg-blush px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-berry-700 sm:inline">
                    {isEdit
                      ? `Kurs pesanan: ¥1 = ${formatKurs(kursDipakai ?? 0)}`
                      : kurs
                        ? `Kurs dipakai: ¥1 = ${formatKurs(kurs)}`
                        : "Kurs belum tersedia"}
                  </span>
                  {!success && (
                    <button
                      type="button"
                      onClick={close}
                      className="modal-ikon"
                      title="Minimalkan (draf disimpan)"
                      aria-label="Minimalkan (draf disimpan)"
                    >
                      <MinusIcon className="h-5 w-5" aria-hidden />
                    </button>
                  )}
                  <button
                    ref={tutupRef}
                    type="button"
                    onClick={requestDiscard}
                    className="modal-ikon"
                    title={closeLabel}
                    aria-label={closeLabel}
                  >
                    <XMarkIcon className="h-5 w-5" aria-hidden />
                  </button>
                </div>
              </div>

              {success ? (
                <SuccessPanel success={success} againRef={againRef} onAgain={resetForm} onClose={close} />
              ) : (
                <form onSubmit={submit} onInput={isianBerubah} noValidate className="flex flex-col gap-6 p-5 sm:p-6">
                  {!kursDipakai && (
                    <div className="rounded-xl bg-jasmine px-4 py-3 text-sm font-medium text-gray-900">
                      Kurs belum tersedia, jadi pesanan belum bisa dihitung. Minta admin mengisi kurs manual di header.
                    </div>
                  )}

                  {notice && (
                    <div ref={noticeRef} tabIndex={-1} role="alert" className="alert-error focus:outline-none">
                      {notice}
                    </div>
                  )}

                  {/* Pemesan */}
                  <section className="space-y-3" aria-labelledby="om-pemesan">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 id="om-pemesan" className="card-title">
                        Data Pemesan
                      </h3>
                      <div className="segmented">
                        <button
                          type="button"
                          onClick={useManual}
                          aria-pressed={values.mode === "manual"}
                          className={values.mode === "manual" ? "segmented-item-active" : "segmented-item"}
                        >
                          Pelanggan Baru
                        </button>
                        <button
                          type="button"
                          onClick={useCrm}
                          aria-pressed={values.mode === "crm"}
                          className={values.mode === "crm" ? "segmented-item-active" : "segmented-item"}
                        >
                          Pelanggan Lama
                        </button>
                      </div>
                    </div>

                    {values.mode === "manual" ? (
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div>
                          <label className="field-label" htmlFor="om-nama">
                            Nama pemesan
                          </label>
                          <Input
                            id="om-nama"
                            type="text"
                            maxLength={BATAS.teks}
                            error={galat("nama")}
                            {...nama}
                            ref={(el) => {
                              nama.ref(el);
                              firstFieldRef.current = el;
                            }}
                          />
                          <FieldError id="om-nama" message={galat("nama")} />
                        </div>
                        <div>
                          <label className="field-label" htmlFor="om-wa">
                            No. WhatsApp
                          </label>
                          <Input
                            id="om-wa"
                            type="tel"
                            placeholder="081234567890"
                            maxLength={BATAS.wa}
                            error={waError || server("whatsapp")}
                            {...filtered(register("customer.whatsapp"), "wa", "wa")}
                          />
                          {tolakan.wa && (
                            <p className="mt-1 text-xs text-gray-600" role="status">
                              Hanya angka, +, -, spasi, dan kurung.
                            </p>
                          )}
                          <FieldError id="om-wa" message={waError || server("whatsapp")} />
                        </div>
                        <div>
                          <label className="field-label" htmlFor="om-alamat">
                            Alamat <span className="font-normal text-gray-500">(opsional)</span>
                          </label>
                          <Input
                            id="om-alamat"
                            type="text"
                            maxLength={BATAS.alamat}
                            error={server("alamat")}
                            {...register("customer.alamat")}
                          />
                          <FieldError id="om-alamat" message={server("alamat")} />
                        </div>
                        <p className="text-xs text-gray-600 sm:col-span-3">
                          Pelanggan baru otomatis tersimpan di Daftar Pelanggan. Jika nomor WA sudah terdaftar, pesanan masuk ke pelanggan
                          tersebut.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {values.customer.id ? (
                          <div className="flex items-center justify-between gap-3 rounded-xl border border-pinkmist bg-blush/50 px-4 py-3">
                            <div className="min-w-0">
                              <p className="font-semibold wrap-break-word text-gray-900">{values.customer.nama}</p>
                              <p className="text-sm text-gray-600">{values.customer.whatsapp}</p>
                            </div>
                            <button
                              id="om-crm-ganti"
                              type="button"
                              onClick={() => {
                                setValue("customer.id", null);
                                searchCustomers(crmQuery);
                              }}
                              className="tautan-sentuh shrink-0 text-sm font-medium text-berry-700 hover:underline"
                            >
                              Ganti
                            </button>
                          </div>
                        ) : (
                          <div>
                            <label htmlFor="om-crm-cari" className="sr-only">
                              Cari pelanggan lama
                            </label>
                            <input
                              id="om-crm-cari"
                              ref={crmSearchRef}
                              type="search"
                              value={crmQuery}
                              onChange={(event) => onCrmQuery(event.target.value)}
                              autoComplete="off"
                              placeholder="Cari nama atau nomor WA…"
                              className="field"
                            />
                            <ul className="mt-2 max-h-48 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200 bg-white">
                              {crmResults.map((c) => (
                                <li key={c.id}>
                                  <button
                                    type="button"
                                    onClick={() => pickCustomer(c)}
                                    className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-start text-sm hover:bg-blush"
                                  >
                                    <span className="min-w-0 truncate font-medium text-gray-900" title={c.nama}>
                                      {c.nama}
                                    </span>
                                    <span className="shrink-0 text-gray-600">{c.whatsapp}</span>
                                  </button>
                                </li>
                              ))}
                              {crmLoading && crmResults.length === 0 && (
                                <li className="px-4 py-3 text-sm text-gray-600">Mencari pelanggan…</li>
                              )}
                              {crmFailed && (
                                <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-red-700">
                                  <span>Gagal memuat daftar pelanggan. Periksa koneksi.</span>
                                  <button
                                    type="button"
                                    onClick={() => searchCustomers(crmQuery)}
                                    className="tautan-sentuh shrink-0 font-medium text-berry-700 underline"
                                  >
                                    Coba lagi
                                  </button>
                                </li>
                              )}
                              {!crmLoading && !crmFailed && crmResults.length === 0 && (
                                <li className="px-4 py-3 text-sm text-gray-600">
                                  Tidak ada pelanggan yang cocok. Pilih “Pelanggan Baru” untuk mengisi data pelanggan baru.
                                </li>
                              )}
                            </ul>
                            <FieldError id="om-crm" message={touched ? errors.crm : ""} />
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                  {/* Tanggal & Pilihan Mode Rincian */}
                  <div className="grid gap-3 sm:grid-cols-2 sm:max-w-xl">
                    <div>
                      <label className="field-label" htmlFor="om-tanggal">
                        Tanggal pesanan
                      </label>
                      <Input
                        id="om-tanggal"
                        type="date"
                        error={(touched && errors.tanggal) || server("tanggal")}
                        {...register("tanggal")}
                      />
                      <FieldError
                        id="om-tanggal"
                        message={server("tanggal") || (touched && errors.tanggal ? "Tanggal wajib diisi" : "")}
                      />
                    </div>
                    <div>
                      <label className="field-label" htmlFor="om-tipe-pesanan">
                        Jenis rincian
                      </label>
                      <select
                        id="om-tipe-pesanan"
                        disabled={locked}
                        value={values.tipePesanan ?? "BARANG"}
                        onChange={(e) => {
                          const next = e.target.value === "JASTIP" ? "JASTIP" : "BARANG";
                          setValue("tipePesanan", next, { shouldDirty: true });
                          if (next === "JASTIP" && !values.jastip?.hc_rate_per_kg) {
                            setValue("jastip.hc_rate_per_kg", resolveHcRateForDate(hcRate.history, values.tanggal), {
                              shouldDirty: true,
                            });
                          }
                          isianBerubah();
                        }}
                        className="field mt-1"
                      >
                        <option value="BARANG">Rincian Barang</option>
                        <option value="JASTIP">Rincian Jastip</option>
                      </select>
                    </div>
                  </div>

                  {/* Barang atau Ringkasan Belanja (Jastip) */}
                  <section className="space-y-3" aria-labelledby="om-barang">
                    <h3 id="om-barang" className="card-title">
                      {values.tipePesanan === "JASTIP" ? "Ringkasan Belanja" : "Rincian Barang"}
                    </h3>
                    {infoDraf && values.tipePesanan !== "JASTIP" && (
                      <p className="text-sm text-success-700" role="status">
                        {infoDraf}
                      </p>
                    )}
                    {locked && (
                      <p
                        className="flex items-start gap-2 rounded-xl bg-jasmine px-4 py-3 text-sm font-medium text-gray-900"
                        data-testid="om-terkunci"
                      >
                        <LockClosedIcon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                        {edit?.barang_terkunci}
                      </p>
                    )}

                    {values.tipePesanan === "JASTIP" ? (() => {
                      const j = values.jastip ?? emptyJastip(defaultHcRate);
                      const parsed = readJastip(j);
                      const yuanBacaan = bacaanYuan(j.total_harga_yuan);
                      const rateBacaan = bacaanOngkir(j.hc_rate_per_kg);
                      const hcField = filtered(register("jastip.hc_rate_per_kg"), "angka", "hcRate");
                      return (
                        <div className="space-y-4">
                          <p className="text-xs text-gray-600">
                            Masukkan total belanja pelanggan, tidak perlu input nama barang satu per satu.
                          </p>
                          <div className="grid gap-3 sm:grid-cols-3">
                            <div>
                              <label className="field-label" htmlFor="om-jastip-qty">
                                Total barang (kuantitas)
                              </label>
                              <div className="relative">
                                <Input
                                  id="om-jastip-qty"
                                  readOnly={locked}
                                  type="number"
                                  min={1}
                                  max={BATAS.qty}
                                  step={1}
                                  inputMode="numeric"
                                  placeholder="25"
                                  className="pe-12 tabular-nums"
                                  onKeyDown={tolakHurufAngka}
                                  error={galat("jastip.qty") || server("jastip_qty")}
                                  {...register("jastip.qty")}
                                />
                                <span className="pointer-events-none absolute inset-e-3 top-1/2 -translate-y-1/2 pt-1 text-xs font-medium text-gray-500">
                                  pcs
                                </span>
                              </div>
                              <FieldError id="om-jastip-qty" message={galat("jastip.qty") || server("jastip_qty")} />
                            </div>

                            <div>
                              <label className="field-label" htmlFor="om-jastip-yuan">
                                Total harga barang (¥)
                              </label>
                              <Input
                                id="om-jastip-yuan"
                                readOnly={locked}
                                type="text"
                                inputMode="decimal"
                                maxLength={BATAS.inputYuan}
                                placeholder="1.250,00"
                                className="tabular-nums"
                                error={galat("jastip.total_harga_yuan") || server("jastip_harga_yuan")}
                                {...filtered(register("jastip.total_harga_yuan"), "angka", "jastipYuan")}
                              />
                              {tolakan.jastipYuan && (
                                <p className="mt-1 text-xs text-gray-600" role="status">
                                  Hanya angka, titik, dan koma.
                                </p>
                              )}
                              {yuanBacaan && !galat("jastip.total_harga_yuan") && (
                                <p className="mt-1 text-xs text-gray-600">= {formatYuan(yuanBacaan)}</p>
                              )}
                              <FieldError
                                id="om-jastip-yuan"
                                message={galat("jastip.total_harga_yuan") || server("jastip_harga_yuan")}
                              />
                            </div>

                            <div>
                              <label className="field-label" htmlFor="om-jastip-berat">
                                Total berat (kg)
                              </label>
                              <div className="relative">
                                <Input
                                  id="om-jastip-berat"
                                  readOnly={locked}
                                  type="text"
                                  inputMode="decimal"
                                  maxLength={BATAS.inputBerat}
                                  placeholder="8,5"
                                  className="pe-10 tabular-nums"
                                  error={galat("jastip.berat_kg") || server("jastip_berat_kg")}
                                  {...filtered(register("jastip.berat_kg"), "angka", "jastipBerat")}
                                />
                                <span className="pointer-events-none absolute inset-e-3 top-1/2 -translate-y-1/2 pt-1 text-xs font-medium text-gray-500">
                                  kg
                                </span>
                              </div>
                              {tolakan.jastipBerat && (
                                <p className="mt-1 text-xs text-gray-600" role="status">
                                  Hanya angka, titik, dan koma.
                                </p>
                              )}
                              <FieldError
                                id="om-jastip-berat"
                                message={galat("jastip.berat_kg") || server("jastip_berat_kg")}
                              />
                            </div>
                          </div>

                          {/* Perhitungan Fee HC */}
                          <div className="rounded-2xl border border-pinkmist/30 bg-white/70 p-4 space-y-3">
                            <h4 className="text-sm font-bold text-berry-700">Perhitungan Fee HC</h4>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label className="field-label" htmlFor="om-jastip-rate">
                                  Tarif berat / kg (Rp)
                                </label>
                                <Input
                                  id="om-jastip-rate"
                                  readOnly={locked}
                                  type="text"
                                  inputMode="numeric"
                                  maxLength={BATAS.inputHcRate}
                                  placeholder="35.000"
                                  className="tabular-nums"
                                  error={galat("jastip.hc_rate_per_kg") || server("hc_rate_per_kg")}
                                  {...hcField}
                                  onChange={(e) => {
                                    setCustomHcRate(true);
                                    return hcField.onChange(e);
                                  }}
                                />
                                {rateBacaan && !galat("jastip.hc_rate_per_kg") && (
                                  <p className="mt-1 text-xs text-gray-600">= {formatIdr(rateBacaan)} / kg</p>
                                )}
                                <p className="mt-1 text-[11px] text-gray-600">
                                  Tersimpan otomatis sesuai tanggal pesanan; perubahan tarif nanti tidak mengubah pesanan ini.
                                </p>
                                <FieldError
                                  id="om-jastip-rate"
                                  message={galat("jastip.hc_rate_per_kg") || server("hc_rate_per_kg")}
                                />
                              </div>

                              <div className="rounded-xl bg-blush/40 px-4 py-3 flex flex-col justify-center">
                                <p className="text-xs font-medium text-gray-600">Total biaya berat / HC</p>
                                <p className="mt-0.5 text-lg font-bold tabular-nums text-gray-900" data-testid="om-biaya-hc">
                                  {formatIdr(biayaHcIdr)}
                                </p>
                                <p className="mt-0.5 text-xs tabular-nums text-gray-600">
                                  {parsed.berat ? formatBerat(parsed.berat) : "0 kg"} ×{" "}
                                  {parsed.rate ? formatIdr(parsed.rate) : "Rp 0"}
                                </p>
                              </div>
                            </div>

                            {/* Ringkasan komponen tagihan */}
                            <dl className="space-y-1.5 border-t border-pinkmist/20 pt-3 text-sm">
                              <div className="flex justify-between gap-2">
                                <dt className="text-gray-600">
                                  Total harga barang ({formatYuan(totalModalYuan)} × kurs)
                                </dt>
                                <dd className="font-medium tabular-nums text-gray-900">{formatIdr(hargaBarangIdr)}</dd>
                              </div>
                              <div className="flex justify-between gap-2">
                                <dt className="text-gray-600">Biaya HC</dt>
                                <dd className="font-medium tabular-nums text-gray-900">{formatIdr(biayaHcIdr)}</dd>
                              </div>
                            </dl>
                          </div>
                        </div>
                      );
                    })() : (
                      <>
                        <div
                          className="hidden grid-cols-12 gap-2 px-1 text-xs font-semibold text-gray-600 lg:grid"
                          aria-hidden
                        >
                          <div className="col-span-3">Nama barang</div>
                          <div className="col-span-2">Harga beli (¥)</div>
                          <div className="col-span-1">Qty</div>
                          <div className="col-span-1">Fee %</div>
                          <div className="col-span-2">Ongkir (Rp)</div>
                          <div className="col-span-2 text-end">Harga satuan / Subtotal</div>
                          <div className="col-span-1" />
                        </div>

                        {fields.map((field, i) => {
                          const item = values.items[i] ?? field;
                          const yuanBacaan = bacaanYuan(item.harga_yuan);
                          const ongkirBacaan = bacaanOngkir(item.ongkir_idr);
                          const itemError = (kolom: string) => galat(`items.${i}.${kolom}`);
                          const subtotalError = errors[`items.${i}.subtotal`];
                          return (
                            <div
                              key={field.id}
                              className={`grid grid-cols-2 gap-2 rounded-2xl border border-gray-100 p-3 lg:grid-cols-12 lg:items-start lg:border-0 lg:p-1 ${item.baru ? "anim-item-in" : ""}`}
                            >
                              <div className="col-span-2 lg:col-span-3">
                                <label className="text-xs text-gray-600 lg:sr-only" htmlFor={`om-nama-${i}`}>
                                  Nama barang
                                </label>
                                <Input
                                  id={`om-nama-${i}`}
                                  readOnly={locked}
                                  type="text"
                                  maxLength={BATAS.teks}
                                  error={itemError("nama_barang")}
                                  {...register(`items.${i}.nama_barang`)}
                                />
                                <FieldError id={`om-nama-${i}`} message={itemError("nama_barang")} />
                                {!locked && (
                                  <button
                                    id={`om-katalog-btn-${i}`}
                                    type="button"
                                    onClick={() => setKatalogRow(katalogRow === i ? null : i)}
                                    aria-expanded={katalogRow === i}
                                    aria-controls={katalogRow === i ? `om-katalog-${i + 1}` : undefined}
                                    aria-label={`Katalog untuk barang ${i + 1}`}
                                    className="tautan-sentuh mt-1 inline-flex items-center gap-1 rounded-md px-1 text-xs font-medium text-berry-700 hover:underline"
                                  >
                                    <BookOpenIcon className="h-3.5 w-3.5" aria-hidden />
                                    Katalog
                                  </button>
                                )}
                              </div>
                              <div className="lg:col-span-2">
                                <label className="text-xs text-gray-600 lg:sr-only" htmlFor={`om-yuan-${i}`}>
                                  Harga beli (¥)
                                </label>
                                <Input
                                  id={`om-yuan-${i}`}
                                  readOnly={locked}
                                  type="text"
                                  inputMode="decimal"
                                  maxLength={BATAS.inputYuan}
                                  placeholder="0,00"
                                  className="tabular-nums"
                                  error={itemError("harga_yuan")}
                                  {...filtered(register(`items.${i}.harga_yuan`), "angka", `yuan${field.id}`)}
                                />
                                {tolakan[`yuan${field.id}`] && (
                                  <p className="mt-1 text-xs text-gray-600" role="status">
                                    Hanya angka, titik, dan koma.
                                  </p>
                                )}
                                {yuanBacaan && !itemError("harga_yuan") && (
                                  <p className="mt-1 text-xs text-gray-600">= {formatYuan(yuanBacaan)}</p>
                                )}
                                <FieldError id={`om-yuan-${i}`} message={itemError("harga_yuan")} />
                              </div>
                              <div className="lg:col-span-1">
                                <label className="text-xs text-gray-600 lg:sr-only" htmlFor={`om-qty-${i}`}>
                                  Qty
                                </label>
                                <Input
                                  id={`om-qty-${i}`}
                                  readOnly={locked}
                                  type="number"
                                  min={1}
                                  max={BATAS.qty}
                                  step={1}
                                  inputMode="numeric"
                                  className="tabular-nums"
                                  onKeyDown={tolakHurufAngka}
                                  error={itemError("qty")}
                                  {...register(`items.${i}.qty`)}
                                />
                                <FieldError id={`om-qty-${i}`} message={itemError("qty")} />
                              </div>
                              <div className="lg:col-span-1">
                                <label className="text-xs text-gray-600 lg:sr-only" htmlFor={`om-fee-${i}`}>
                                  Fee %
                                </label>
                                <Input
                                  id={`om-fee-${i}`}
                                  readOnly={locked}
                                  type="number"
                                  min={0}
                                  max={100}
                                  step={1}
                                  inputMode="decimal"
                                  placeholder="%"
                                  className="tabular-nums"
                                  onKeyDown={tolakHurufAngka}
                                  error={itemError("fee_persen")}
                                  {...register(`items.${i}.fee_persen`)}
                                />
                                <FieldError id={`om-fee-${i}`} message={itemError("fee_persen")} />
                              </div>
                              <div className="lg:col-span-2">
                                <label className="text-xs text-gray-600 lg:sr-only" htmlFor={`om-ongkir-${i}`}>
                                  Ongkir (Rp)
                                </label>
                                <Input
                                  id={`om-ongkir-${i}`}
                                  readOnly={locked}
                                  type="text"
                                  inputMode="numeric"
                                  maxLength={BATAS.inputOngkir}
                                  placeholder="0"
                                  className="tabular-nums"
                                  error={itemError("ongkir_idr")}
                                  {...filtered(register(`items.${i}.ongkir_idr`), "angka", `ongkir${field.id}`)}
                                />
                                {tolakan[`ongkir${field.id}`] && (
                                  <p className="mt-1 text-xs text-gray-600" role="status">
                                    Hanya angka, titik, dan koma.
                                  </p>
                                )}
                                {ongkirBacaan && !itemError("ongkir_idr") && (
                                  <p className="mt-1 text-xs text-gray-600">= {formatIdr(ongkirBacaan)}</p>
                                )}
                                <FieldError id={`om-ongkir-${i}`} message={itemError("ongkir_idr")} />
                              </div>
                              <div className="col-span-2 flex items-baseline justify-between gap-2 text-sm lg:col-span-2 lg:block lg:pt-1 lg:text-end">
                                <p className="whitespace-nowrap text-gray-600" data-testid={`om-satuan-${i}`}>
                                  {formatIdr(hargaSatuanItem(item, kursDipakai))} /pcs
                                </p>
                                <p className="font-semibold text-gray-900 wrap-anywhere" data-testid={`om-subtotal-${i}`}>
                                  {formatIdr(subtotalItem(item, kursDipakai))}
                                </p>
                                {subtotalError && <p className="text-xs text-red-600">{subtotalError}</p>}
                              </div>
                              <div className="col-span-2 text-end lg:col-span-1 lg:pt-1">
                                {fields.length > 1 && !locked && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setKatalogRow(null);
                                      remove(i);
                                    }}
                                    title={`Hapus barang ${i + 1}`}
                                    aria-label={`Hapus barang ${i + 1}`}
                                    className="btn btn-sm modal-hapus h-8 w-8 p-0"
                                  >
                                    <TrashIcon className="h-4 w-4" aria-hidden />
                                  </button>
                                )}
                              </div>
                              {katalogRow === i && !locked && (
                                <CatalogPicker
                                  rowNumber={i + 1}
                                  rowName={item.nama_barang.trim()}
                                  rowFilled={barisBerisi(item)}
                                  itemCount={fields.length}
                                  onPick={pilihKatalog}
                                  onClose={() => {
                                    setKatalogRow(null);
                                    requestAnimationFrame(() => document.getElementById(`om-katalog-btn-${i}`)?.focus());
                                  }}
                                />
                              )}
                            </div>
                          );
                        })}

                        <div className={`flex flex-wrap items-center gap-3 ${locked ? "hidden" : ""}`}>
                          <button
                            type="button"
                            onClick={addItem}
                            disabled={fields.length >= BATAS.item}
                            className="btn-outline border-dashed"
                          >
                            <PlusIcon className="h-4 w-4" aria-hidden />
                            Tambah Barang
                          </button>
                          {fields.length >= BATAS.item && (
                            <p className="text-xs text-gray-600">
                              Maksimal 50 barang per pesanan. Buat pesanan baru untuk barang berikutnya.
                            </p>
                          )}
                        </div>
                      </>
                    )}
                  </section>

                  {/* Catatan */}
                  <div>
                    <label className="field-label" htmlFor="om-catatan">
                      Catatan <span className="font-normal text-gray-500">(opsional)</span>
                    </label>
                    <textarea
                      id="om-catatan"
                      rows={2}
                      maxLength={BATAS.catatan}
                      aria-invalid={server("catatan") ? true : undefined}
                      className="field mt-1"
                      {...register("catatan")}
                    />
                    <FieldError id="om-catatan" message={server("catatan")} />
                  </div>

                  {/* Total dan Simpan */}
                  <div className="flex flex-col gap-4 rounded-2xl border border-pinkmist/40 bg-blush/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                    {/* HP: total ditumpuk agar angka terbesar tetap satu baris; patah baris hanya cadangan */}
                    <div className="grid min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2 min-[420px]:gap-6">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-gray-600">Total modal Yuan</p>
                        <p className="text-lg font-semibold text-gray-900 wrap-anywhere" data-testid="om-total-yuan">
                          {formatYuan(totalModalYuan.toNumber() === shownModalYuan ? totalModalYuan : shownModalYuan)}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-gray-600">Total tagihan</p>
                        <p className="text-2xl font-bold text-berry-700 wrap-anywhere" data-testid="om-total-tagihan">
                          {formatIdr(
                            totalTagihan.toNumber() === shownTagihan ? totalTagihan : Math.round(shownTagihan),
                          )}
                        </p>
                        {errors.total && <p className="mt-1 text-xs font-medium text-red-700">{errors.total}</p>}
                        {dpError && (
                          <p className="mt-1 text-xs font-medium text-red-700" data-testid="om-dp-error">
                            {dpError}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="sm:text-end">
                      <button
                        type="submit"
                        disabled={!isValid || saving}
                        className="btn-primary w-full px-6 py-2.5 sm:w-auto"
                      >
                        {saving && <Spinner />}
                        {saving ? "Menyimpan…" : isEdit ? "Simpan Perubahan" : "Simpan Pesanan"}
                      </button>
                      {!isValid && (
                        <p className="mt-1 text-xs text-gray-600">
                          Lengkapi data dengan benar untuk menyimpan.{" "}
                          <button
                            type="button"
                            onClick={() => setTouched(true)}
                            className="tautan-sentuh font-medium text-berry-700 underline"
                          >
                            Lihat yang belum lengkap
                          </button>
                        </p>
                      )}
                    </div>
                  </div>
                </form>
              )}
              </div>

              {/* Konfirmasi tombol X (SPEC § 11.11): isi modal di belakangnya tidak bisa difokus. */}
              {confirmBuang && (
                <div className="absolute inset-0 z-10 flex items-start justify-center rounded-[1.75rem] bg-ink/30 p-4 pt-24">
                  <div
                    ref={confirmBoxRef}
                    role="alertdialog"
                    aria-modal="true"
                    aria-labelledby="om-buang-judul"
                    aria-describedby="om-buang-isi"
                    className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
                  >
                    <h3 id="om-buang-judul" className="text-lg font-bold text-ink">
                      {isEdit ? "Batalkan perubahan?" : "Buang pesanan ini?"}
                    </h3>
                    <p id="om-buang-isi" className="mt-1 text-sm text-gray-700">
                      {isEdit ? "Perubahan yang belum disimpan akan hilang." : "Data yang sudah diisi akan hilang."}
                    </p>
                    <div className="mt-4 flex justify-end gap-2">
                      <button ref={batalBuangRef} type="button" onClick={cancelBuang} className="btn-secondary">
                        Batal
                      </button>
                      <button type="button" onClick={discard} className="btn bg-red-700 text-white hover:bg-red-800">
                        {isEdit ? "Buang perubahan" : "Buang"}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tombol melayang: modal diminimalkan dan masih ada isian yang belum disimpan (SPEC § 11.11). */}
      {showDraftTab && (
        <div
          role="region"
          aria-label="Draf pesanan yang belum disimpan"
          className="tab-draf menu-kaca fixed inset-e-4 bottom-4 z-40 max-w-[calc(100vw-2rem)] rounded-full sm:max-w-xs"
        >
          <button
            type="button"
            onClick={() => openModal({})}
            className="flex w-full items-center gap-3 rounded-full py-2 ps-2 pe-4 text-start"
          >
            <span className="icon-box h-9 w-9 shrink-0">
              <ShoppingBagIcon className="h-4 w-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-berry-700">Lanjutkan draf pesanan</span>
              <span className="block truncate text-xs text-gray-600">
                {ringkasanDraf(values)}, {formatIdr(totalTagihan)}
              </span>
            </span>
          </button>
        </div>
      )}
      {showEditTab && (
        <div
          role="region"
          aria-label="Perubahan pesanan yang belum disimpan"
          className="tab-draf menu-kaca fixed inset-e-4 bottom-20 z-40 max-w-[calc(100vw-2rem)] rounded-full sm:max-w-xs"
        >
          <button
            type="button"
            onClick={resumeEdit}
            className="flex w-full items-center gap-3 rounded-full py-2 ps-2 pe-4 text-start"
          >
            <span className="icon-box h-9 w-9 shrink-0">
              <PencilSquareIcon className="h-4 w-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-berry-700">Lanjutkan edit {edit.kode}</span>
              <span className="block truncate text-xs text-gray-600">Perubahan belum disimpan</span>
            </span>
          </button>
        </div>
      )}
    </>
  );
}

function SuccessPanel({
  success,
  againRef,
  onAgain,
  onClose,
}: {
  success: CreatedOrder;
  againRef: RefObject<HTMLButtonElement | null>;
  onAgain: () => void;
  onClose: () => void;
}) {
  // Sekali jalan: lingkaran muncul, cincin menyebar, centang tergambar, isi naik bertahap (SPEC § 7.8).
  return (
    <div className="space-y-4 p-6 text-center">
      <div className="anim-success-pop mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success/15 text-success-700">
        <svg className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
          <path
            className="anim-check-draw"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2.25}
            d="M5 13l4 4L19 7"
          />
        </svg>
      </div>
      <p
        className="anim-fade-up text-lg font-semibold text-gray-900"
        style={{ "--i": 0 } as CSSProperties}
        role="status"
      >
        {success.message}
      </p>
      <p className="anim-fade-up text-gray-600" style={{ "--i": 1 } as CSSProperties}>
        <span className="wrap-break-word">{success.pelanggan}</span>
        {success.pelanggan_baru && (
          <Badge variant="berry" className="ms-1">
            Pelanggan baru tersimpan di Daftar Pelanggan
          </Badge>
        )}
        <span className="block">
          Total tagihan <span className="font-semibold text-gray-900">{formatIdr(success.total_tagihan)}</span>
        </span>
      </p>
      <div className="anim-fade-up flex flex-wrap justify-center gap-3 pt-2" style={{ "--i": 2 } as CSSProperties}>
        <button ref={againRef} type="button" onClick={onAgain} className="btn-primary">
          <PlusIcon className="h-4 w-4" aria-hidden />
          Buat Pesanan Lain
        </button>
        <button type="button" onClick={onClose} className="btn-secondary">
          Tutup
        </button>
      </div>
    </div>
  );
}

function Input({
  error,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  error?: string | false;
  ref?: Ref<HTMLInputElement>;
}) {
  return (
    <input
      autoComplete="off"
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${props.id}-error` : undefined}
      className={`field mt-1 ${className}`}
      {...props}
    />
  );
}

function FieldError({ id, message }: { id: string; message?: string | false }) {
  if (!message) return null;
  return (
    <p id={`${id}-error`} className="field-error">
      {message}
    </p>
  );
}

function Spinner() {
  return (
    <svg className="spinner h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
