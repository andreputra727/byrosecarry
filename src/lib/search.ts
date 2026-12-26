// Kata kunci pencarian (SPEC § 2.8, § 9.7).

/** % _ \ dicari sebagai karakter biasa. Dipakai dengan `LIKE ? ESCAPE '\\'`. */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, "\\$&");

/**
 * Bila teks berupa nomor telepon ("0812-345", "+62 812"), kembalikan digitnya tanpa 62/0 di depan
 * supaya cocok dengan nomor tersimpan 628…; selain itu null ("JST-CN-0002" bukan nomor telepon).
 */
export function phoneDigits(q: string): string | null {
  if (!/^[\d\s+\-().]+$/.test(q)) return null;
  const digits = q.replace(/\D/g, "").replace(/^(62|0)/, "");
  return digits.length >= 3 ? digits : null;
}
