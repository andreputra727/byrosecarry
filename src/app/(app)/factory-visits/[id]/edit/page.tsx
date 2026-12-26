import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { recordId } from "@/lib/catalog";
import { prisma } from "@/lib/db";
import { kategoriIndustriList, picOptions } from "@/lib/factory-visits";
import { ymd } from "@/lib/format";
import { photoUrl } from "@/lib/photo";
import { requireUser } from "@/lib/session";
import { todayWib } from "@/lib/validation/rules";
import { VisitForm } from "../../visit-form";

export const metadata: Metadata = { title: "Ubah Catatan Kunjungan" };

export default async function EditVisitPage({ params }: PageProps<"/factory-visits/[id]/edit">) {
  const user = await requireUser();
  const id = recordId((await params).id);
  const visit = id ? await prisma.factoryVisit.findUnique({ where: { id } }) : null;
  if (!visit) notFound();
  const [users, kategoriList] = await Promise.all([picOptions(), kategoriIndustriList()]);

  return (
    <AppShell user={user} title="Ubah Catatan Kunjungan" back="/factory-visits" backLabel="Kunjungan Pabrik">
      <div className="halaman">
        <VisitForm
          id={String(visit.id)}
          fotoUrl={photoUrl(visit.foto)}
          users={users}
          kategoriList={kategoriList}
          today={todayWib()}
          values={{
            kategori_industri: visit.kategoriIndustri,
            status_negosiasi: visit.statusNegosiasi,
            nama_pabrik: visit.namaPabrik,
            wechat: visit.wechat ?? "",
            tanggal_visit: ymd(visit.tanggalVisit),
            pic_user_id: visit.picUserId === null ? "" : String(visit.picUserId),
            alamat: visit.alamat ?? "",
            moq: visit.moq ?? "",
            catatan: visit.catatan ?? "",
          }}
        />
      </div>
    </AppShell>
  );
}
