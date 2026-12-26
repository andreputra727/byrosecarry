import sharp from "sharp";

// Bagian pembersih foto yang dipakai bersama oleh upload (photo.ts) dan skrip migrasi data dari Laravel.
// Tanpa "server-only" supaya bisa dijalankan dari skrip terminal.

export type ImageKind = "jpeg" | "png" | "webp" | "gif" | "bmp";
export const PHOTO_EXTENSION = { jpeg: "jpg", png: "png", webp: "webp" } as const;
export type AllowedImageKind = keyof typeof PHOTO_EXTENSION;

/** Batas piksel agar file kecil yang mengembang sangat besar saat dibuka tidak menghabiskan memori. */
const MAX_PIXELS = 100_000_000;

/** Jenis gambar dari tanda tangan byte di awal file. */
export function sniffImage(bytes: Buffer): ImageKind | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return "png";
  if (bytes.length >= 12 && bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP")
    return "webp";
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(bytes.toString("latin1", 0, 6))) return "gif";
  if (bytes.length >= 2 && bytes.toString("latin1", 0, 2) === "BM") return "bmp";
  return null;
}

/**
 * Simpan ulang gambar tanpa metadata (EXIF termasuk lokasi GPS, XMP, IPTC, komentar).
 * Arah foto dari EXIF diterapkan lebih dulu supaya foto HP tidak terbalik. Melempar error bila isinya rusak.
 */
export async function reencodeImage(bytes: Buffer, kind: AllowedImageKind): Promise<Buffer> {
  const image = sharp(bytes, { autoOrient: true, limitInputPixels: MAX_PIXELS, failOn: "error" });
  const encoded =
    kind === "jpeg" ? image.jpeg({ quality: 90 }) : kind === "png" ? image.png() : image.webp({ quality: 90 });
  // Tanpa keepMetadata()/withMetadata(), sharp tidak menyalin metadata apa pun ke file hasil.
  return encoded.toBuffer();
}
