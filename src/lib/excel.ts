import "server-only";
import ExcelJS from "exceljs";

// Ekspor .xlsx (SPEC § 7.3): baris judul tebal, lebar kolom otomatis, nama file {nama}_YYYY-MM-DD_HHmmss.xlsx.
// Angka uang ditulis sebagai sel angka dengan format angka, bukan teks. Tanggal sebagai teks yyyy-mm-dd (§ 2.5).

export type Cell = string | number | null;

export type SheetSpec = {
  title: string;
  headings: string[];
  rows: Cell[][];
  /** Format angka per huruf kolom, mis. { G: "#,##0.00", B: "@" }. */
  formats?: Record<string, string>;
  /** Indeks baris data (mulai 0) yang ditebalkan, mis. baris TOTAL. */
  boldRows?: number[];
  /** Keterangan di bawah tabel: satu baris kosong, lalu baris digabung selebar tabel, wrap, miring, tinggi 48. */
  note?: string;
};

/**
 * Cegah Excel injection (SPEC § 9.18): isian pengguna selalu ditulis sebagai sel bertipe TEKS (string), apa adanya.
 * Hanya angka yang menjadi sel angka. Tidak ada nilai yang ditulis sebagai rumus, jadi teks seperti "=1+1" atau
 * "- warna merah" tampil persis dan tidak pernah dijalankan.
 */
const textOrNumber = (value: Cell): string | number | null =>
  typeof value === "number" ? value : value === null ? null : String(value);

const WIB = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function exportFilename(name: string, now = new Date()) {
  const p = Object.fromEntries(WIB.formatToParts(now).map((part) => [part.type, part.value]));
  return `${name}_${p.year}-${p.month}-${p.day}_${p.hour}${p.minute}${p.second}.xlsx`;
}

/** Sama dengan Number.prototype.toLocaleString("en-US"), tetapi satu formatter dipakai ulang (jauh lebih cepat). */
const EN_US = new Intl.NumberFormat("en-US");

/** "G" → 7 (kolom satu huruf). */
const columnIndex = (letter: string) => letter.toUpperCase().charCodeAt(0) - 64;

export async function buildWorkbook(sheets: SheetSpec[]) {
  const workbook = new ExcelJS.Workbook();
  for (const spec of sheets) {
    const sheet = workbook.addWorksheet(spec.title);
    const formats = Object.entries(spec.formats ?? {}).map(([letter, numFmt]) => [columnIndex(letter), numFmt] as const);
    // Lebar kolom otomatis mengikuti isi terpanjang (baris Keterangan tidak ikut, karena digabung dan wrap).
    // Dihitung langsung dari data saat baris ditambahkan, bukan dengan menelusuri ulang semua sel (SPEC § 11.6).
    const widths: number[] = [];
    const measure = (values: (string | number | null)[]) =>
      values.forEach((value, i) => {
        if (value === null) return;
        const text = typeof value === "number" ? EN_US.format(value) : value;
        widths[i] = Math.max(widths[i] ?? 8, Math.min(80, text.length + 2));
      });

    sheet.addRow(spec.headings).font = { bold: true };
    measure(spec.headings);
    spec.rows.forEach((row, index) => {
      const values = row.map(textOrNumber);
      const added = sheet.addRow(values);
      measure(values);
      if (spec.boldRows?.includes(index)) added.font = { bold: true };
      // Format angka hanya pada sel yang berisi (seperti eachCell includeEmpty: false).
      for (const [column, numFmt] of formats) {
        if (values[column - 1] !== null && values[column - 1] !== undefined) added.getCell(column).numFmt = numFmt;
      }
    });
    const lastDataRow = sheet.rowCount;
    sheet.columns.forEach((column, i) => {
      column.width = widths[i] ?? 8;
    });

    if (spec.note) {
      const noteRow = lastDataRow + 2; // satu baris kosong sebagai pemisah
      const lastColumn = sheet.getColumn(spec.headings.length).letter;
      const cell = sheet.getCell(`A${noteRow}`);
      cell.value = spec.note;
      sheet.mergeCells(`A${noteRow}:${lastColumn}${noteRow}`);
      cell.alignment = { wrapText: true, vertical: "top" };
      cell.font = { italic: true };
      sheet.getRow(noteRow).height = 48;
    }
  }
  return workbook.xlsx.writeBuffer();
}

export async function xlsxResponse(name: string, sheets: SheetSpec[]) {
  const buffer = await buildWorkbook(sheets);
  return new Response(new Uint8Array(buffer as ArrayBuffer), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${exportFilename(name)}"`,
      "cache-control": "no-store",
    },
  });
}
