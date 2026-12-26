import "server-only";
import { type CleanPhoto, type PhotoFolder, deletePhoto, preparePhoto, storePhoto, uploadedFile } from "@/lib/photo";
import { truthy } from "@/lib/validation/rules";

// Alur foto bersama untuk form Katalog dan Kunjungan Pabrik (SPEC § 7.4):
// - file baru: disimpan, lalu foto lama dihapus dari disk setelah baris tersimpan;
// - hapus_foto benar tanpa file baru: foto lama dihapus dan kolom menjadi NULL;
// - selain itu foto tetap.

/** Isian teks dari FormData. Nilai berupa file pada kolom teks dibiarkan, lalu ditolak aturan "string". */
export function formFields(formData: FormData, keys: readonly string[]) {
  const raw: Record<string, unknown> = {};
  for (const key of keys) if (formData.has(key)) raw[key] = formData.get(key);
  return raw;
}

/** Hanya kolom yang ikut dikirim yang diubah, seperti `$request->safe()` Laravel. */
export function onlyPresent<T extends Record<string, unknown>>(data: T, raw: Record<string, unknown>, map: Record<string, keyof T>) {
  const out: Partial<T> = {};
  for (const [field, column] of Object.entries(map)) if (field in raw) out[column] = data[column];
  return out;
}

export type PhotoPlan = { photo: CleanPhoto | null; remove: boolean; error: string | null };

/** Baca isian foto dan hapus_foto. Foto dicek dan dibersihkan di sini, sebelum ada yang disimpan. */
export async function planPhoto(formData: FormData, editing: boolean): Promise<PhotoPlan> {
  const file = uploadedFile(formData.get("foto"));
  const remove = editing && truthy(formData.get("hapus_foto")) && !file;
  if (!file) return { photo: null, remove, error: null };
  const prepared = await preparePhoto(file);
  return prepared.ok
    ? { photo: prepared.photo, remove: false, error: null }
    : { photo: null, remove: false, error: prepared.error };
}

/**
 * Menyimpan baris bersama perubahan fotonya. `save` menerima nilai kolom `foto` yang baru
 * (undefined = tidak berubah). Foto lama baru dihapus setelah baris tersimpan; bila simpan gagal,
 * foto baru yang sudah tertulis ikut dibuang.
 */
export async function saveWithPhoto<T>(
  plan: PhotoPlan,
  folder: PhotoFolder,
  oldPhoto: string | null,
  save: (foto: string | null | undefined) => Promise<T>,
): Promise<T> {
  if (plan.remove) {
    const result = await save(null);
    await deletePhoto(oldPhoto);
    return result;
  }
  if (!plan.photo) return save(undefined);

  const stored = await storePhoto(plan.photo, folder);
  try {
    const result = await save(stored);
    if (oldPhoto && oldPhoto !== stored) await deletePhoto(oldPhoto);
    return result;
  } catch (error) {
    await deletePhoto(stored);
    throw error;
  }
}
