import { MAX_PHOTO_BYTES_CLIENT } from "@/lib/photo-limits";

/**
 * Kirim form berfoto ke server action (isian + file + hapus_foto, sesuai yang ada di form).
 * Pesan per kolom dari server dipasang ke form. Bila kiriman ditolak sebelum sampai ke action
 * (file jauh di atas batas body server action), pesan ukuran foto yang sama dengan server ditampilkan.
 */
export async function submitWithPhoto(
  form: HTMLFormElement,
  send: (data: FormData) => Promise<{ errors: Record<string, string> } | undefined>,
  setError: (field: string, message: string) => void,
) {
  const data = new FormData(form);
  try {
    const result = await send(data);
    for (const [field, message] of Object.entries(result?.errors ?? {})) setError(field, message);
  } catch (error) {
    const file = data.get("foto");
    if (file instanceof File && file.size > MAX_PHOTO_BYTES_CLIENT) {
      setError("foto", "Ukuran foto maksimal 2 MB.");
      return;
    }
    throw error;
  }
}
