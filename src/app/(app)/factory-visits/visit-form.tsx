"use client";

import Link from "next/link";
import { type Resolver, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Card } from "@/components/ui/card";
import { PhotoInput } from "@/components/ui/photo-input";
import { submitWithPhoto } from "@/lib/photo-submit";
import { useHydrated } from "@/lib/use-hydrated";
import { STATUS_NEGOSIASI, factoryVisitSchema } from "@/lib/validation/catalog";
import { createFactoryVisit, updateFactoryVisit } from "./actions";

export type VisitFormValues = {
  kategori_industri: string;
  status_negosiasi: string;
  nama_pabrik: string;
  wechat: string;
  tanggal_visit: string;
  pic_user_id: string;
  alamat: string;
  moq: string;
  catatan: string;
};

type Values = VisitFormValues & { foto?: string };

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="field-error">
      {message}
    </p>
  ) : null;
}

export function VisitForm({
  id,
  fotoUrl,
  values,
  users,
  kategoriList,
  today,
}: {
  /** Kosong untuk catatan baru. */
  id?: string;
  fotoUrl: string | null;
  values: VisitFormValues;
  users: { id: number; name: string }[];
  kategoriList: string[];
  /** Hari ini (WIB) dari server, batas atas tanggal visit. */
  today: string;
}) {
  const hydrated = useHydrated();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(factoryVisitSchema) as unknown as Resolver<Values>,
    defaultValues: values,
  });

  const onSubmit = handleSubmit((_values, event) =>
    submitWithPhoto(
      event!.target as HTMLFormElement,
      (data) => (id ? updateFactoryVisit(id, data) : createFactoryVisit(data)),
      (field, message) => setError(field as keyof Values, { message }),
    ),
  );

  // defaultValue juga ditulis ke HTML server, jadi isian awal (tanggal hari ini, PIC) sudah tampil sebelum hidrasi.
  const field = (name: keyof VisitFormValues) => ({
    id: name,
    defaultValue: values[name],
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
    ...register(name),
  });

  return (
    <form method="post" encType="multipart/form-data" onSubmit={onSubmit} noValidate>
      <fieldset disabled={!hydrated} className="max-w-3xl min-w-0 space-y-4 sm:space-y-6">
        <Card pekat title="Pabrik / Supplier">
          <div className="space-y-4">
            <PhotoInput current={fotoUrl} label="Foto dokumentasi" error={errors.foto?.message} />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="nama_pabrik" className="field-label">
                  Nama perusahaan / pabrik
                </label>
                <input type="text" required className="field mt-1" {...field("nama_pabrik")} />
                <FieldError id="nama_pabrik-error" message={errors.nama_pabrik?.message} />
              </div>
              <div>
                <label htmlFor="kategori_industri" className="field-label">
                  Kategori industri
                </label>
                <input
                  type="text"
                  required
                  list="kategori-list"
                  placeholder="mis. Tekstil, Kosmetik"
                  className="field mt-1"
                  {...field("kategori_industri")}
                />
                <datalist id="kategori-list">
                  {kategoriList.map((kategori) => (
                    <option key={kategori} value={kategori} />
                  ))}
                </datalist>
                <FieldError id="kategori_industri-error" message={errors.kategori_industri?.message} />
              </div>
              <div>
                <label htmlFor="wechat" className="field-label">
                  Kontak WeChat direct
                </label>
                <input type="text" className="field mt-1" {...field("wechat")} />
                <FieldError id="wechat-error" message={errors.wechat?.message} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="alamat" className="field-label">
                  Alamat lengkap di China
                </label>
                <textarea rows={2} className="field mt-1" {...field("alamat")} />
                <FieldError id="alamat-error" message={errors.alamat?.message} />
              </div>
            </div>
          </div>
        </Card>

        <Card pekat title="Hasil Kunjungan">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="tanggal_visit" className="field-label">
                Tanggal visit
              </label>
              <input type="date" required max={today} className="field mt-1" {...field("tanggal_visit")} />
              <FieldError id="tanggal_visit-error" message={errors.tanggal_visit?.message} />
            </div>
            <div>
              <label htmlFor="pic_user_id" className="field-label">
                Tim penanggung jawab (PIC)
              </label>
              <select className="field mt-1" {...field("pic_user_id")}>
                <option value="">Belum dipilih</option>
                {users.map((user) => (
                  <option key={user.id} value={String(user.id)}>
                    {user.name}
                  </option>
                ))}
              </select>
              <FieldError id="pic_user_id-error" message={errors.pic_user_id?.message} />
            </div>
            <div>
              <label htmlFor="status_negosiasi" className="field-label">
                Status negosiasi
              </label>
              <select required className="field mt-1" {...field("status_negosiasi")}>
                {Object.entries(STATUS_NEGOSIASI).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <FieldError id="status_negosiasi-error" message={errors.status_negosiasi?.message} />
            </div>
            <div>
              <label htmlFor="moq" className="field-label">
                MOQ (minimum order)
              </label>
              <input type="text" placeholder="mis. 500 pcs" className="field mt-1" {...field("moq")} />
              <FieldError id="moq-error" message={errors.moq?.message} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="catatan" className="field-label">
                Catatan hasil survei
              </label>
              <textarea rows={4} className="field mt-1" {...field("catatan")} />
              <FieldError id="catatan-error" message={errors.catatan?.message} />
            </div>
          </div>
        </Card>

        <div className="flex justify-end gap-2">
          <Link href="/factory-visits" className="btn-secondary">
            Batal
          </Link>
          <button type="submit" disabled={isSubmitting} className="btn-primary">
            {isSubmitting ? "Menyimpan…" : id ? "Simpan Perubahan" : "Simpan Kunjungan"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
