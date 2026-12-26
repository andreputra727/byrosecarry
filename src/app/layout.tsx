import type { Metadata, Viewport } from "next";
import { NavProgress } from "@/components/layout/nav-progress";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "BYROSECARRY", template: "%s, BYROSECARRY" },
};

// Warna bilah alamat/status bar HP = blush, sama dengan tepi latar (.latar-glass::after), supaya tidak terlihat terpotong.
export const viewport: Viewport = { themeColor: "#FBE0E0" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id">
      <body className="font-sans antialiased">
        {/* Latar gumpalan warna gaya glass, satu untuk semua halaman (STYLE.md § Gaya glass). */}
        <div className="latar-glass" aria-hidden />
        <NavProgress />
        {children}
      </body>
    </html>
  );
}
