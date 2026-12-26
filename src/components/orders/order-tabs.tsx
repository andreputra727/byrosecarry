import Link from "next/link";

/** Tab Tabel Pesanan / Daftar Pelanggan. */
export function OrderTabs({ active }: { active: "orders" | "customers" }) {
  const tab = (href: string, key: typeof active, label: string) => (
    <Link
      href={href}
      role="tab"
      aria-selected={active === key}
      className={active === key ? "segmented-item-active" : "segmented-item"}
    >
      {label}
    </Link>
  );
  return (
    <div className="segmented" role="tablist" aria-label="Pesanan atau pelanggan">
      {tab("/orders", "orders", "Tabel Pesanan")}
      {tab("/customers", "customers", "Daftar Pelanggan")}
    </div>
  );
}
