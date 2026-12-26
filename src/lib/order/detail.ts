import "server-only";
import Decimal from "decimal.js";
import { prisma } from "@/lib/db";
import type { Role } from "@/lib/session";
import { orderProfit } from "./profit";
import { ORDER_ROW_SELECT } from "./queries";

/**
 * Data halaman Detail Pesanan, dibentuk per peran di server (SPEC § 4.1).
 * Rincian profit hanya dihitung dan dikembalikan untuk admin; untuk tim kuncinya tidak ada sama sekali.
 */
export async function loadOrderDetail(id: bigint, role: Role) {
  const order = await prisma.order.findFirst({
    where: { id, deletedAt: null },
    select: {
      ...ORDER_ROW_SELECT,
      updatedAt: true,
      creator: { select: { name: true } },
      updater: { select: { name: true } },
    },
  });
  if (!order) return null;
  if (role !== "admin") return { order };

  const totalOngkir = order.items.reduce((sum, item) => sum.plus(String(item.ongkirIdr)), new Decimal(0));
  const keuangan = {
    modalIdr: new Decimal(String(order.totalModalYuan))
      .times(String(order.kursSnapshot))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP),
    ongkir: totalOngkir,
    profit: orderProfit(
      String(order.totalTagihan),
      String(order.totalModalYuan),
      String(order.kursSnapshot),
      totalOngkir,
    ),
  };
  return { order, keuangan };
}

export type OrderDetail = NonNullable<Awaited<ReturnType<typeof loadOrderDetail>>>;
