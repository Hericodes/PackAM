/**
 * How the homepage picks what to show. Pure, so the rules are unit-tested; home-feed.ts reads the database.
 *
 * Nothing here invents anything: popularity comes only from paid orders (and the admin's own "Popular" label),
 * sections with too little to show are left out, and no product is repeated between sections.
 */

/** Orders that were paid for: they count as sales. Unpaid, cancelled, failed and refunded orders never do. */
export const SOLD_ORDER_STATUSES = ["PAYMENT_CONFIRMED", "FINDING_RUNNER", "RUNNER_ASSIGNED", "SOURCING_PRODUCT", "OUT_FOR_DELIVERY", "DELIVERED"] as const;

/** How far back sales count towards "Popular around campus". */
export const POPULAR_WINDOW_DAYS = 30;

/** Cards per homepage section: enough to fill whole rows on wide screens (see .pk-home-grid). */
export const HOME_SECTION_SIZE = 10;

/** A section shows only when it can fill at least this many cards (two rows on a phone). */
export const MIN_SECTION_ITEMS = 4;

/** Category rows under the main sections, at most. */
export const MAX_CATEGORY_ROWS = 3;

export type Sale = { productId: string; sold: number };

/** Products by units sold, most first; ties by id so the order is stable between visits. */
export function rankSales(rows: Array<{ productId: string; quantity: number | null }>): Sale[] {
  return rows
    .map((row) => ({ productId: row.productId, sold: row.quantity ?? 0 }))
    .filter((row) => row.sold > 0)
    .sort((a, b) => b.sold - a.sold || a.productId.localeCompare(b.productId));
}

/**
 * The popular list: best sellers first (only those still on sale, found in `available`), then products the admin
 * labelled Popular, without repeats, up to `limit`. `fromSales` says whether real sales are behind it, so the page
 * only says "what other students are buying" when that is true.
 */
export function pickPopular<T extends { id: string }>(sales: Sale[], available: Map<string, T>, labelled: T[], limit = HOME_SECTION_SIZE) {
  const picked: T[] = [];
  const seen = new Set<string>();
  for (const sale of sales) {
    const item = available.get(sale.productId);
    if (!item || seen.has(item.id)) continue;
    picked.push(item);
    seen.add(item.id);
    if (picked.length === limit) break;
  }
  const fromSales = picked.length;
  for (const item of labelled) {
    if (picked.length === limit) break;
    if (seen.has(item.id)) continue;
    picked.push(item);
    seen.add(item.id);
  }
  return { items: picked, fromSales };
}

/** Items not shown yet, in their own order, up to `limit`. Marks them as shown. */
export function takeUnseen<T extends { id: string }>(items: T[], seen: Set<string>, limit = HOME_SECTION_SIZE): T[] {
  const picked: T[] = [];
  for (const item of items) {
    if (picked.length === limit) break;
    if (seen.has(item.id)) continue;
    picked.push(item);
  }
  for (const item of picked) seen.add(item.id);
  return picked;
}

/** Whether a section has enough to be worth a heading. */
export const sectionWorthShowing = (items: unknown[]) => items.length >= MIN_SECTION_ITEMS;

export const sinceDaysAgo = (days: number, now = Date.now()) => new Date(now - days * 24 * 60 * 60_000);
