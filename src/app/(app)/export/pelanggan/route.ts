import { redirect } from "next/navigation";
import { xlsxResponse } from "@/lib/excel";
import { customersExport } from "@/lib/exports";
import { parseQuery } from "@/lib/order/queries";
import { requireUser } from "@/lib/session";

/** Ekspor Daftar Pelanggan (admin dan tim), mengikuti pencarian. */
export async function GET(request: Request) {
  await requireUser();
  const filters = parseQuery(Object.fromEntries(new URL(request.url).searchParams));
  if (!filters) redirect("/customers");
  return xlsxResponse("pelanggan", [await customersExport(filters.q, filters.status ?? "aktif")]);
}
