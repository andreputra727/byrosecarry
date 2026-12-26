// Header yang dipasang proxy agar server tahu URL yang sedang dibuka (untuk kembali setelah login).
export const PATH_HEADER = "x-jc-path";

// URL yang boleh dibuka tanpa login (SPEC § 4.2). Semua halaman lain wajib memanggil requireUser().
export const PUBLIC_ROUTES = ["/", "/login", "/invoice/[token]", "/up"] as const;

// URL khusus admin (SPEC § 1.1). Tes memastikan daftar ini tidak berubah diam-diam.
export const ADMIN_ROUTES = ["/users", "/users/create", "/users/[id]/edit"] as const;

const INTERNAL = "http://jastip.internal";

/**
 * Hanya path di dalam aplikasi yang boleh jadi tujuan setelah login. Diurai dengan parser URL yang sama dengan
 * browser, jadi `//situs`, `/\situs`, `/<tab>/situs`, dan `https:situs` yang di browser menuju situs lain ditolak.
 * Yang dikembalikan selalu path hasil uraian, bukan teks aslinya.
 */
export function safeNextPath(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(value)) return "/dashboard";
  let url: URL;
  try {
    url = new URL(value, INTERNAL);
  } catch {
    return "/dashboard";
  }
  if (url.origin !== INTERNAL || value.startsWith("//")) return "/dashboard";
  const path = url.pathname + url.search + url.hash;
  if (path === "/" || path === "/login" || path.startsWith("/login?") || path.startsWith("/login/")) return "/dashboard";
  return path;
}
