import "server-only";

import { unstable_cache } from "next/cache";
import { db } from "../db";
import { studentCatalogueCategoryWhere, studentCatalogueProductWhere } from "../products/catalogue";
import { productCardSelect, toProductCard, type ProductCardData } from "../products/card";
import { listFoodShops, listedShopWhere } from "../food/shops";
import { loadSales } from "../products/sales";
import { HOME_SECTION_SIZE, MAX_CATEGORY_ROWS, pickPopular, sectionWorthShowing, takeUnseen } from "./home-sections";

/** A food shop's ready-made meal or plate base, as a homepage card. Only public shop fields. */
export type HomeFood = {
  id: string;
  name: string;
  imageUrl: string | null;
  /** MEAL: the meal's price. BASE: one portion; the plate costs more with soup and extras. */
  price: number;
  role: "MEAL" | "BASE";
  /** Takeaway pack added to each meal or plate (0 = none). */
  packFee: number;
  shop: { id: string; name: string; isOpen: boolean };
};

export type HomeItem = { kind: "product"; product: ProductCardData } | { kind: "food"; food: HomeFood };

export type HomeShop = { id: string; name: string; imageUrl: string | null; isOpen: boolean; description: string | null; sections: string[]; itemCount: number };

export type HomeFeed = {
  popular: { items: HomeItem[]; fromSales: boolean };
  newest: ProductCardData[];
  categoryRows: Array<{ name: string; slug: string; items: ProductCardData[] }>;
  /** Marketplace categories with something to buy, in the admin's order. */
  categories: Array<{ name: string; slug: string; count: number }>;
  shops: HomeShop[];
  openShops: number;
  /** Every product students can buy in the marketplace. */
  catalogueSize: number;
};

export const EMPTY_HOME_FEED: HomeFeed = { popular: { items: [], fromSales: false }, newest: [], categoryRows: [], categories: [], shops: [], openShops: 0, catalogueSize: 0 };

/** Food a student can order from a shop card: a priced meal or plate base from a listed, active shop. */
const orderableFoodWhere = {
  status: "ACTIVE" as const,
  foodRole: { in: ["MEAL" as const, "BASE" as const] },
  customerPrice: { gte: 1 },
  shop: listedShopWhere,
};

const foodSelect = {
  id: true, name: true, imageUrl: true, customerPrice: true, foodRole: true,
  shop: { select: { id: true, name: true, isOpen: true, foodPackFee: true } },
} as const;

async function loadHomeFeed(): Promise<HomeFeed> {
  const [sales, categories, newest, labelled, shops, catalogueSize] = await Promise.all([
    loadSales(40),
    db.category.findMany({
      where: studentCatalogueCategoryWhere,
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        name: true,
        slug: true,
        _count: { select: { products: { where: studentCatalogueProductWhere } } },
        products: { where: studentCatalogueProductWhere, select: productCardSelect, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: HOME_SECTION_SIZE * 2 },
      },
    }),
    db.product.findMany({ where: studentCatalogueProductWhere, select: productCardSelect, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: HOME_SECTION_SIZE * 3 }),
    // The admin's own "Popular" label: real curation, used after real sales.
    db.product.findMany({
      where: { ...studentCatalogueProductWhere, labels: { some: { label: { slug: "popular", isActive: true } } } },
      select: productCardSelect,
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: HOME_SECTION_SIZE,
    }),
    listFoodShops(),
    db.product.count({ where: studentCatalogueProductWhere }),
  ]);

  const ranked = sales;
  const soldIds = ranked.map((sale) => sale.productId);
  const [soldProducts, soldFood] = soldIds.length
    ? await Promise.all([
      db.product.findMany({ where: { id: { in: soldIds }, ...studentCatalogueProductWhere }, select: productCardSelect }),
      db.product.findMany({ where: { id: { in: soldIds }, ...orderableFoodWhere }, select: foodSelect }),
    ])
    : [[], []];

  const available = new Map<string, HomeItem & { id: string }>();
  // Sold-out products stay out of "Popular": the first thing a student sees should be buyable.
  for (const row of soldProducts) {
    const product = toProductCard(row);
    if (!product.outOfStock) available.set(product.id, { id: product.id, kind: "product", product });
  }
  for (const row of soldFood) {
    if (!row.shop || (row.foodRole !== "MEAL" && row.foodRole !== "BASE")) continue;
    available.set(row.id, {
      id: row.id,
      kind: "food",
      food: { id: row.id, name: row.name, imageUrl: row.imageUrl, price: row.customerPrice, role: row.foodRole, packFee: row.shop.foodPackFee, shop: { id: row.shop.id, name: row.shop.name, isOpen: row.shop.isOpen } },
    });
  }
  const labelledItems = labelled.map(toProductCard).filter((product) => !product.outOfStock).map((product) => ({ id: product.id, kind: "product" as const, product }));
  const popular = pickPopular(ranked, available, labelledItems);
  const seen = new Set(popular.items.map((item) => item.id));
  const popularItems: HomeItem[] = popular.items.map((item) => (item.kind === "product" ? { kind: "product", product: item.product } : { kind: "food", food: item.food }));

  const newestCards = takeUnseen(newest.map(toProductCard), seen);
  // A row per category, in the admin's order, from products not already shown above; thin rows are skipped.
  const categoryRows: HomeFeed["categoryRows"] = [];
  for (const category of categories) {
    if (categoryRows.length === MAX_CATEGORY_ROWS) break;
    const candidates = category.products.map(toProductCard).filter((product) => !seen.has(product.id));
    if (!sectionWorthShowing(candidates)) continue;
    categoryRows.push({ name: category.name, slug: category.slug, items: takeUnseen(candidates, seen) });
  }

  return {
    popular: sectionWorthShowing(popularItems) ? { items: popularItems, fromSales: popular.fromSales > 0 } : { items: [], fromSales: false },
    newest: sectionWorthShowing(newestCards) ? newestCards : [],
    categoryRows,
    categories: categories.filter((category) => category._count.products > 0).map((category) => ({ name: category.name, slug: category.slug, count: category._count.products })),
    shops: shops.slice(0, 8).map(({ id, name, imageUrl, isOpen, description, sections, itemCount }) => ({ id, name, imageUrl, isOpen, description, sections, itemCount })),
    openShops: shops.filter((shop) => shop.isOpen).length,
    catalogueSize,
  };
}

/**
 * The homepage's products, shops and categories, shared by every visitor for up to a minute: one set of small
 * queries per minute per server instead of per page view, so the page stays fast on a slow campus connection.
 * Prices, stock and shop hours are checked again when anything is added to a cart.
 */
const cachedHomeFeed = unstable_cache(loadHomeFeed, ["home-feed-v1"], { revalidate: 60, tags: ["home-feed"] });

/** Never a reason for the homepage to fail: with the database unreachable it renders its empty states. */
export async function readHomeFeed(): Promise<HomeFeed> {
  try {
    return await cachedHomeFeed();
  } catch (error) {
    console.error("HOME FEED ERROR:", error instanceof Error ? error.name : "Unknown error");
    return EMPTY_HOME_FEED;
  }
}
