import type { Metadata } from "next";
import { AppShell } from "@/components/layout/app-shell";
import { kategoriIndustriList, picOptions } from "@/lib/factory-visits";
import { requireUser } from "@/lib/session";
import { todayWib } from "@/lib/validation/rules";
import { VisitForm } from "../visit-form";

export const metadata: Metadata = { title: "Catat Kunjungan Baru" };

export default async function CreateVisitPage() {
  const user = await requireUser();
  const today = todayWib();
  const [users, kategoriList] = await Promise.all([picOptions(), kategoriIndustriList()]);

  return (
    <AppShell user={user} title="Catat Kunjungan Baru" back="/factory-visits" backLabel="Kunjungan Pabrik">
      <div className="halaman">
        {/* Form baru otomatis terisi tanggal hari ini, PIC pengguna yang login, dan status Survei (SPEC § 1.2). */}
        <VisitForm
          fotoUrl={null}
          users={users}
          kategoriList={kategoriList}
          today={today}
          values={{
            kategori_industri: "",
            status_negosiasi: "SURVEI",
            nama_pabrik: "",
            wechat: "",
            tanggal_visit: today,
            pic_user_id: String(user.id),
            alamat: "",
            moq: "",
            catatan: "",
          }}
        />
      </div>
    </AppShell>
  );
}
