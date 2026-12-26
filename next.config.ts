import type { NextConfig } from "next";

// cacheComponents sengaja tidak dinyalakan: semua halaman bergantung pada login dan role,
// dan data seperti profit tidak boleh masuk cache apa pun.
// Header keamanan dasar untuk semua respons (halaman, route handler, 403/404/429).
// CSP sengaja hanya mengatur hal yang tidak mengganggu skrip inline Next.js: larangan dibingkai situs lain,
// <base> dan tujuan form hanya ke alamat sendiri, tanpa plugin.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // Token invoice ada di URL: jangan pernah dikirim lewat Referer (SPEC § 4.4).
      { source: "/invoice/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
  experimental: {
    // forbidden() untuk menolak tim di halaman dan aksi khusus admin (403).
    authInterrupts: true,
    // Form Katalog dan Kunjungan Pabrik mengirim foto lewat server action (bawaan 1 MB).
    // Batas foto tetap 2 MB dan diperiksa di server (src/lib/photo.ts) dengan pesan yang sama dengan Laravel;
    // ruang lebih ini supaya foto 2–10 MB sampai ke server dan mendapat pesan itu, bukan error umum.
    serverActions: { bodySizeLimit: "10mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
