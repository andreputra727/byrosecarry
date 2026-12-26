import { redirect } from "next/navigation";
import { xlsxResponse } from "@/lib/excel";
import { visitsExport } from "@/lib/exports";
import { parseVisitFilters } from "@/lib/factory-visits";
import { requireUser } from "@/lib/session";

/** Ekspor Direktori Kunjungan Pabrik (admin dan tim), mengikuti pencarian dan filter status. */
export async function GET(request: Request) {
  await requireUser();
  const filters = parseVisitFilters(Object.fromEntries(new URL(request.url).searchParams));
  if (!filters) redirect("/factory-visits");
  return xlsxResponse("kunjungan-pabrik", [await visitsExport(filters)]);
}
