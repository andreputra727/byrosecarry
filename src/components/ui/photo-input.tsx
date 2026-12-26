"use client";

import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowUpTrayIcon, CubeIcon, TrashIcon } from "@heroicons/react/24/outline";
import { ICON_BUTTON } from "./icon-button";

/**
 * Input foto dengan pratinjau (SPEC § 7.4). Input file asli disembunyikan agar teks tombol berbahasa Indonesia.
 * Hapus foto: tombol tempat sampah (hanya saat ada foto) → pratinjau langsung jadi placeholder, file baru yang
 * belum disimpan ikut batal, dan bila yang dihapus foto tersimpan muncul "Urungkan" dengan hapus_foto=1.
 * Foto tersimpan baru benar-benar dihapus dari server saat form disimpan.
 */
export function PhotoInput({
  current,
  label,
  error,
}: {
  /** URL foto tersimpan, atau null. */
  current: string | null;
  label: string;
  error?: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const trashRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState<string | null>(current);
  const [hapus, setHapus] = useState(false);
  const [fileName, setFileName] = useState("");
  const objectUrl = useRef<string | null>(null);

  const release = () => {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
  };
  useEffect(() => release, []);

  function pilih(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    release();
    objectUrl.current = URL.createObjectURL(file);
    setPreview(objectUrl.current);
    setFileName(file.name);
    setHapus(false);
  }

  function hapusFoto() {
    if (fileRef.current) fileRef.current.value = ""; // file baru yang belum disimpan ikut dibatalkan
    release();
    // flushSync: tombol Urungkan sudah tampil saat fokus dipindah ke sana.
    flushSync(() => {
      setFileName("");
      setPreview(null);
      setHapus(Boolean(current)); // hanya foto tersimpan yang perlu dihapus di server
    });
    (current ? undoRef : fileRef).current?.focus();
  }

  function urungkan() {
    flushSync(() => {
      setHapus(false);
      setPreview(current);
    });
    trashRef.current?.focus();
  }

  return (
    <div>
      <span className="field-label">
        {label} <span className="font-normal text-gray-600">(opsional, maks. 2 MB)</span>
      </span>
      <input type="hidden" name="hapus_foto" value={hapus ? "1" : "0"} />
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <div className="flex h-28 w-36 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-pinkmist bg-blush/50 text-berry/50">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- foto lokal di balik login, bukan untuk next/image
            <img src={preview} alt="Pratinjau foto" className="h-full w-full object-cover" />
          ) : (
            <CubeIcon className="h-8 w-8" aria-hidden />
          )}
        </div>
        <div className="min-w-0 space-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <label className="btn-outline cursor-pointer focus-within:ring-2 focus-within:ring-berry-700 focus-within:ring-offset-2">
              <ArrowUpTrayIcon className="h-4 w-4" aria-hidden />
              <span>{preview ? "Ganti Foto" : "Pilih Foto"}</span>
              <input
                ref={fileRef}
                type="file"
                name="foto"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                aria-invalid={error ? true : undefined}
                aria-describedby="foto-status"
                onChange={pilih}
              />
            </label>
            {preview && (
              <button
                ref={trashRef}
                type="button"
                onClick={hapusFoto}
                aria-label="Hapus foto"
                title="Hapus foto"
                className={ICON_BUTTON.outlineMd}
              >
                <TrashIcon className="h-5 w-5" aria-hidden />
              </button>
            )}
            {hapus && (
              <button ref={undoRef} type="button" onClick={urungkan} className="btn-ghost px-3">
                Urungkan
              </button>
            )}
          </div>
          <p id="foto-status" className="field-hint truncate" role="status">
            {hapus ? "Foto akan dihapus saat disimpan." : fileName || "JPG, PNG, atau WEBP."}
          </p>
        </div>
      </div>
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
