import Decimal from "decimal.js";

// Rumus pesanan (SPEC § 2.1), dipakai di browser dan server:
//   harga_satuan_idr = bulatkan_rupiah(harga_yuan × kurs × (1 + fee_persen / 100))
//   subtotal_idr     = harga_satuan_idr × qty + ongkir_idr
//   total_tagihan    = Σ subtotal_idr
//   total_modal_yuan = bulatkan_2_desimal(Σ (harga_yuan × qty))
// Semua dihitung dengan Decimal (bukan float), dibulatkan setengah menjauhi nol seperti round() PHP.

export type CalcItem = {
  harga_yuan: Decimal.Value;
  qty: Decimal.Value;
  fee_persen: Decimal.Value;
  ongkir_idr?: Decimal.Value | null;
};

export type CalcRow = { hargaSatuanIdr: Decimal; subtotalIdr: Decimal };

const HALF_UP = Decimal.ROUND_HALF_UP;

export function hargaSatuanIdr(hargaYuan: Decimal.Value, kurs: Decimal.Value, feePersen: Decimal.Value) {
  return new Decimal(hargaYuan)
    .times(kurs)
    .times(new Decimal(1).plus(new Decimal(feePersen).div(100)))
    .toDecimalPlaces(0, HALF_UP);
}

export function calcItem(item: CalcItem, kurs: Decimal.Value): CalcRow {
  const satuan = hargaSatuanIdr(item.harga_yuan, kurs, item.fee_persen);
  return {
    hargaSatuanIdr: satuan,
    subtotalIdr: satuan.times(item.qty).plus(item.ongkir_idr ?? 0),
  };
}

export function calcOrder(items: CalcItem[], kurs: Decimal.Value) {
  const rows = items.map((item) => calcItem(item, kurs));
  const totalTagihan = rows.reduce((sum, row) => sum.plus(row.subtotalIdr), new Decimal(0));
  const totalModalYuan = items
    .reduce((sum, item) => sum.plus(new Decimal(item.harga_yuan).times(item.qty)), new Decimal(0))
    .toDecimalPlaces(2, HALF_UP);
  const totalOngkir = items.reduce((sum, item) => sum.plus(item.ongkir_idr ?? 0), new Decimal(0));
  return { rows, totalTagihan, totalModalYuan, totalOngkir };
}

export type CalcJastipInput = {
  total_harga_yuan: Decimal.Value;
  berat_kg: Decimal.Value;
  hc_rate_per_kg: Decimal.Value;
};

/**
 * Rumus mode Rincian Jastip (Ringkasan Belanja):
 *   total_modal_yuan = bulatkan_2_desimal(total_harga_yuan)
 *   harga_barang_idr = bulatkan_rupiah(total_modal_yuan × kurs)
 *   biaya_hc_idr     = bulatkan_rupiah(berat_kg × hc_rate_per_kg)
 *   total_tagihan    = harga_barang_idr + biaya_hc_idr
 */
export function calcJastipOrder(input: CalcJastipInput, kurs: Decimal.Value) {
  const totalModalYuan = new Decimal(input.total_harga_yuan).toDecimalPlaces(2, HALF_UP);
  const hargaBarangIdr = totalModalYuan.times(kurs).toDecimalPlaces(0, HALF_UP);
  const biayaHcIdr = new Decimal(input.berat_kg).times(input.hc_rate_per_kg).toDecimalPlaces(0, HALF_UP);
  const totalTagihan = hargaBarangIdr.plus(biayaHcIdr);
  return { totalModalYuan, hargaBarangIdr, biayaHcIdr, totalTagihan };
}
