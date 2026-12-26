import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Halaman Tidak Ditemukan" };

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="card card-pekat w-full max-w-md text-center">
        <p className="text-sm font-semibold text-berry-700">404</p>
        <h1 className="mt-1 text-2xl font-bold text-ink">Halaman Tidak Ditemukan</h1>
        <Link href="/dashboard" className="btn-primary mt-5">
          Dashboard
        </Link>
      </section>
    </main>
  );
}
