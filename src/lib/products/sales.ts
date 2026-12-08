import "server-only";

import { unstable_cache } from "next/cache";
import { db } from "../db";
import { POPULAR_WINDOW_DAYS, SOLD_ORDER_STATUSES, rankSales, sinceDaysAgo, type Sale } from "../home/home-sections";

/** Units sold per product in paid orders over the last POPULAR_WINDOW_DAYS days, best sellers first. */
export async function loadSales(take = 40): Promise<Sale[]> {
  const rows = await db.orderItem.groupBy({
    by: ["productId"],
    where: { order: { status: { in: [...SOLD_ORDER_STATUSES] }, createdAt: { gte: sinceDaysAgo(POPULAR_WINDOW_DAYS) } } },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: "desc" } },
    take,
  });
  return rankSales(rows.map((row) => ({ productId: row.productId, quantity: row._sum.quantity })));
}

/** For Explore's "Popularity" sort: shared for five minutes, so sorting never adds a heavy query per request. */
const cachedSales = unstable_cache(() => loadSales(500), ["sales-ranking-v1"], { revalidate: 300 });

export async function readSalesRanking(): Promise<Map<string, number>> {
  try {
    return new Map((await cachedSales()).map((sale) => [sale.productId, sale.sold]));
  } catch (error) {
    console.error("SALES RANKING ERROR:", error instanceof Error ? error.name : "Unknown error");
    return new Map();
  }
}
