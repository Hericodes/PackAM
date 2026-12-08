/**
 * Marketplace listing rules shared by the server query, the API and the browser. Pure, so ranking,
 * paging, the URL and the "All" filter are unit-tested.
 */

export const MARKETPLACE_PAGE_SIZE = 24;
/** Searches rank at most this many matches; more than enough for a campus catalogue. */
export const MAX_RANKED_RESULTS = 200;

export type MarketplacePage<T> = { products: T[]; total: number; page: number; hasMore: boolean };

export function marketplacePage<T>(products: T[], total: number, page: number): MarketplacePage<T> {
  return { products, total, page, hasMore: page * MARKETPLACE_PAGE_SIZE < total };
}

export function searchTerms(query: string) {
  return [...new Set(query.toLocaleLowerCase().split(/\s+/).filter((term) => term.length >= 2))].slice(0, 8);
}

type Rankable = { id: string; name: string; description?: string | null; category: { name: string } };

/** Best matches first: exact name, then name starts with, then contains, then per-term hits. */
export function rankProducts<T extends Rankable>(products: T[], query: string, terms: string[]): T[] {
  const normalized = query.trim().toLocaleLowerCase();
  return products
    .map((product) => {
      const name = product.name.toLocaleLowerCase();
      const description = (product.description ?? "").toLocaleLowerCase();
      const categoryName = product.category.name.toLocaleLowerCase();
      const score = (name === normalized ? 100 : name.startsWith(normalized) ? 70 : name.includes(normalized) ? 55 : 0)
        + terms.reduce((total, term) => total + (name.includes(term) ? 12 : 0) + (description.includes(term) ? 5 : 0) + (categoryName.includes(term) ? 4 : 0), 0);
      return { product, score };
    })
    .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name) || a.product.id.localeCompare(b.product.id))
    .map(({ product }) => product);
}

/** How Explore can order products. "" is the default: best match when searching, otherwise newest (A–Z in a category). */
export const MARKETPLACE_SORTS = ["popular", "price-asc", "price-desc", "newest"] as const;
export type MarketplaceSort = (typeof MARKETPLACE_SORTS)[number];
export const SORT_LABELS: Record<MarketplaceSort, string> = {
  popular: "Popularity",
  "price-asc": "Price: low to high",
  "price-desc": "Price: high to low",
  newest: "Recently added",
};

export function parseSort(value: unknown): MarketplaceSort | "" {
  return typeof value === "string" && (MARKETPLACE_SORTS as readonly string[]).includes(value) ? (value as MarketplaceSort) : "";
}

/** A price filter bound in whole naira, or null when absent or nonsense. */
export function parsePriceBound(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = typeof value === "number" ? value : Number(String(value).replace(/[₦,\s]/g, ""));
  return Number.isInteger(number) && number >= 0 && number <= 10_000_000 ? number : null;
}

/** Min and max in the right order (a student who types them backwards still gets results). */
export function priceBounds(min: number | null, max: number | null) {
  return min !== null && max !== null && min > max ? { min: max, max: min } : { min, max };
}

export type MarketplaceNarrow = {
  sub?: string;
  label?: string;
  sort?: MarketplaceSort | "";
  min?: number | null;
  max?: number | null;
  inStock?: boolean;
};

/**
 * The marketplace URL for a search, category and filters. "All" is no category parameter at all, and the page
 * number is never kept, so changing a filter always starts again from the first page.
 */
export function marketplaceHref(query: string, category: string, narrow: MarketplaceNarrow = {}) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (category) params.set("category", category);
  // A subcategory only means something inside its category.
  if (category && narrow.sub) params.set("sub", narrow.sub);
  if (narrow.label) params.set("label", narrow.label);
  if (narrow.sort) params.set("sort", narrow.sort);
  if (narrow.min !== null && narrow.min !== undefined) params.set("min", String(narrow.min));
  if (narrow.max !== null && narrow.max !== undefined) params.set("max", String(narrow.max));
  if (narrow.inStock) params.set("stock", "1");
  return `/search${params.size ? `?${params}` : ""}`;
}

/** Best sellers first (units sold in paid orders); products with equal sales keep their current order. */
export function sortBySales<T extends { id: string }>(items: T[], sold: Map<string, number>): T[] {
  return items
    .map((item, index) => ({ item, index, sold: sold.get(item.id) ?? 0 }))
    .sort((a, b) => b.sold - a.sold || a.index - b.index)
    .map(({ item }) => item);
}

/** Price order on what the card shows; equal prices keep their current order. */
export function sortByPrice<T extends { customerPrice: number }>(items: T[], direction: "asc" | "desc"): T[] {
  const sign = direction === "asc" ? 1 : -1;
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => sign * (a.item.customerPrice - b.item.customerPrice) || a.index - b.index)
    .map(({ item }) => item);
}

/** Adds the next page to what is already shown, without repeating a product that moved between pages. */
export function appendPage<T extends { id: string }>(shown: T[], next: T[]) {
  const seen = new Set(shown.map((item) => item.id));
  return [...shown, ...next.filter((item) => !seen.has(item.id))];
}
