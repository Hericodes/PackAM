import "server-only";

import { db } from "../db";
import { searchTerms } from "../products/marketplace";
import { listedShopWhere } from "./shops";

export type FoodShopMatch = { id: string; name: string; imageUrl: string | null; isOpen: boolean; matches: string[] };

/** Menu items a search may surface: priced meals and plate bases that are on sale. */
const searchableMenuItem = { status: "ACTIVE" as const, foodRole: { in: ["MEAL" as const, "BASE" as const] }, customerPrice: { gte: 1 } };

/**
 * Food shops for a search on Explore: shops whose name matches, or whose menu has a matching meal ("jollof" finds
 * the shops that sell it, with the dishes named). Only public shop fields; open shops first.
 */
export async function searchFoodShops(query: string): Promise<FoodShopMatch[]> {
  const terms = searchTerms(query.slice(0, 100));
  if (!terms.length) return [];
  const nameMatches = terms.map((term) => ({ name: { contains: term, mode: "insensitive" as const } }));
  const shops = await db.vendor.findMany({
    where: { ...listedShopWhere, OR: [...nameMatches, { menuItems: { some: { ...searchableMenuItem, OR: nameMatches } } }] },
    orderBy: [{ isOpen: "desc" }, { name: "asc" }],
    take: 6,
    select: {
      id: true, name: true, imageUrl: true, isOpen: true,
      menuItems: { where: { ...searchableMenuItem, OR: nameMatches }, orderBy: { name: "asc" }, take: 3, select: { name: true } },
    },
  });
  return shops.map(({ menuItems, ...shop }) => ({ ...shop, matches: menuItems.map((item) => item.name) }));
}
