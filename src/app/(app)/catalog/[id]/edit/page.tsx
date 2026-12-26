import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { kategoriList, recordId } from "@/lib/catalog";
import { prisma } from "@/lib/db";
import { photoUrl } from "@/lib/photo";
import { requireUser } from "@/lib/session";
import { CatalogForm } from "../../catalog-form";

export const metadata: Metadata = { title: "Ubah Barang Katalog" };

export default async function EditCatalogPage({ params }: PageProps<"/catalog/[id]/edit">) {
  const user = await requireUser();
  const id = recordId((await params).id);
  const item = id ? await prisma.catalogItem.findUnique({ where: { id } }) : null;
  if (!item) notFound();

  return (
    <AppShell user={user} title="Ubah Barang Katalog" back="/catalog" backLabel="Katalog Barang">
      <div className="halaman">
        <CatalogForm
          kategoriList={await kategoriList()}
          item={{
            id: String(item.id),
            fotoUrl: photoUrl(item.foto),
            kategori: item.kategori,
            judul: item.judul,
            supplier: item.supplier ?? "",
            wechat: item.wechat ?? "",
            harga_modal_yuan: item.hargaModalYuan.toFixed(2),
            // Laravel menampilkan rekomendasi harga jual sebagai bilangan bulat.
            harga_jual_idr: item.hargaJualIdr === null ? "" : item.hargaJualIdr.toFixed(0, 1),
            link_china: item.linkChina ?? "",
          }}
        />
      </div>
    </AppShell>
  );
}
