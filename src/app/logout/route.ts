import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";

export async function POST() {
  const requestHeaders = await headers();
  // Tamu yang menekan Keluar tetap diarahkan ke awal, sama seperti versi Laravel.
  if (await auth.api.getSession({ headers: requestHeaders })) {
    await auth.api.signOut({ headers: requestHeaders });
  }
  // Location relatif: browser tetap di alamat yang sedang dibuka (localhost, nama mesin, atau IP Tailscale).
  // request.url memakai nama host server, bukan host yang dibuka tim (SPEC § 7.6).
  return new NextResponse(null, { status: 303, headers: { location: "/" } });
}
