import { xlsxResponse } from "@/lib/excel";
import { forbiddenResponse } from "@/lib/forbidden-response";
import { rekapKeuanganSheets } from "@/lib/rekap-keuangan";
import { requireUser } from "@/lib/session";

/**
 * Rekap keuangan bulanan dan profit per pesanan. KHUSUS ADMIN (SPEC § 1.1, § 4.1): tamu ke /login, tim 403.
 * Role diperiksa di server sebelum data apa pun dibaca.
 */
export async function GET() {
  const user = await requireUser();
  if (user.role !== "admin") return forbiddenResponse();
  return xlsxResponse("rekap-keuangan", await rekapKeuanganSheets());
}
