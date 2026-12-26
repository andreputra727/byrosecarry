import "server-only";

export const FORBIDDEN_MESSAGE = "Anda tidak memiliki akses ke halaman ini.";

/**
 * 403 untuk route handler (SPEC § 4.2). `forbidden()` Next.js hanya merender halaman 403 untuk halaman, bukan
 * route handler, jadi isi halamannya ditulis di sini dengan pesan yang sama dengan app/forbidden.tsx.
 */
export function forbiddenResponse() {
  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Akses Ditolak, BYROSECARRY</title>
<style>
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px;
    font-family: system-ui, sans-serif; color: #111827; background: linear-gradient(170deg, #fbe0e0 0%, #ffffff 75%); }
  main { width: 100%; max-width: 28rem; background: #fff; border: 1px solid rgba(255, 146, 193, 0.25);
    border-radius: 24px; padding: 24px; text-align: center; }
  p.kode { margin: 0; font-size: 14px; font-weight: 600; color: #aa2657; }
  h1 { margin: 4px 0 0; font-size: 24px; color: #4a1530; }
  p.pesan { margin: 8px 0 0; font-size: 14px; color: #4b5563; }
  a { display: inline-flex; align-items: center; min-height: 44px; margin-top: 20px; padding: 0 18px; border-radius: 9999px;
    color: #fff; font-weight: 600; font-size: 14px; text-decoration: none;
    background-image: linear-gradient(135deg, #d5306d 0%, #aa2657 100%); }
  a:focus-visible { outline: 2px solid #aa2657; outline-offset: 2px; }
</style>
</head>
<body>
<main>
<p class="kode">403</p>
<h1>Akses Ditolak</h1>
<p class="pesan">${FORBIDDEN_MESSAGE}</p>
<a href="/dashboard">Dashboard</a>
</main>
</body>
</html>`;
  return new Response(html, {
    status: 403,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
