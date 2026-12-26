import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import type { ShellUser } from "./sidebar";

export function PageHeader({
  title,
  role,
  back,
  backLabel,
  actions,
}: {
  title: string;
  role: ShellUser["role"];
  back?: string;
  backLabel?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="px-4 pt-6 sm:px-6 lg:px-8">
      {/* Judul + role dan tombol aksi sejajar vertikal di tengah (SPEC § 11.14). */}
      <div className="flex max-w-384 flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          {back && (
            <Link
              href={back}
              className="tautan-sentuh mb-1 inline-flex items-center gap-1 text-sm font-medium text-gray-600 hover:text-berry-700"
            >
              <ArrowLeftIcon className="h-3.5 w-3.5" aria-hidden /> {backLabel}
            </Link>
          )}
          <h1 className="break-words text-[2rem] font-bold leading-[1.1] tracking-tight text-ink sm:text-[2.75rem]">
            {title}
          </h1>
          <p className="mt-1 text-[15px] font-medium leading-snug text-ink-muted">
            <span className="sr-only">Masuk sebagai </span>
            {role === "admin" ? "Admin" : "Tim"}
          </p>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
