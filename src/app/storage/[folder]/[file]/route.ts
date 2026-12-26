import { photoContentType, readPhoto } from "@/lib/photo";
import { requireUser } from "@/lib/session";

/**
 * Foto Katalog dan Kunjungan Pabrik, hanya untuk pengguna yang login (SPEC § 9.9).
 * Tamu dialihkan ke /login seperti halaman login lain. Path yang tidak sah atau file yang tidak ada: 404.
 */
export async function GET(_request: Request, context: RouteContext<"/storage/[folder]/[file]">) {
  await requireUser();
  const { folder, file } = await context.params;
  const relative = `${folder}/${file}`;
  const bytes = await readPhoto(relative);
  const type = photoContentType(relative);
  if (!bytes || !type) return new Response("Halaman Tidak Ditemukan", { status: 404 });

  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": type,
      "content-length": String(bytes.length),
      // Nama file acak dan tidak pernah ditimpa, jadi aman disimpan lama, tetapi hanya di browser pengguna ini.
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
    },
  });
}
