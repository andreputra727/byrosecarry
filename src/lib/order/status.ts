import Decimal from "decimal.js";
import { formatIdr } from "@/lib/format";

// Status pesanan (SPEC § 2.7). Disimpan sebagai kode, ditampilkan dengan label.
export const STATUS_BAYAR = {
  BELUM_LUNAS: "Belum Lunas",
  DP: "DP",
  LUNAS: "Lunas",
  DIBATALKAN: "Dibatalkan",
  REFUNDED: "Refunded",
} as const;

export const STATUS_KIRIM = {
  PENDING_SOURCING: "Menunggu Pembelian",
  BARANG_DIAMANKAN: "Barang Diamankan",
  MASUK_KOPER: "Masuk Koper",
  TIBA_DI_INDONESIA: "Tiba di Indonesia",
  KIRIM_KE_KURIR_LOKAL: "Kirim ke Kurir Lokal",
  SELESAI: "Selesai",
} as const;

export type StatusBayar = keyof typeof STATUS_BAYAR;
export type StatusKirim = keyof typeof STATUS_KIRIM;

export const STATUS_BAYAR_KODE = Object.keys(STATUS_BAYAR) as StatusBayar[];
export const STATUS_KIRIM_KODE = Object.keys(STATUS_KIRIM) as StatusKirim[];

/** Pesanan yang dihitung ke omset dan total belanja. Dibatalkan dan Refunded tidak dihitung. */
export const STATUS_BAYAR_AKTIF: StatusBayar[] = ["BELUM_LUNAS", "DP", "LUNAS"];

/** Status kirim yang hanya boleh dipakai bila pesanan sudah Lunas. */
export const STATUS_KIRIM_BUTUH_LUNAS: StatusKirim[] = ["KIRIM_KE_KURIR_LOKAL", "SELESAI"];

/** Edit pesanan (SPEC § 11.2): barang dan harga hanya boleh diubah selama Belum Lunas atau DP. */
export const STATUS_BAYAR_BARANG_BISA_DIUBAH: StatusBayar[] = ["BELUM_LUNAS", "DP"];

/** Keterangan barang terkunci di modal edit, atau null bila barang boleh diubah. */
export function alasanBarangTerkunci(statusBayar: StatusBayar) {
  if (STATUS_BAYAR_BARANG_BISA_DIUBAH.includes(statusBayar)) return null;
  const label = STATUS_BAYAR[statusBayar];
  return `Barang dan harga terkunci karena status bayar ${label}. Pelanggan, tanggal, dan catatan tetap bisa diubah.`;
}

export const isStatusBayar = (value: unknown): value is StatusBayar =>
  typeof value === "string" && Object.hasOwn(STATUS_BAYAR, value);

export const isStatusKirim = (value: unknown): value is StatusKirim =>
  typeof value === "string" && Object.hasOwn(STATUS_KIRIM, value);

/** Sisa yang harus dibayar pelanggan (SPEC § 2.4). */
export function sisaTagihan(statusBayar: StatusBayar, totalTagihan: Decimal.Value, nominalDp: Decimal.Value | null) {
  switch (statusBayar) {
    case "DP":
      return Decimal.max(0, new Decimal(totalTagihan).minus(nominalDp ?? 0));
    case "BELUM_LUNAS":
      return new Decimal(totalTagihan);
    default:
      return new Decimal(0);
  }
}

export type BadgeVariant = "success" | "jasmine" | "caramel" | "berry" | "neutral" | "dark";

/** Badge status bayar. DP yang nominalnya terisi menampilkan "DP Rp 100.000". */
export function bayarBadge(statusBayar: StatusBayar, nominalDp: Decimal.Value | null) {
  const variant: BadgeVariant = {
    LUNAS: "success",
    DP: "caramel",
    BELUM_LUNAS: "jasmine",
    REFUNDED: "dark",
    DIBATALKAN: "neutral",
  }[statusBayar] as BadgeVariant;
  const label =
    statusBayar === "DP" && nominalDp !== null && !new Decimal(nominalDp).isZero()
      ? `DP ${formatIdr(nominalDp)}`
      : STATUS_BAYAR[statusBayar];
  return { label, variant };
}

export function kirimBadge(statusKirim: StatusKirim) {
  const variant: BadgeVariant =
    statusKirim === "SELESAI" ? "success" : statusKirim === "PENDING_SOURCING" ? "neutral" : "berry";
  return { label: STATUS_KIRIM[statusKirim], variant };
}
