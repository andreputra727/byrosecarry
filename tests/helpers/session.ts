import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { request } from "./request-state";

/** Anggap pengguna ini sedang login (sesi tersimpan di database seperti login sungguhan). */
export async function actingAs(user: { id: number }) {
  await prisma.session.create({
    data: {
      userId: user.id,
      token: randomBytes(24).toString("hex"),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });
  request.userId = user.id;
}

export function asGuest() {
  request.userId = null;
}

/** Menjalankan fungsi server dan mengembalikan error navigasi (redirect/403/404) bila ada. */
export async function navigationOf(run: () => Promise<unknown>) {
  try {
    await run();
    return null;
  } catch (error) {
    if (error && typeof error === "object" && "kind" in error) {
      return error as { kind: "redirect" | "notFound" | "forbidden"; url?: string };
    }
    throw error;
  }
}
