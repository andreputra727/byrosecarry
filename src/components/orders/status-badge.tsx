import type Decimal from "decimal.js";
import { Badge } from "@/components/ui/badge";
import { type StatusBayar, type StatusKirim, bayarBadge, kirimBadge } from "@/lib/order/status";

export function BayarBadge({ status, nominalDp }: { status: StatusBayar; nominalDp: Decimal.Value | null }) {
  const { label, variant } = bayarBadge(status, nominalDp);
  return <Badge variant={variant}>{label}</Badge>;
}

export function KirimBadge({ status }: { status: StatusKirim }) {
  const { label, variant } = kirimBadge(status);
  return <Badge variant={variant}>{label}</Badge>;
}
