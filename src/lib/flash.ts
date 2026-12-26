import "server-only";
import { cookies } from "next/headers";

export const FLASH_COOKIE = "jc_flash";

// Pesan untuk toast di halaman berikutnya. Dibaca lalu dihapus oleh komponen Toast.
// Next.js sudah menyandikan nilai cookie, jadi pesan disimpan apa adanya.
export async function setFlash(message: string) {
  (await cookies()).set(FLASH_COOKIE, message, { path: "/", maxAge: 60, sameSite: "lax" });
}
