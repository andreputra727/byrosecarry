import type { Metadata } from "next";
import Link from "next/link";
import { LockClosedIcon, PencilIcon, PlusIcon } from "@heroicons/react/24/outline";
import { AppShell } from "@/components/layout/app-shell";
import { PageBody } from "@/components/layout/page-body";
import { Badge } from "@/components/ui/badge";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Kelola Pengguna" };

const ICON_LINK =
  "btn h-8 w-8 shrink-0 rounded-lg border border-pinkmist/70 bg-white/80 p-0 text-berry-700 hover:bg-blush hover:text-berry-700 max-sm:h-11 max-sm:w-11";

export default async function UsersPage() {
  const me = await requireAdmin();
  const users = await prisma.user.findMany({
    orderBy: [{ isActive: "desc" }, { role: "asc" }, { name: "asc" }],
    select: { id: true, name: true, email: true, role: true, isActive: true, _count: { select: { orders: true } } },
  });

  // Titik warna + teks, sama dengan status di tabel lain (SPEC § 11.14).
  const roleBadge = (role: "admin" | "tim") => (
    <Badge variant={role === "admin" ? "berry" : "caramel"}>{role === "admin" ? "Admin" : "Tim"}</Badge>
  );

  const statusBadge = (active: boolean) => (
    <Badge variant={active ? "success" : "neutral"}>{active ? "Aktif" : "Nonaktif"}</Badge>
  );

  return (
    <AppShell
      user={me}
      title="Kelola Pengguna"
      actions={
        <Link href="/users/create" className="btn-primary rounded-full px-4.5">
          <PlusIcon className="h-4 w-4" aria-hidden /> Tambah Pengguna
        </Link>
      }
    >
      <PageBody>
        <section className="card space-y-4">
          <div>
            <h2 className="card-title">Akun Admin & Tim</h2>
            <p className="card-subtitle">
              Akun tidak dihapus, hanya dinonaktifkan, agar riwayat pesanan & kunjungan pabrik tetap tercatat. Akun nonaktif
              tidak bisa login dan langsung keluar jika sedang login.
            </p>
          </div>

          <table className="tabel">
            <thead className="table-head">
              <tr>
                <th scope="col">Pengguna</th>
                <th scope="col" className="hidden w-24 sm:table-cell">
                  Role
                </th>
                <th scope="col" className="hidden w-28 sm:table-cell">
                  Status
                </th>
                <th scope="col" className="hidden w-32 text-end! md:table-cell">
                  Pesanan dibuat
                </th>
                <th scope="col" className="w-28 text-end!">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="table-body">
              {users.map((user) => (
                <tr key={user.id} className={`table-row ${user.isActive ? "" : "opacity-60"}`}>
                  <td>
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${user.role === "admin" ? "bg-berry text-white" : "bg-caramel/50 text-gray-900"}`}
                        aria-hidden
                      >
                        {user.name.charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-gray-900">
                          {user.name}
                          {user.id === me.id && <span className="text-xs font-normal text-gray-600"> (Anda)</span>}
                        </p>
                        <p className="truncate text-xs text-gray-600">{user.email}</p>
                        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 sm:hidden">
                          {roleBadge(user.role)}
                          {statusBadge(user.isActive)}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="hidden sm:table-cell">{roleBadge(user.role)}</td>
                  <td className="hidden sm:table-cell">{statusBadge(user.isActive)}</td>
                  <td className="hidden text-end font-semibold text-gray-900 md:table-cell">{user._count.orders}</td>
                  <td className="text-end">
                    <div className="flex justify-end gap-1.5">
                      <Link
                        href={`/users/${user.id}/edit#reset-password`}
                        aria-label={`Reset password ${user.name}`}
                        title={`Reset password ${user.name}`}
                        className={ICON_LINK}
                      >
                        <LockClosedIcon className="h-4 w-4" aria-hidden />
                      </Link>
                      <Link
                        href={`/users/${user.id}/edit`}
                        aria-label={`Ubah akun ${user.name}`}
                        title={`Ubah akun ${user.name}`}
                        className={ICON_LINK}
                      >
                        <PencilIcon className="h-4 w-4" aria-hidden />
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </PageBody>
    </AppShell>
  );
}
