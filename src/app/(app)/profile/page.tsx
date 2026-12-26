import type { Metadata } from "next";
import { AppShell } from "@/components/layout/app-shell";
import { PageBody } from "@/components/layout/page-body";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/session";
import { PasswordForm, ProfileForm } from "./profile-forms";

export const metadata: Metadata = { title: "Profil" };

export default async function ProfilePage() {
  const user = await requireUser();

  return (
    <AppShell user={user} title="Profil">
      <PageBody>
        <div className="halaman-grid items-start lg:grid-cols-2">
          <Card title="Informasi Profil" subtitle="Ubah nama dan alamat email akun Anda.">
            <ProfileForm name={user.name} email={user.email} />
          </Card>
          <Card title="Ganti Password" subtitle="Gunakan password yang panjang dan acak agar akun tetap aman.">
            <PasswordForm email={user.email} />
          </Card>
        </div>
      </PageBody>
    </AppShell>
  );
}
