import { requireUser } from "@/lib/session";

// Lapis pertama: semua halaman di grup ini wajib login. Setiap halaman tetap memanggil requireUser()
// sendiri, karena layout tidak selalu dijalankan ulang saat berpindah halaman.
export default async function AppLayout({ children }: LayoutProps<"/">) {
  await requireUser();
  return children;
}
