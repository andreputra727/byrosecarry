// Pembacaan angka dan nomor WhatsApp di modal Buat Pesanan (SPEC § 2.8, § 3.2, § 9.3, § 9.4).
// Dipakai di browser dan di server, jadi aturannya selalu sama.

/** Batas yang sama dengan server dan kolom database (SPEC § 3.1, § 3.2). */
export const BATAS = {
  item: 50,
  teks: 255, // nama pemesan, nama barang
  wa: 30,
  alamat: 1000,
  catatan: 2000,
  hargaYuan: 1_000_000,
  qty: 10_000,
  ongkir: 100_000_000,
  beratKg: 10_000,
  hcRate: 10_000_000,
  rupiah: 9_999_999_999_999, // subtotal dan total tagihan, kolom decimal(15,2)
  inputYuan: 15,
  inputOngkir: 20,
  inputBerat: 12,
  inputHcRate: 15,
} as const;

const WA_PATTERN = /^628\d{8,11}$/;

/** "0812-3456 7890" → "6281234567890". Nomor yang tidak sah → null. */
export function normalizeWhatsApp(input: unknown): string | null {
  let digits = String(input ?? "")
    .replace(/[\s\-.()]/g, "")
    .replace(/^\++/, "");
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith("8")) digits = `62${digits}`;
  return WA_PATTERN.test(digits) ? digits : null;
}

/**
 * Harga Yuan (§ 9.3): titik + 3 angka = ribuan, titik + 1–2 angka = desimal, koma = desimal.
 * Hasilnya teks angka biasa ("1234.5") supaya bisa dihitung dengan Decimal tanpa lewat float. Tidak sah → null.
 */
export function parseYuanText(raw: unknown): string | null {
  const s = String(raw ?? "").replace(/[\s¥]/g, "");
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d{1,2})?$/.test(s)) return s.replace(/\./g, "").replace(",", ".");
  if (/^\d+([.,]\d{1,2})?$/.test(s)) return s.replace(",", ".");
  return null;
}

/** Sama dengan parseYuan di SPEC § 9.3: angka, atau NaN bila tidak sah. */
export const parseYuan = (raw: unknown) => {
  const text = parseYuanText(raw);
  return text === null ? Number.NaN : Number(text);
};

/** Ongkir (§ 9.4): Rupiah bulat, titik hanya ribuan, koma hanya ",0" atau ",00". Kosong = 0. Tidak sah → null. */
export function parseOngkirText(raw: unknown): string | null {
  const s = String(raw ?? "").replace(/\s|rp/gi, "");
  if (s === "") return "0";
  if (!/^(\d+|[1-9]\d{0,2}(\.\d{3})+)(,0{1,2})?$/.test(s)) return null;
  return s
    .replace(/,0{1,2}$/, "")
    .replace(/\./g, "")
    .replace(/^0+(?=\d)/, "");
}

export const parseOngkir = (raw: unknown) => {
  const text = parseOngkirText(raw);
  return text === null ? Number.NaN : Number(text);
};

/** Berat kg: format angka Indonesia ("8,5" atau "8.5" atau "10"), boleh ada satuan "kg". Kosong/tidak sah → null. */
export function parseBeratText(raw: unknown): string | null {
  const s = String(raw ?? "").replace(/\s|kg/gi, "");
  if (s === "") return null;
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d{1,2})?$/.test(s)) return s.replace(/\./g, "").replace(",", ".");
  if (/^\d+([.,]\d{1,2})?$/.test(s)) return s.replace(",", ".");
  return null;
}

/** Tarif HC (Rp/kg): Rupiah bulat seperti ongkir, tetapi wajib diisi (kosong → null). */
export function parseHcRateText(raw: unknown): string | null {
  const s = String(raw ?? "").replace(/\s|rp/gi, "");
  if (s === "") return null;
  if (!/^(\d+|[1-9]\d{0,2}(\.\d{3})+)(,0{1,2})?$/.test(s)) return null;
  return s
    .replace(/,0{1,2}$/, "")
    .replace(/\./g, "")
    .replace(/^0+(?=\d)/, "");
}

/** Qty: hanya digit. */
export function parseQty(raw: unknown) {
  const s = String(raw ?? "").trim();
  return /^\d+$/.test(s) ? Number(s) : Number.NaN;
}

/**
 * Fee %: kolom type="number", jadi browser selalu memberi titik sebagai desimal ("12.125").
 * Dibaca dengan Number(), bukan parseYuan (§ 9.3). Kosong → NaN.
 */
export function parseFee(raw: unknown) {
  const s = String(raw ?? "").trim();
  return s === "" ? Number.NaN : Number(s);
}

/** Saringan ketikan dan tempelan (§ 3.2). */
export const SARINGAN = {
  angka: /[^\d.,]/g, // Harga Yuan dan Ongkir
  wa: /[^\d+\-\s().]/g, // WhatsApp
} as const;

export function saring(value: string, pola: keyof typeof SARINGAN) {
  return value.replace(SARINGAN[pola], "");
}
