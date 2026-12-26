"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * Catatan survei terpotong 2 baris. Tombol Selengkapnya/Sembunyikan hanya muncul bila teksnya memang terpotong.
 * Tanpa JavaScript, teks tetap terbaca utuh oleh pembaca layar (pemotongan hanya visual).
 */
export function ClampText({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [more, setMore] = useState(false);
  const [clipped, setClipped] = useState(false);

  useLayoutEffect(() => {
    const element = ref.current;
    if (element && !more) setClipped(element.scrollHeight > element.clientHeight);
  }, [text, more]);

  return (
    <>
      <p ref={ref} className={`whitespace-pre-line wrap-break-word ${more ? "" : "line-clamp-2"}`}>
        {text}
      </p>
      {(clipped || more) && (
        <button
          type="button"
          onClick={() => setMore((value) => !value)}
          aria-expanded={more}
          className="tautan-sentuh mt-1 text-xs font-medium text-berry-700"
        >
          {more ? "Sembunyikan" : "Selengkapnya"}
        </button>
      )}
    </>
  );
}
