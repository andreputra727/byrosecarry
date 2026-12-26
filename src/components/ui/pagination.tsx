import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/20/solid";

/**
 * Halaman yang ditampilkan, seperti UrlWindow Laravel (3 halaman di kiri-kanan halaman aktif):
 * angka, atau "..." sebagai pemisah.
 */
export function pageWindow(current: number, last: number): (number | "...")[] {
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const onEachSide = 3;
  const window = onEachSide + 4;
  if (last < onEachSide * 2 + 8) return range(1, last);
  if (current <= window) return [...range(1, window + onEachSide), "...", ...range(last - 1, last)];
  if (current > last - window) return [...range(1, 2), "...", ...range(last - (window + onEachSide - 1), last)];
  return [...range(1, 2), "...", ...range(current - onEachSide, current + onEachSide), "...", ...range(last - 1, last)];
}

// Kotak bening di atas kaca; halaman aktif blush dengan teks berry-700.
const BOX = "inline-flex items-center border border-ink/10 bg-white/70 text-sm font-medium leading-5";
const LINK = `${BOX} text-gray-700 transition hover:bg-blush hover:text-berry-700`;
const MUTED = `${BOX} cursor-not-allowed text-gray-600`;

/** Navigasi halaman tabel (15 baris per halaman), membawa filter yang aktif. */
export function Pagination({
  path,
  params,
  page,
  perPage,
  total,
  count,
}: {
  path: string;
  params: Record<string, string | null>;
  page: number;
  perPage: number;
  total: number;
  /** Jumlah baris di halaman ini. */
  count: number;
}) {
  const last = Math.max(1, Math.ceil(total / perPage));
  if (page === 1 && last <= 1) return null;

  const href = (target: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
    query.set("page", String(target));
    return `${path}?${query}`;
  };
  const first = count ? (page - 1) * perPage + 1 : null;
  const prev = page > 1 ? href(page - 1) : null;
  const next = page < last ? href(page + 1) : null;

  return (
    <nav aria-label="Navigasi halaman" className="mt-4 border-t border-ink/10 pt-4">
      <div className="flex items-center justify-between gap-2 sm:hidden">
        {prev ? (
          <Link href={prev} rel="prev" className={`${LINK} rounded-xl px-4 py-2`}>
            « Sebelumnya
          </Link>
        ) : (
          <span className={`${MUTED} rounded-xl px-4 py-2`}>« Sebelumnya</span>
        )}
        {next ? (
          <Link href={next} rel="next" className={`${LINK} rounded-xl px-4 py-2`}>
            Berikutnya »
          </Link>
        ) : (
          <span className={`${MUTED} rounded-xl px-4 py-2`}>Berikutnya »</span>
        )}
      </div>

      <div className="hidden items-center justify-between gap-2 sm:flex">
        <p className="text-sm leading-5 text-gray-700">
          Menampilkan{" "}
          {first ? (
            <>
              <span className="font-medium">{first}</span> sampai{" "}
              <span className="font-medium">{first + count - 1}</span>
            </>
          ) : (
            count
          )}{" "}
          dari <span className="font-medium">{total}</span> hasil
        </p>
        <span className="inline-flex rounded-xl">
          {prev ? (
            <Link href={prev} rel="prev" aria-label="« Sebelumnya" className={`${LINK} rounded-s-xl px-2 py-2`}>
              <ChevronLeftIcon className="h-5 w-5" aria-hidden />
            </Link>
          ) : (
            <span aria-disabled="true" aria-label="« Sebelumnya" className={`${MUTED} rounded-s-xl px-2 py-2`}>
              <ChevronLeftIcon className="h-5 w-5" aria-hidden />
            </span>
          )}
          {pageWindow(page, last).map((item, i) =>
            item === "..." ? (
              <span
                key={`sep-${i}`}
                aria-disabled="true"
                className={`${BOX} -ms-px cursor-default px-4 py-2 text-gray-700`}
              >
                ...
              </span>
            ) : item === page ? (
              <span
                key={item}
                aria-current="page"
                className={`${BOX} -ms-px cursor-default bg-blush! px-4 py-2 font-semibold text-berry-700`}
              >
                {item}
              </span>
            ) : (
              <Link
                key={item}
                href={href(item)}
                aria-label={`Ke halaman ${item}`}
                className={`${LINK} -ms-px px-4 py-2`}
              >
                {item}
              </Link>
            ),
          )}
          {next ? (
            <Link href={next} rel="next" aria-label="Berikutnya »" className={`${LINK} -ms-px rounded-e-xl px-2 py-2`}>
              <ChevronRightIcon className="h-5 w-5" aria-hidden />
            </Link>
          ) : (
            <span aria-disabled="true" aria-label="Berikutnya »" className={`${MUTED} -ms-px rounded-e-xl px-2 py-2`}>
              <ChevronRightIcon className="h-5 w-5" aria-hidden />
            </span>
          )}
        </span>
      </div>
    </nav>
  );
}
