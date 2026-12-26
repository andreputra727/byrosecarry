"use client";

import { useEffect, useRef, useState } from "react";
import { MagnifyingGlassIcon, PhotoIcon, PlusIcon, XMarkIcon } from "@heroicons/react/24/outline";
import type { CatalogOption } from "@/lib/catalog";
import { formatIdr, formatYuan } from "@/lib/format";
import { BATAS } from "@/lib/order/parse";

/**
 * Panel "Katalog" di bawah satu baris barang modal Buat/Edit Pesanan (SPEC § 11.8).
 * Cari judul, kategori, atau supplier; pilih untuk mengisi barang ini (konfirmasi bila sudah diisi),
 * atau tambahkan sebagai barang baru. Tidak ada data profit di sini.
 */

/** “Nama” dalam tanda kutip; nama panjang dipotong “…” di layar, teks lengkap tetap ada untuk pembaca layar. */
function Kutip({ nama }: { nama: string }) {
  return (
    <span className="font-semibold" title={nama}>
      “<span className="inline-block max-w-[12rem] truncate align-bottom sm:max-w-[20rem]">{nama}</span>”
    </span>
  );
}
export function CatalogPicker({
  rowNumber,
  rowName,
  rowFilled,
  itemCount,
  onPick,
  onClose,
}: {
  rowNumber: number;
  /** Nama barang yang sekarang ada di baris ini (untuk pesan konfirmasi). */
  rowName: string;
  rowFilled: boolean;
  itemCount: number;
  onPick: (item: CatalogOption, mode: "isi" | "baru") => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CatalogOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState<CatalogOption | null>(null);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const penuh = itemCount >= BATAS.item;
  const panelId = `om-katalog-${rowNumber}`;

  async function search(q: string) {
    const nomor = ++seq.current;
    setLoading(true);
    setFailed(false);
    try {
      const response = await fetch(`/catalog/search?q=${encodeURIComponent(q)}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as CatalogOption[];
      if (nomor === seq.current) setResults(data);
    } catch {
      if (nomor === seq.current) {
        setResults([]);
        setFailed(true);
      }
    } finally {
      if (nomor === seq.current) setLoading(false);
    }
  }

  useEffect(() => {
    inputRef.current?.focus();
    // Daftar awal (barang terbaru) dimuat begitu panel terbuka.
    timer.current = setTimeout(() => void search(""), 0);
    return () => clearTimeout(timer.current);
  }, []);

  useEffect(() => {
    if (confirm) confirmRef.current?.focus();
  }, [confirm]);

  function onQuery(q: string) {
    setQuery(q);
    setConfirm(null);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void search(q), 300);
  }

  function choose(item: CatalogOption) {
    if (rowFilled) setConfirm(item);
    else onPick(item, "isi");
  }

  return (
    <div
      id={panelId}
      role="region"
      aria-label={`Pilih barang ${rowNumber} dari katalog`}
      className="col-span-2 rounded-2xl border border-pinkmist/50 bg-white p-3 shadow-sm lg:col-span-12"
      data-testid="katalog-panel"
    >
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <MagnifyingGlassIcon
            className="pointer-events-none absolute inset-s-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
            aria-hidden
          />
          <label htmlFor={`${panelId}-cari`} className="sr-only">
            Cari barang katalog
          </label>
          <input
            ref={inputRef}
            id={`${panelId}-cari`}
            type="search"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            // Enter di kotak cari tidak boleh mengirim formulir pesanan: cari sekarang saja.
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              clearTimeout(timer.current);
              void search(query);
            }}
            autoComplete="off"
            maxLength={100}
            placeholder="Cari judul, kategori, atau supplier…"
            className="field ps-9"
          />
        </div>
        <button type="button" onClick={onClose} className="modal-ikon" aria-label="Tutup katalog" title="Tutup katalog">
          <XMarkIcon className="h-5 w-5" aria-hidden />
        </button>
      </div>

      {confirm ? (
        <div
          className="mt-3 rounded-xl bg-jasmine px-4 py-3 text-sm text-gray-900"
          role="alertdialog"
          aria-label={`Barang ${rowNumber} sudah diisi`}
          data-testid="katalog-konfirmasi"
        >
          {/* Nama panjang dipotong "…" lewat CSS; teks lengkapnya tetap ada untuk pembaca layar. */}
          <p>
            Barang {rowNumber} sudah diisi <Kutip nama={rowName || "barang lain"} />.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              ref={confirmRef}
              type="button"
              onClick={() => onPick(confirm, "isi")}
              // Nama lengkap untuk pembaca layar; di layar nama panjang dipotong "…".
              aria-label={`Ganti dengan “${confirm.judul}”`}
              className="btn-primary btn-sm max-w-full min-w-0"
            >
              <span className="min-w-0">
                Ganti dengan <Kutip nama={confirm.judul} />
              </span>
            </button>
            <button
              type="button"
              onClick={() => onPick(confirm, "baru")}
              disabled={penuh}
              className="btn-outline btn-sm"
            >
              <PlusIcon className="h-4 w-4" aria-hidden /> Tambahkan sebagai barang baru
            </button>
            <button type="button" onClick={() => setConfirm(null)} className="btn-ghost btn-sm">
              Batal
            </button>
          </div>
          {penuh && <p className="mt-2 text-xs">Sudah 50 barang, tidak bisa menambah barang lagi.</p>}
        </div>
      ) : (
        <ul className="mt-2 max-h-72 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-100">
          {results.map((item) => (
            <li key={item.id} className="flex items-center gap-2 pe-2">
              <button
                type="button"
                onClick={() => choose(item)}
                className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-start hover:bg-blush"
                aria-label={`Pilih ${item.judul}, ${formatYuan(item.harga_modal_yuan)}`}
              >
                {item.foto_url ? (
                  // Foto kecil dari route /storage yang memeriksa login; ukuran tetap supaya daftar tidak bergeser.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.foto_url}
                    alt=""
                    width={40}
                    height={40}
                    loading="lazy"
                    className="h-10 w-10 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blush text-berry-700">
                    <PhotoIcon className="h-5 w-5" aria-hidden />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-gray-900" title={item.judul}>
                    {item.judul}
                  </span>
                  <span className="block truncate text-xs text-gray-600">
                    {item.kategori}
                    {item.supplier ? ` · ${item.supplier}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-end text-sm tabular-nums">
                  <span className="block font-semibold text-gray-900">{formatYuan(item.harga_modal_yuan)}</span>
                  {item.harga_jual_idr && (
                    <span className="block text-xs text-gray-600">Jual {formatIdr(item.harga_jual_idr)}</span>
                  )}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onPick(item, "baru")}
                disabled={penuh}
                title={penuh ? "Sudah 50 barang" : "Tambahkan sebagai barang baru"}
                aria-label={`Tambahkan ${item.judul} sebagai barang baru`}
                className="btn-ghost btn-sm h-8 w-8 shrink-0 p-0 max-sm:min-w-11"
              >
                <PlusIcon className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
          {loading && results.length === 0 && <li className="px-4 py-3 text-sm text-gray-600">Mencari barang…</li>}
          {failed && (
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-red-700">
              <span>Gagal memuat katalog. Periksa koneksi.</span>
              <button
                type="button"
                onClick={() => void search(query)}
                className="tautan-sentuh shrink-0 font-medium text-berry-700 underline"
              >
                Coba lagi
              </button>
            </li>
          )}
          {!loading && !failed && results.length === 0 && (
            <li className="px-4 py-3 text-sm text-gray-600">
              {query.trim() ? "Tidak ada barang yang cocok." : "Katalog masih kosong."}
            </li>
          )}
        </ul>
      )}
      {!confirm && (
        <p className="mt-2 text-xs text-gray-600">
          Nama dan harga Yuan disalin ke pesanan; mengubah katalog nanti tidak mengubah pesanan ini.
        </p>
      )}
    </div>
  );
}
