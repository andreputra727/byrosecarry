"use client";

import { useRef, useState } from "react";
import { CheckIcon, DocumentDuplicateIcon } from "@heroicons/react/24/outline";

/** Kolom link invoice + tombol salin. Ikon berubah menjadi centang selama 2 detik sebagai tanda tersalin. */
export function CopyLink({ url }: { url: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  async function copy() {
    inputRef.current?.select();
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(url);
      else document.execCommand("copy");
    } catch {
      document.execCommand("copy");
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const label = copied ? "Link invoice tersalin" : "Salin link invoice";

  return (
    <div className="mt-2 flex gap-2">
      <input
        id="invoice-link"
        ref={inputRef}
        type="text"
        readOnly
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        className="field min-w-0 flex-1 text-xs text-gray-600"
      />
      <button
        type="button"
        onClick={copy}
        title={copied ? "Tersalin" : "Salin link invoice"}
        aria-label={label}
        className="btn-outline h-10 w-10 shrink-0 p-0 max-sm:h-11 max-sm:w-11"
      >
        {copied ? (
          <CheckIcon className="h-4 w-4 text-success-700" aria-hidden />
        ) : (
          <DocumentDuplicateIcon className="h-4 w-4" aria-hidden />
        )}
      </button>
      <span className="sr-only" role="status">
        {copied ? "Link invoice tersalin" : ""}
      </span>
    </div>
  );
}
