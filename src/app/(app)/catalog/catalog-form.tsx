"use client";

import Link from "next/link";
import { type Resolver, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Card } from "@/components/ui/card";
import { PhotoInput } from "@/components/ui/photo-input";
import { useHydrated } from "@/lib/use-hydrated";
import { catalogSchema } from "@/lib/validation/catalog";
import { submitWithPhoto } from "@/lib/photo-submit";
import { createCatalogItem, updateCatalogItem } from "./actions";

export type CatalogFormItem = {
  id: string;
  fotoUrl: string | null;
  kategori: string;
  judul: string;
  supplier: string;
  wechat: string;
  harga_modal_yuan: string;
  harga_jual_idr: string;
  link_china: string;
};

type Values = Omit<CatalogFormItem, "id" | "fotoUrl"> & { foto?: string };

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="field-error">
      {message}
    </p>
  ) : null;
}

export function CatalogForm({ item, kategoriList }: { item?: CatalogFormItem; kategoriList: string[] }) {
  const hydrated = useHydrated();
  const defaults = {
    kategori: item?.kategori ?? "",
    judul: item?.judul ?? "",
    supplier: item?.supplier ?? "",
    wechat: item?.wechat ?? "",
    harga_modal_yuan: item?.harga_modal_yuan ?? "",
    harga_jual_idr: item?.harga_jual_idr ?? "",
    link_china: item?.link_china ?? "",
  };
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(catalogSchema) as unknown as Resolver<Values>,
    defaultValues: defaults,
  });

  const onSubmit = handleSubmit((_values, event) =>
    submitWithPhoto(
      event!.target as HTMLFormElement, (data) => (item ? updateCatalogItem(item.id, data) : createCatalogItem(data)), (field, message) =>
      setError(field as keyof Values, { message }),
    ),
  );

  // defaultValue juga ditulis ke HTML server, jadi isian lama sudah tampil sebelum hidrasi.
  const field = (name: keyof typeof defaults) => ({
    id: name,
    defaultValue: defaults[name],
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
    ...register(name),
  });

  return (
    <form method="post" encType="multipart/form-data" onSubmit={onSubmit} noValidate>
      <fieldset disabled={!hydrated} className="max-w-3xl min-w-0 space-y-4 sm:space-y-6">
        <Card pekat title="Info Barang" subtitle="Yang tampil di kartu katalog.">
          <div className="space-y-4">
            <PhotoInput current={item?.fotoUrl ?? null} label="Foto barang" error={errors.foto?.message} />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="judul" className="field-label">
                  Judul barang
                </label>
                <input type="text" required className="field mt-1" {...field("judul")} />
                <FieldError id="judul-error" message={errors.judul?.message} />
              </div>
              <div>
                <label htmlFor="kategori" className="field-label">
                  Kategori
                </label>
                <input
                  type="text"
                  required
                  list="kategori-list"
                  placeholder="mis. Tas, Sepatu, Elektronik"
                  className="field mt-1"
                  {...field("kategori")}
                />
                <datalist id="kategori-list">
                  {kategoriList.map((kategori) => (
                    <option key={kategori} value={kategori} />
                  ))}
                </datalist>
                <FieldError id="kategori-error" message={errors.kategori?.message} />
              </div>
            </div>
          </div>
        </Card>

        <Card pekat title="Supplier di China">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="supplier" className="field-label">
                Supplier / toko
              </label>
              <input type="text" className="field mt-1" {...field("supplier")} />
              <FieldError id="supplier-error" message={errors.supplier?.message} />
            </div>
            <div>
              <label htmlFor="wechat" className="field-label">
                Kontak WeChat
              </label>
              <input type="text" className="field mt-1" {...field("wechat")} />
              <FieldError id="wechat-error" message={errors.wechat?.message} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="link_china" className="field-label">
                Tautan China (Taobao, 1688, dll.)
              </label>
              <input type="url" placeholder="https://..." className="field mt-1" {...field("link_china")} />
              <FieldError id="link_china-error" message={errors.link_china?.message} />
            </div>
          </div>
        </Card>

        <Card pekat title="Harga">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="harga_modal_yuan" className="field-label">
                Harga modal (¥)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                inputMode="decimal"
                className="field mt-1"
                {...field("harga_modal_yuan")}
              />
              <FieldError id="harga_modal_yuan-error" message={errors.harga_modal_yuan?.message} />
            </div>
            <div>
              <label htmlFor="harga_jual_idr" className="field-label">
                Rekomendasi harga jual (Rp) <span className="font-normal text-gray-600">(opsional)</span>
              </label>
              <input
                type="number"
                step="1"
                min="0"
                inputMode="numeric"
                className="field mt-1"
                {...field("harga_jual_idr")}
              />
              <FieldError id="harga_jual_idr-error" message={errors.harga_jual_idr?.message} />
            </div>
          </div>
        </Card>

        <div className="flex justify-end gap-2">
          <Link href="/catalog" className="btn-secondary">
            Batal
          </Link>
          <button type="submit" disabled={isSubmitting} className="btn-primary">
            {isSubmitting ? "Menyimpan…" : item ? "Simpan Perubahan" : "Tambah ke Katalog"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
