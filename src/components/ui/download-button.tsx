"use client";

import { type MouseEvent, useState } from "react";
import { ArrowDownTrayIcon } from "@heroicons/react/24/outline";

/**
 * Tombol ekspor (SPEC § 7.3): mengunduh lewat fetch supaya tahu kapan file selesai dibuat ("Menyiapkan file…").
 * Bila gagal, jatuh ke unduhan biasa lewat tautan yang sama.
 */
export function DownloadButton({ href, children }: { href: string; children: string }) {
  const [busy, setBusy] = useState(false);

  async function download(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch(href, { credentials: "same-origin" });
      const type = response.headers.get("content-type") ?? "";
      if (!response.ok || !type.includes("spreadsheetml")) throw new Error(String(response.status));
      const name = response.headers.get("content-disposition")?.match(/filename="?([^";]+)"?/)?.[1] ?? "export.xlsx";
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      window.location.href = href;
    } finally {
      setBusy(false);
    }
  }

  return (
    <a href={href} onClick={download} data-unduh aria-busy={busy} className="btn-primary rounded-full px-4.5">
      {busy ? (
        <>
          <span className="spinner h-4 w-4 rounded-full border-2 border-white/40 border-t-white" aria-hidden />
          Menyiapkan file…
        </>
      ) : (
        <>
          {children}
          <ArrowDownTrayIcon className="h-4 w-4" aria-hidden />
        </>
      )}
    </a>
  );
}
