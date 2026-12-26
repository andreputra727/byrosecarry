import type { Metadata } from "next";
import { AppShell } from "@/components/layout/app-shell";
import { kategoriList } from "@/lib/catalog";
import { requireUser } from "@/lib/session";
import { CatalogForm } from "../catalog-form";

export const metadata: Metadata = { title: "Tambah Barang Katalog" };

export default async function CreateCatalogPage() {
  const user = await requireUser();

  return (
    <AppShell user={user} title="Tambah Barang Katalog" back="/catalog" backLabel="Katalog Barang">
      <div className="halaman">
        <CatalogForm kategoriList={await kategoriList()} />
      </div>
    </AppShell>
  );
}
