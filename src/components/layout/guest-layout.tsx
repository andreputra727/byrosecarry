import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";

// Halaman tamu (login): panel identitas berry di kiri ±45 %, isi di kartu kaca di tengah area kanan (di atas latar
// gumpalan warna gaya glass). HP: panel jadi header 160px.
export function GuestLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <header className="panel-identitas relative isolate flex h-40 shrink-0 flex-col justify-center overflow-hidden px-6 sm:px-10 lg:sticky lg:top-0 lg:h-screen lg:w-[45%] lg:px-16 xl:px-20">
        {/* Bentuk blur di sudut, jauh dari teks, agar latar di belakang teks putih tetap gelap */}
        <span className="panel-bulatan -right-10 -bottom-14 h-20 w-36 bg-caramel/40 lg:hidden" aria-hidden />
        <span className="panel-bulatan -top-24 -right-24 hidden h-96 w-96 bg-pinkmist/70 lg:block" aria-hidden />
        <span className="panel-bulatan right-16 -bottom-24 hidden h-72 w-72 bg-jasmine/50 lg:block" aria-hidden />
        <span className="panel-bulatan -bottom-40 -left-24 hidden h-80 w-80 bg-caramel/45 lg:block" aria-hidden />

        <Link
          href="/"
          className="masuk-merek relative w-fit rounded-lg focus-visible:outline-white"
        >
          <span className="block text-[2.5rem] leading-none font-bold tracking-[-0.035em] text-white sm:text-5xl lg:text-[min(4.5rem,calc((45vw-10rem)/7.1))]">
            BYROSECARRY
          </span>
        </Link>
        <p
          className="masuk-merek relative mt-2.5 max-w-md text-sm font-medium text-white sm:text-base lg:mt-5 lg:text-lg"
          style={{ "--tunda": "80ms" } as CSSProperties}
        >
          Tracking &amp; operasional jastip China → Indonesia
        </p>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 pt-6 pb-10 sm:px-8 sm:pt-12 lg:items-center lg:py-12">
        <div className="masuk-form card card-pekat w-full max-w-md p-6 sm:p-8 lg:mb-[10vh]">{children}</div>
      </main>
    </div>
  );
}
