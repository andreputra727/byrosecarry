import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { legacyInvoiceTarget, originOf } from "@/lib/invoice";
import { PATH_HEADER } from "@/lib/routes";
import { clientIp, withinRateLimit } from "@/lib/throttle";

const TOO_MANY = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Terlalu Banyak Percobaan, BYROSECARRY</title></head><body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#fff7fa;color:#4a1530"><main style="text-align:center;padding:1rem"><p style="font-size:3rem;font-weight:700;margin:0">429</p><h1 style="font-size:1.25rem;margin:.5rem 0">Terlalu Banyak Percobaan</h1><p style="color:#4b5563;font-size:.875rem">Tunggu sebentar lalu muat ulang halaman.</p></main></body></html>`;

// Proxy hanya membantu: memperpanjang cookie sesi dan memberi tahu server URL yang sedang dibuka.
// Pemeriksaan login dan role tetap dilakukan di setiap halaman, server action, dan route handler.
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname.startsWith("/invoice/")) {
    // Invoice publik dibatasi 60 permintaan per menit per IP (SPEC § 2.10).
    if (!(await withinRateLimit(`invoice:${clientIp(request.headers)}`, 60, 60))) {
      return new NextResponse(TOO_MANY, {
        status: 429,
        headers: { "content-type": "text/html; charset=utf-8", "retry-after": "60" },
      });
    }
    // Link lama bertanda tangan → link token (301). Yang lain diteruskan ke halaman invoice, yang menjawab 404.
    const target = await legacyInvoiceTarget(originOf(request.headers), pathname, search);
    if (target) return NextResponse.redirect(target, 301);
  }
  const result = await auth.api.getSession({ headers: request.headers, returnHeaders: true });

  if (pathname === "/login" && result.response?.user.isActive) {
    // Ke host yang sedang dibuka (localhost, nama mesin, atau IP Tailscale), bukan nama host server (SPEC § 7.6).
    return NextResponse.redirect(new URL("/dashboard", originOf(request.headers)));
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(PATH_HEADER, pathname + search);
  const response = NextResponse.next({ request: { headers: requestHeaders } });

  for (const cookie of result.headers.getSetCookie()) {
    response.headers.append("set-cookie", cookie);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
