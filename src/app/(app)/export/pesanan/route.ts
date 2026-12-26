import { redirect } from "next/navigation";
import { xlsxResponse } from "@/lib/excel";
import { ordersExport } from "@/lib/exports";
import { parseOrderFilters } from "@/lib/order/queries";
import { requireUser } from "@/lib/session";

/** Ekspor pesanan (admin dan tim), mengikuti filter Tabel Pesanan. Tanpa kolom profit. */
export async function GET(request: Request) {
  await requireUser();
  const filters = parseOrderFilters(Object.fromEntries(new URL(request.url).searchParams));
  if (!filters) redirect("/orders");
  return xlsxResponse("pesanan", [await ordersExport(filters)]);
}
