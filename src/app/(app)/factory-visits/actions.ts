"use server";

import { notFound, redirect } from "next/navigation";
import { recordId } from "@/lib/catalog";
import { prisma } from "@/lib/db";
import { setFlash } from "@/lib/flash";
import { deletePhoto } from "@/lib/photo";
import { formFields, onlyPresent, planPhoto, saveWithPhoto } from "@/lib/photo-form";
import { requireUser } from "@/lib/session";
import { factoryVisitData, factoryVisitSchema } from "@/lib/validation/catalog";
import { type FieldErrors, fieldErrorsOf } from "@/lib/validation/rules";

// Kunjungan Pabrik: admin dan tim boleh mencatat, mengubah, dan menghapus (SPEC § 1.1).
// Login diperiksa di setiap action, bukan hanya di halaman.

export type VisitResult = { errors: FieldErrors };

const FIELDS = [
  "kategori_industri",
  "status_negosiasi",
  "nama_pabrik",
  "wechat",
  "tanggal_visit",
  "pic_user_id",
  "alamat",
  "moq",
  "catatan",
  "hapus_foto",
];
const COLUMNS = {
  kategori_industri: "kategoriIndustri",
  status_negosiasi: "statusNegosiasi",
  nama_pabrik: "namaPabrik",
  wechat: "wechat",
  tanggal_visit: "tanggalVisit",
  pic_user_id: "picUserId",
  alamat: "alamat",
  moq: "moq",
  catatan: "catatan",
} as const;

async function findVisit(id: string) {
  const key = recordId(id);
  const visit = key
    ? await prisma.factoryVisit.findUnique({ where: { id: key }, select: { id: true, foto: true } })
    : null;
  if (!visit) notFound();
  return visit;
}

async function validate(formData: FormData, editing: boolean) {
  const raw = formFields(formData, FIELDS);
  const plan = await planPhoto(formData, editing);
  // Skema Zod yang sama dengan resolver form di browser.
  const parsed = factoryVisitSchema.safeParse(raw);
  const errors: FieldErrors = parsed.success ? {} : fieldErrorsOf(parsed.error);

  // exists:users,id
  if (!errors.pic_user_id && typeof raw.pic_user_id === "string" && raw.pic_user_id.trim() !== "") {
    const id = Number(raw.pic_user_id.trim());
    const exists = Number.isSafeInteger(id) && id > 0 && id <= 4_294_967_295 && (await prisma.user.count({ where: { id } })) > 0;
    if (!exists) errors.pic_user_id = "PIC yang dipilih tidak valid.";
  }
  if (plan.error) errors.foto = plan.error;
  return { raw, plan, errors };
}

export async function createFactoryVisit(formData: FormData): Promise<VisitResult> {
  await requireUser();
  const { raw, plan, errors } = await validate(formData, false);
  if (Object.keys(errors).length) return { errors };

  const visit = await saveWithPhoto(plan, "pabrik", null, (foto) =>
    prisma.factoryVisit.create({ data: { ...factoryVisitData(raw), foto: foto ?? null }, select: { namaPabrik: true } }),
  );

  await setFlash(`Kunjungan ke "${visit.namaPabrik}" dicatat.`);
  redirect("/factory-visits");
}

export async function updateFactoryVisit(id: string, formData: FormData): Promise<VisitResult> {
  await requireUser();
  const current = await findVisit(id);
  const { raw, plan, errors } = await validate(formData, true);
  if (Object.keys(errors).length) return { errors };

  const visit = await saveWithPhoto(plan, "pabrik", current.foto, (foto) =>
    prisma.factoryVisit.update({
      where: { id: current.id },
      data: { ...onlyPresent(factoryVisitData(raw), raw, COLUMNS), ...(foto === undefined ? {} : { foto }) },
      select: { namaPabrik: true },
    }),
  );

  await setFlash(`Kunjungan "${visit.namaPabrik}" diperbarui.`);
  redirect("/factory-visits");
}

export async function deleteFactoryVisit(id: string): Promise<void> {
  await requireUser();
  const visit = await findVisit(id);
  const deleted = await prisma.factoryVisit.delete({
    where: { id: visit.id },
    select: { namaPabrik: true, foto: true },
  });
  await deletePhoto(deleted.foto);

  await setFlash(`Kunjungan "${deleted.namaPabrik}" dihapus.`);
  redirect("/factory-visits");
}
