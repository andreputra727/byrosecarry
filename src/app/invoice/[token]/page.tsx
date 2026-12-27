import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InvoiceCard } from "@/components/orders/invoice-card";
import { prisma } from "@/lib/db";
import { INVOICE_TOKEN_PATTERN } from "@/lib/invoice";

/**
 * Hanya kolom yang tampil di invoice. Modal, kurs, profit, pembuat, dan catatan internal tidak pernah dibaca,
 * jadi tidak mungkin ikut terkirim ke pelanggan.
 */
const findInvoice = cache(async (token: string) => {
  if (!INVOICE_TOKEN_PATTERN.test(token)) return null;
  // Pesanan terhapus: 404 yang sama dengan token salah (SPEC § 11.3).
  return prisma.order.findFirst({
    where: { invoiceToken: token, deletedAt: null },
    select: {
      kode: true,
      tanggal: true,
      tipePesanan: true,
      jastipQty: true,
      jastipBeratKg: true,
      hcRateSnapshot: true,
      biayaHcIdr: true,
      totalTagihan: true,
      statusBayar: true,
      nominalDp: true,
      customer: { select: { nama: true, alamat: true } },
      items: {
        select: { namaBarang: true, qty: true, ongkirIdr: true, hargaSatuanIdr: true, subtotalIdr: true },
        orderBy: { id: "asc" },
      },
    },
  });
});

// Token di URL tidak boleh bocor lewat Referer dan halaman tidak diindeks (SPEC § 4.4).
const PRIVATE: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export async function generateMetadata({ params }: PageProps<"/invoice/[token]">): Promise<Metadata> {
  const order = await findInvoice((await params).token);
  return order ? { ...PRIVATE, title: `Invoice ${order.kode}` } : PRIVATE;
}

/**
 * Invoice untuk pelanggan, tanpa login (SPEC § 2.10). Token salah, angka urut, atau link lama yang tidak sah
 * semuanya mendapat 404 yang sama. Link lama yang sah sudah dialihkan lebih dulu oleh proxy.
 */
export default async function InvoicePage({ params }: PageProps<"/invoice/[token]">) {
  const order = await findInvoice((await params).token);
  if (!order) notFound();

  return (
    <div className="min-h-screen">
      <main className="mx-auto max-w-2xl px-4 py-8">
        <InvoiceCard order={order} />
        <p className="mt-4 text-center text-xs text-gray-700">Terima kasih sudah memakai jasa titip kami.</p>
      </main>
    </div>
  );
}
