import { NextResponse } from "next/server";
import { searchCustomers } from "@/lib/customers";
import { authStatus } from "@/lib/session";

// GET /customers/search?q= — pencarian CRM untuk modal Buat Pesanan (SPEC § 1.1, § 2.8). Admin dan tim.
export async function GET(request: Request) {
  const auth = await authStatus();
  if (!auth.user) {
    const message = auth.status === 401 ? "Unauthenticated." : "Akun Anda dinonaktifkan. Hubungi admin.";
    return NextResponse.json({ message }, { status: auth.status });
  }

  const q = new URL(request.url).searchParams.get("q") ?? "";
  return NextResponse.json(await searchCustomers(q), {
    headers: { "Cache-Control": "no-store" },
  });
}
