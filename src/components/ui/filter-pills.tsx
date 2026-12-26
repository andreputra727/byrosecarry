import Link from "next/link";

export type PillItem = { label: string; count?: number; href: string; active: boolean };

/** Baris pil filter dengan jumlah. Di layar kecil pil turun ke baris berikutnya, jadi semua pilihan selalu terlihat. */
export function FilterPills({
  items,
  label,
  className = "",
}: {
  items: PillItem[];
  label: string;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={`flex flex-wrap gap-2 ${className}`}>
      {items.map((item) => (
        <Link
          key={item.label}
          href={item.href}
          className={item.active ? "filter-pill-active" : "filter-pill"}
          aria-current={item.active ? "true" : undefined}
        >
          {item.label}
          {item.count !== undefined && " "}
          {item.count !== undefined && (
            <span
              className={`rounded-full px-1.5 text-xs font-semibold ${item.active ? "bg-white text-berry-700" : "bg-gray-100 text-gray-600"}`}
            >
              {item.count}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
