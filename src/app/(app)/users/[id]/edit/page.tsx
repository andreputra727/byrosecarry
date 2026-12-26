import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { UserForm } from "../../user-form";

export const metadata: Metadata = { title: "Ubah Pengguna" };

export default async function EditUserPage({ params }: PageProps<"/users/[id]/edit">) {
  const me = await requireAdmin();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();

  const user = await prisma.user.findUnique({
    where: { id: Number(id) },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });
  if (!user) notFound();

  return (
    <AppShell user={me} title="Ubah Pengguna" back="/users" backLabel="Kelola Pengguna">
      <div className="halaman">
        <UserForm user={user} isSelf={user.id === me.id} />
      </div>
    </AppShell>
  );
}
