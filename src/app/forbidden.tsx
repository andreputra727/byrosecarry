import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Akses Ditolak" };

export default function Forbidden() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="card card-pekat w-full max-w-md text-center">
        <p className="text-sm font-semibold text-berry-700">403</p>
        <h1 className="mt-1 text-2xl font-bold text-ink">Akses Ditolak</h1>
        <p className="mt-2 text-sm text-gray-600">Anda tidak memiliki akses ke halaman ini.</p>
        <Link href="/dashboard" className="btn-primary mt-5">
          Dashboard
        </Link>
      </section>
    </main>
  );
}
