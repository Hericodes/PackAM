import "server-only";

import { db } from "../db";
import { isDedicatedWorkflowCategory, studentCatalogueProductWhere } from "./catalogue";
import { productCardSelect, toProductCard, type ProductCardData } from "./card";
import {
  MARKETPLACE_PAGE_SIZE, MAX_RANKED_RESULTS, marketplacePage, priceBounds, rankProducts, searchTerms, sortByPrice, sortBySales,
  type MarketplacePage, type MarketplaceSort,
} from "./marketplace";
import { readSalesRanking } from "./sales";

export { searchTerms };

export type ProductSearchResult = ProductCardData;

export type SearchInput = {
  query: string;
  category: string;
  /** A subcategory slug within the chosen category. */
  subcategory?: string;
  /** A label slug, e.g. "popular". */
  label?: string;
  page?: number;
  /** "" = default order: best match when searching, otherwise newest (A–Z in a category). */
  sort?: MarketplaceSort | "";
  /** Whole naira, inclusive. */
  minPrice?: number | null;
  maxPrice?: number | null;
  /** Leave out what's sold out. */
  inStock?: boolean;
};

/** Untracked stock (null) counts as available: runners source it on demand. */
const hasStock = { OR: [{ stockQuantity: null }, { stockQuantity: { gt: 0 } }] };

/**
 * The single marketplace query used by both the /search page and /api/search, so server-rendered and
 * live results always agree. Only products students may see are ever returned (studentCatalogueProductWhere).
 *
 * - No search and no category ("All"): every visible product, newest first.
 * - A category (optionally narrowed to a subcategory): that group's visible products, A–Z.
 * - A label narrows any of these to products carrying it.
 * - A search: best matches first, matching names, descriptions, categories, subcategories and labels.
 * - A sort (popularity from paid orders, price either way, newest) replaces the default order; a price range and
 *   "in stock only" narrow any of these.
 * Each is paged, so nothing beyond the first page is ever out of reach.
 */
export async function searchProducts(input: SearchInput): Promise<MarketplacePage<ProductSearchResult>> {
  const query = input.query.trim().slice(0, 100);
  const category = input.category.trim().slice(0, 100);
  const subcategory = (input.subcategory ?? "").trim().slice(0, 100);
  const label = (input.label ?? "").trim().slice(0, 100);
  const page = Math.max(1, Math.floor(input.page ?? 1) || 1);
  const terms = searchTerms(query);
  const sort = input.sort ?? "";
  const { min, max } = priceBounds(input.minPrice ?? null, input.maxPrice ?? null);
  // Printing is browsed through its own workflow, never as catalogue items.
  if (isDedicatedWorkflowCategory(category)) return marketplacePage([], 0, page);

  const where = {
    ...studentCatalogueProductWhere,
    category: { ...studentCatalogueProductWhere.category, ...(category ? { slug: category } : {}) },
    ...(category && subcategory ? { subcategory: { slug: subcategory, isActive: true } } : {}),
    ...(label ? { labels: { some: { label: { slug: label, isActive: true } } } } : {}),
    ...(terms.length ? { OR: terms.flatMap((term) => [
      { name: { contains: term, mode: "insensitive" as const } },
      { description: { contains: term, mode: "insensitive" as const } },
      { category: { name: { contains: term, mode: "insensitive" as const } } },
      { subcategory: { name: { contains: term, mode: "insensitive" as const }, isActive: true } },
      { labels: { some: { label: { name: { contains: term, mode: "insensitive" as const }, isActive: true } } } },
    ]) } : {}),
    // customerPrice is what a simple product costs, and the cheapest option of one with options (variant-store keeps
    // it in step), so it is what the card shows.
    ...(min !== null || max !== null ? { customerPrice: { gte: Math.max(1, min ?? 1), ...(max !== null ? { lte: max } : {}) } } : {}),
    ...(input.inStock ? { AND: [{ OR: [
      { variants: { none: { status: "ACTIVE" as const } }, ...hasStock },
      { variants: { some: { status: "ACTIVE" as const, ...hasStock } } },
    ] }] } : {}),
  };

  if (!terms.length && sort !== "popular") {
    // Browsing: the database pages it. A stable tie-breaker means no product repeats or goes missing across pages.
    const orderBy = sort === "price-asc" ? [{ customerPrice: "asc" as const }, { id: "asc" as const }]
      : sort === "price-desc" ? [{ customerPrice: "desc" as const }, { id: "asc" as const }]
        : sort === "newest" || !category ? [{ createdAt: "desc" as const }, { id: "asc" as const }]
          : [{ name: "asc" as const }, { id: "asc" as const }];
    const [total, products] = await Promise.all([
      db.product.count({ where }),
      db.product.findMany({ where, select: productCardSelect, orderBy, skip: (page - 1) * MARKETPLACE_PAGE_SIZE, take: MARKETPLACE_PAGE_SIZE }),
    ]);
    return marketplacePage(products.map(toProductCard), total, page);
  }

  // Searching, or sorting by popularity: order the matches here, then page the list. Matches arrive newest first,
  // so "Recently added" is that order and ties elsewhere stay newest first.
  const [matches, sold] = await Promise.all([
    db.product.findMany({ where, select: { ...productCardSelect, description: true }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: MAX_RANKED_RESULTS }),
    sort === "popular" ? readSalesRanking() : Promise.resolve(null),
  ]);
  const relevant = terms.length && sort !== "newest" ? rankProducts(matches, query, terms) : matches;
  const cards = relevant.map(toProductCard);
  const ranked = sold ? sortBySales(cards, sold) : sort === "price-asc" ? sortByPrice(cards, "asc") : sort === "price-desc" ? sortByPrice(cards, "desc") : cards;
  const start = (page - 1) * MARKETPLACE_PAGE_SIZE;
  return marketplacePage(ranked.slice(start, start + MARKETPLACE_PAGE_SIZE), ranked.length, page);
}
