import { NextResponse } from "next/server";
import { searchCatalog } from "@/lib/catalog";
import { authStatus } from "@/lib/session";

// GET /catalog/search?q= — panel "Katalog" di modal Buat/Edit Pesanan (SPEC § 11.8). Admin dan tim.
export async function GET(request: Request) {
  const auth = await authStatus();
  if (!auth.user) {
    const message = auth.status === 401 ? "Unauthenticated." : "Akun Anda dinonaktifkan. Hubungi admin.";
    return NextResponse.json({ message }, { status: auth.status });
  }

  const q = new URL(request.url).searchParams.get("q") ?? "";
  return NextResponse.json(await searchCatalog(q), { headers: { "Cache-Control": "no-store" } });
}
