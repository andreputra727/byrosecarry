"use server";

import { notFound, redirect } from "next/navigation";
import { recordId } from "@/lib/catalog";
import { prisma } from "@/lib/db";
import { setFlash } from "@/lib/flash";
import { deletePhoto } from "@/lib/photo";
import { formFields, onlyPresent, planPhoto, saveWithPhoto } from "@/lib/photo-form";
import { requireUser } from "@/lib/session";
import { catalogData, catalogSchema } from "@/lib/validation/catalog";
import { type FieldErrors, fieldErrorsOf } from "@/lib/validation/rules";

// Katalog Barang: admin dan tim boleh menambah, mengubah, dan menghapus (SPEC § 1.1).
// Login diperiksa di setiap action, bukan hanya di halaman.

export type CatalogResult = { errors: FieldErrors };

const FIELDS = ["kategori", "judul", "supplier", "wechat", "harga_modal_yuan", "harga_jual_idr", "link_china", "hapus_foto"];
const COLUMNS = {
  kategori: "kategori",
  judul: "judul",
  supplier: "supplier",
  wechat: "wechat",
  harga_modal_yuan: "hargaModalYuan",
  harga_jual_idr: "hargaJualIdr",
  link_china: "linkChina",
} as const;

async function findItem(id: string) {
  const key = recordId(id);
  const item = key ? await prisma.catalogItem.findUnique({ where: { id: key }, select: { id: true, foto: true } }) : null;
  if (!item) notFound();
  return item;
}

async function validate(formData: FormData, editing: boolean) {
  const raw = formFields(formData, FIELDS);
  const plan = await planPhoto(formData, editing);
  // Skema Zod yang sama dengan resolver form di browser.
  const parsed = catalogSchema.safeParse(raw);
  const errors: FieldErrors = parsed.success ? {} : fieldErrorsOf(parsed.error);
  if (plan.error) errors.foto = plan.error;
  return { raw, plan, errors };
}

export async function createCatalogItem(formData: FormData): Promise<CatalogResult> {
  await requireUser();
  const { raw, plan, errors } = await validate(formData, false);
  if (Object.keys(errors).length) return { errors };

  const item = await saveWithPhoto(plan, "katalog", null, (foto) =>
    prisma.catalogItem.create({ data: { ...catalogData(raw), foto: foto ?? null }, select: { judul: true } }),
  );

  await setFlash(`Barang "${item.judul}" ditambahkan ke katalog.`);
  redirect("/catalog");
}

export async function updateCatalogItem(id: string, formData: FormData): Promise<CatalogResult> {
  await requireUser();
  const current = await findItem(id);
  const { raw, plan, errors } = await validate(formData, true);
  if (Object.keys(errors).length) return { errors };

  const item = await saveWithPhoto(plan, "katalog", current.foto, (foto) =>
    prisma.catalogItem.update({
      where: { id: current.id },
      data: { ...onlyPresent(catalogData(raw), raw, COLUMNS), ...(foto === undefined ? {} : { foto }) },
      select: { judul: true },
    }),
  );

  await setFlash(`Barang "${item.judul}" diperbarui.`);
  redirect("/catalog");
}

export async function deleteCatalogItem(id: string): Promise<void> {
  await requireUser();
  const item = await findItem(id);
  const deleted = await prisma.catalogItem.delete({ where: { id: item.id }, select: { judul: true, foto: true } });
  await deletePhoto(deleted.foto);

  await setFlash(`Barang "${deleted.judul}" dihapus dari katalog.`);
  redirect("/catalog");
}
