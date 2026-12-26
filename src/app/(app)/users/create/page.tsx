import type { Metadata } from "next";
import { AppShell } from "@/components/layout/app-shell";
import { requireAdmin } from "@/lib/session";
import { UserForm } from "../user-form";

export const metadata: Metadata = { title: "Tambah Pengguna" };

export default async function CreateUserPage() {
  const me = await requireAdmin();

  return (
    <AppShell user={me} title="Tambah Pengguna" back="/users" backLabel="Kelola Pengguna">
      <div className="halaman">
        <UserForm />
      </div>
    </AppShell>
  );
}
