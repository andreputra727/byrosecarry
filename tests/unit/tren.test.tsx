import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Tren } from "@/components/ui/summary-panel";

const teks = (persen: number) => render(<p><Tren persen={persen} /></p>).container.textContent;

describe("Tren di panel ringkasan Pesanan & Pelanggan", () => {
  it("kalimat biasa: naik/turun + persen + dari bulan lalu, bukan 'vs'", () => {
    expect(teks(97.3)).toBe("naik 97,3% dari bulan lalu");
    expect(teks(-12.5)).toBe("turun 12,5% dari bulan lalu");
    expect(teks(97.3)).not.toContain("vs");
  });

  it("persen bulat tanpa ',0'", () => {
    expect(teks(100)).toBe("naik 100% dari bulan lalu");
    expect(teks(-50)).toBe("turun 50% dari bulan lalu");
  });

  it("tidak berubah: Sama dengan bulan lalu", () => {
    expect(teks(0)).toBe("Sama dengan bulan lalu");
    expect(teks(0.04)).toBe("Sama dengan bulan lalu");
  });
});
