import "server-only";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { type AllowedImageKind, PHOTO_EXTENSION, reencodeImage, sniffImage } from "@/lib/photo-clean";
import { MAX_PHOTO_BYTES_CLIENT } from "@/lib/photo-limits";
import { randomString } from "@/lib/random";

// Foto Katalog dan Kunjungan Pabrik (SPEC § 7.4, § 9.9).
// - Disimpan di luar folder public (UPLOAD_DIR, bawaan storage/uploads) dan hanya disajikan lewat
//   route /storage/{folder}/{file} yang memeriksa login.
// - Jenis file diperiksa dari isinya, bukan dari nama atau tipe yang dikirim browser.
// - Gambar disimpan ulang lewat sharp, jadi semua metadata (EXIF termasuk lokasi GPS, XMP, IPTC, komentar)
//   terbuang. Arah foto dari EXIF diterapkan lebih dulu supaya foto HP tidak terbalik.

export const PHOTO_FOLDERS = ["katalog", "pabrik"] as const;
export type PhotoFolder = (typeof PHOTO_FOLDERS)[number];

/** Aturan Laravel `max:2048` (kilobyte). */
export const MAX_PHOTO_BYTES = MAX_PHOTO_BYTES_CLIENT;

const MESSAGES = {
  image: "File harus berupa gambar.",
  mimes: "Foto harus berformat JPG, PNG, atau WEBP.",
  max: "Ukuran foto maksimal 2 MB.",
} as const;

const EXTENSION = PHOTO_EXTENSION;
type AllowedKind = AllowedImageKind;

const CONTENT_TYPE: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/**
 * Folder foto. Bisa dipindah lewat env UPLOAD_DIR (dipakai tes agar tidak menyentuh foto asli).
 * turbopackIgnore: folder ini data saat jalan, bukan kode; tanpa tanda ini build ikut melacak seluruh proyek.
 */
export function uploadRoot() {
  return path.resolve(
    /*turbopackIgnore: true*/ process.env.UPLOAD_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), "storage", "uploads"),
  );
}

/** Path relatif yang sah di kolom `foto`: folder yang dikenal + nama file tanpa garis miring atau "..". */
const STORED = /^(katalog|pabrik)\/([A-Za-z0-9][A-Za-z0-9_-]{0,200})\.(jpg|jpeg|png|webp)$/;

/** Lokasi file di disk, atau null bila path tidak sah (mencegah path traversal). */
export function photoFile(relative: string | null | undefined) {
  if (!relative || !STORED.test(relative)) return null;
  const full = path.join(/*turbopackIgnore: true*/ uploadRoot(), ...relative.split("/"));
  return full.startsWith(uploadRoot() + path.sep) ? full : null;
}

/** URL foto relatif terhadap alamat yang sedang dibuka (SPEC § 7.4): tetap tampil lewat Tailscale. */
export const photoUrl = (relative: string | null | undefined) =>
  relative && STORED.test(relative) ? `/storage/${relative}` : null;

export const photoContentType = (relative: string) => CONTENT_TYPE[relative.split(".").pop() ?? ""] ?? null;

/**
 * Isian file yang benar-benar berisi file. Input file yang tidak dipilih tetap terkirim sebagai File 0 byte
 * (namanya bisa kosong atau "blob" tergantung pembaca multipart), jadi yang menentukan adalah ukurannya.
 */
export function uploadedFile(value: FormDataEntryValue | null | undefined): File | null {
  return value instanceof File && value.size > 0 ? value : null;
}

export type CleanPhoto = { bytes: Buffer; extension: (typeof EXTENSION)[AllowedKind] };

/**
 * Validasi foto seperti `nullable|image|mimes:jpg,jpeg,png,webp|max:2048` Laravel, lalu disimpan ulang
 * tanpa metadata. Mengembalikan pesan error pertama, atau foto bersih yang siap disimpan.
 */
export async function preparePhoto(file: File): Promise<{ ok: true; photo: CleanPhoto } | { ok: false; error: string }> {
  const bytes = Buffer.from(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (!kind) return { ok: false, error: MESSAGES.image };
  if (!(kind in EXTENSION)) return { ok: false, error: MESSAGES.mimes };
  if (file.size > MAX_PHOTO_BYTES) return { ok: false, error: MESSAGES.max };

  const allowed = kind as AllowedKind;
  try {
    return { ok: true, photo: { bytes: await reencodeImage(bytes, allowed), extension: EXTENSION[allowed] } };
  } catch {
    // Tanda tangan file cocok tetapi isinya rusak atau terlalu besar untuk dibuka.
    return { ok: false, error: MESSAGES.image };
  }
}

/** Simpan foto bersih dengan nama acak 40 karakter (seperti `store()` Laravel). Mengembalikan path relatif. */
export async function storePhoto(photo: CleanPhoto, folder: PhotoFolder) {
  const relative = `${folder}/${randomString(40)}.${photo.extension}`;
  const full = photoFile(relative)!;
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, photo.bytes, { flag: "wx" });
  return relative;
}

/** Hapus file foto. File yang sudah tidak ada atau path tidak sah diabaikan. */
export async function deletePhoto(relative: string | null | undefined) {
  const full = photoFile(relative);
  if (!full) return;
  try {
    await unlink(full);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function readPhoto(relative: string) {
  const full = photoFile(relative);
  if (!full) return null;
  try {
    return await readFile(/*turbopackIgnore: true*/ full);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
