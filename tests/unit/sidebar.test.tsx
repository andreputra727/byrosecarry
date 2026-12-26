import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Sidebar } from "@/components/layout/sidebar";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));

describe("Sidebar", () => {
  it("menampilkan menu Keuangan dan Pengguna untuk admin", () => {
    render(<Sidebar role="admin" />);

    expect(screen.getByRole("link", { name: "Rekap Keuangan (.xlsx)" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pengguna" })).toBeInTheDocument();
  });

  it("tidak merender menu Keuangan dan Pengguna untuk tim", () => {
    const { container } = render(<Sidebar role="tim" />);

    expect(container).not.toHaveTextContent("Keuangan");
    expect(container).not.toHaveTextContent("Pengguna");
  });

  it("menandai menu halaman yang sedang dibuka", () => {
    render(<Sidebar role="tim" />);

    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Pesanan" })).not.toHaveAttribute("aria-current");
  });
});

describe("Badge Pesanan dan kartu pengingat (SPEC § 2.3, § 6.10 no. 11 dan 13)", () => {
  it("badge Pesanan menampilkan jumlah pesanan berjalan, kosong bila 0", () => {
    const { rerender } = render(<Sidebar role="tim" counts={{ berjalan: 4, dp: 0 }} />);
    expect(screen.getByRole("link", { name: /^Pesanans*4$/ }).querySelector(".side-badge")).toHaveTextContent("4");
    rerender(<Sidebar role="tim" counts={{ berjalan: 0, dp: 0 }} />);
    expect(screen.getByRole("link", { name: "Pesanan" }).querySelector(".side-badge")).toBeNull();
  });

  it("ada DP: kartu pengingat dengan tautan ke pesanan DP", () => {
    render(<Sidebar role="tim" counts={{ berjalan: 2, dp: 3 }} />);
    expect(screen.getByText("3 pesanan DP menunggu pelunasan")).toBeInTheDocument();
    expect(screen.getByText("Tagih sisa pembayaran sebelum barang dikirim.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Lihat pesanan" })).toHaveAttribute("href", "/orders?status_bayar=DP");
  });

  it("Mode Fallback didahulukan dari pengingat DP; tanpa DP: semua DP sudah lunas", () => {
    const { rerender } = render(<Sidebar role="tim" kursFallback counts={{ berjalan: 2, dp: 3 }} />);
    expect(screen.getByText("Mode Fallback: Kurs Terakhir")).toBeInTheDocument();
    expect(screen.queryByText("3 pesanan DP menunggu pelunasan")).not.toBeInTheDocument();
    rerender(<Sidebar role="tim" counts={{ berjalan: 2, dp: 0 }} />);
    expect(screen.getByText("Semua DP sudah lunas")).toBeInTheDocument();
  });
});
