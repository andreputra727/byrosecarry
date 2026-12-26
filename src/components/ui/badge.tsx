import type { HTMLAttributes } from "react";

// Status = titik warna + teks, bukan pil berlatar (STYLE.md § Gaya glass, SPEC § 11.14). Warna hanya di titik;
// teksnya selalu gelap, jadi kontras tidak bergantung pada warna status. Caramel & jasmine hanya sebagai isian titik.
const DOT = {
  success: "bg-success",
  jasmine: "bg-jasmine",
  caramel: "bg-caramel",
  berry: "bg-berry",
  solid: "bg-berry",
  dark: "bg-gray-700",
  danger: "bg-red-600",
  neutral: "bg-gray-300",
} as const;

export type BadgeVariant = keyof typeof DOT;

export function Badge({
  variant = "neutral",
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span {...props} className={`status ${className}`} data-status={variant}>
      <span className={`status-dot ${DOT[variant]}`} aria-hidden />
      {children}
    </span>
  );
}
