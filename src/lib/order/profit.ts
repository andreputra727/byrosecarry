import "server-only";
import Decimal from "decimal.js";

// Hanya untuk admin (SPEC § 4.1). Modul ini server-only supaya rumusnya tidak ikut terkirim ke browser.
// profit = bulatkan_2_desimal(total_tagihan − (total_modal_yuan × kurs_snapshot) − total_ongkir)
export function orderProfit(
  totalTagihan: Decimal.Value,
  totalModalYuan: Decimal.Value,
  kursSnapshot: Decimal.Value,
  totalOngkir: Decimal.Value,
) {
  return new Decimal(totalTagihan)
    .minus(new Decimal(totalModalYuan).times(kursSnapshot))
    .minus(totalOngkir)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}
