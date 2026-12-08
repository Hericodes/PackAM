import type { Metadata } from "next";
import { db } from "../../lib/db";
import { LiveSearch } from "../../components/student/LiveSearch";
import { StudentNavbar } from "../../components/student/StudentNavbar";
import { searchProducts } from "../../lib/products/search";
import { searchFoodShops } from "../../lib/food/search";
import { parsePriceBound, parseSort } from "../../lib/products/marketplace";
import { studentCatalogueCategoryWhere, studentCatalogueProductWhere } from "../../lib/products/catalogue";

export const metadata: Metadata = { title: "Explore" };

type SearchPageProps = { searchParams: Promise<{ q?: string; category?: string; sub?: string; label?: string; sort?: string; min?: string; max?: string; stock?: string }> };

/** Explore: search, categories, filters and sorting over the whole marketplace, plus matching food shops. */
export default async function SearchPage({ searchParams }: SearchPageProps) {
  const params = await searchParams;
  const query = (params.q ?? "").trim().slice(0, 100);
  const category = params.category ?? "";
  const sub = category ? (params.sub ?? "") : "";
  const label = params.label ?? "";
  const filters = { sort: parseSort(params.sort), min: parsePriceBound(params.min), max: parsePriceBound(params.max), inStock: params.stock === "1" };
  // "All" (no category, no search) uses the same paged query as everything else.
  const [categories, labels, firstPage, shops] = await Promise.all([
    db.category.findMany({
      where: studentCatalogueCategoryWhere,
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { name: true, slug: true, subcategories: { where: { isActive: true, products: { some: studentCatalogueProductWhere } }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { name: true, slug: true } } },
    }),
    // Only labels that are on something students can buy, so a filter never leads to an empty page.
    db.productLabel.findMany({ where: { isActive: true, products: { some: { product: studentCatalogueProductWhere } } }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { name: true, slug: true } }),
    searchProducts({ query, category, subcategory: sub, label, sort: filters.sort, minPrice: filters.min, maxPrice: filters.max, inStock: filters.inStock }),
    searchFoodShops(query).catch(() => []),
  ]);

  return (
    <>
      <StudentNavbar />
      <main className="packam-container pb-10 pt-3 sm:pt-8">
        <h1 className="text-[1.5rem] font-black leading-tight tracking-[-0.02em] sm:text-[2rem]">{query ? "Search results" : "Explore PackAM"}</h1>
        <LiveSearch
          key={`${query}:${category}:${sub}:${label}:${filters.sort}:${filters.min}:${filters.max}:${filters.inStock}`}
          query={query}
          category={category}
          sub={sub}
          label={label}
          filters={filters}
          categories={categories}
          labels={labels}
          initialPage={firstPage}
          initialShops={shops}
        />
      </main>
    </>
  );
}
