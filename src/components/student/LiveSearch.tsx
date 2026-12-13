"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { ProductCard } from "./ProductCard";
import { MarketCardSkeleton } from "./MarketCard";
import { Icon } from "../ui/Icon";
import { categoryDisplay } from "../../lib/products/category-display";
import {
  MARKETPLACE_SORTS, SORT_LABELS, appendPage, marketplaceHref, parsePriceBound, priceBounds, searchTerms,
  type MarketplacePage, type MarketplaceSort,
} from "../../lib/products/marketplace";
import type { ProductCardData } from "../../lib/products/card";
import type { FoodShopMatch } from "../../lib/food/search";
import { looksLikeFood } from "../../lib/food/food-intent";
import { productImageDeliveryUrl } from "../../lib/cloudinary-url";
import { RECENT_SEARCHES_KEY, addRecentSearch, parseRecentSearches } from "../../lib/recent-searches";
import { SEARCH_PLACEHOLDER } from "../../config/home-promo";

type Category = { name: string; slug: string; subcategories?: Array<{ name: string; slug: string }> };
type Filters = { sort: MarketplaceSort | ""; min: number | null; max: number | null; inStock: boolean };
type Scope = { category: string; sub: string; label: string } & Filters;

type Item = ProductCardData;
type ResultPage = MarketplacePage<Item> & { shops?: FoodShopMatch[] };

const SEARCH_ERROR = "You can’t search right now. Try again in a moment.";
const NO_FILTERS: Filters = { sort: "", min: null, max: null, inStock: false };
const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

async function fetchPage(query: string, scope: Scope, page: number, signal: AbortSignal): Promise<ResultPage> {
  const params = new URL(marketplaceHref(query, scope.category, scope), "https://packam.local").searchParams;
  if (page > 1) params.set("page", String(page));
  const response = await fetch(`/api/search${params.size ? `?${params}` : ""}`, { signal });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !Array.isArray(data.products)) throw new Error(typeof data.error === "string" ? data.error : SEARCH_ERROR);
  return data as ResultPage;
}

function readRecent() {
  try { return parseRecentSearches(window.localStorage.getItem(RECENT_SEARCHES_KEY)); } catch { return []; }
}
function writeRecent(list: string[]) {
  try { window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list)); } catch { /* private mode: nothing to keep */ }
}

/**
 * Explore: one search across products, categories and food shops, with category and label chips, sorting, a price
 * range and "in stock only". Every filter is sent to /api/search and applied by the database; the address always
 * describes what is on screen, so a filtered page can be shared or reloaded.
 */
export function LiveSearch({
  query: initialQuery,
  category: initialCategory,
  categories,
  initialPage,
  initialShops = [],
  labels = [],
  sub: initialSub = "",
  label: initialLabel = "",
  filters: initialFilters = NO_FILTERS,
}: {
  query: string;
  category: string;
  categories: Category[];
  initialPage: MarketplacePage<Item>;
  /** Food shops matching the first search, from the server. */
  initialShops?: FoodShopMatch[];
  /** Labels the admin made available for browsing, e.g. Popular. */
  labels?: Array<{ name: string; slug: string }>;
  sub?: string;
  label?: string;
  filters?: Filters;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [sub, setSub] = useState(initialSub);
  const [label, setLabel] = useState(initialLabel);
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [priceDraft, setPriceDraft] = useState({ min: initialFilters.min?.toString() ?? "", max: initialFilters.max?.toString() ?? "" });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [results, setResults] = useState<ResultPage>({ ...initialPage, shops: initialShops });
  const [loading, setLoading] = useState<"replace" | "more" | null>(null);
  const [error, setError] = useState<{ message: string; retry: "page" | "more" } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const moreRequest = useRef<AbortController | null>(null);

  const selectedCategory = categories.find((item) => item.slug === category);
  const products = results.products;
  const shops = results.shops ?? [];

  // What the grid currently shows. The server rendered the first page for the initial search, category and filters.
  const initialScope = { query: initialQuery.trim(), category: initialCategory, sub: initialSub, label: initialLabel, ...initialFilters, attempt: 0 };
  const shown = useRef(initialScope);
  const subcategories = selectedCategory?.subcategories ?? [];

  // Recent searches live in this browser only; read after the first paint so server and browser HTML agree.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const stored = readRecent();
      const next = initialQuery.trim() ? addRecentSearch(stored, initialQuery) : stored;
      if (initialQuery.trim()) writeRecent(next);
      setRecent(next);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialQuery]);

  // Any change of search, category ("All" included), filter or a retry loads page 1 again.
  useEffect(() => {
    const wanted = { query: query.trim(), category, sub: category ? sub : "", label, ...filters, attempt };
    const current = shown.current;
    if (wanted.query === current.query && wanted.category === current.category && wanted.sub === current.sub && wanted.label === current.label
      && wanted.sort === current.sort && wanted.min === current.min && wanted.max === current.max && wanted.inStock === current.inStock && wanted.attempt === current.attempt) return;
    moreRequest.current?.abort();
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading("replace");
      setError(null);
      try {
        const page = await fetchPage(wanted.query, wanted, 1, controller.signal);
        if (controller.signal.aborted) return; // a newer filter won; never show stale results
        shown.current = wanted;
        setResults(page);
        // The address always describes what is on screen, including after the search box is cleared.
        window.history.replaceState(null, "", marketplaceHref(wanted.query, wanted.category, wanted));
      } catch (e) {
        if (!controller.signal.aborted) setError({ message: e instanceof Error ? e.message : SEARCH_ERROR, retry: "page" });
      } finally {
        if (!controller.signal.aborted) setLoading(null);
      }
    }, wanted.query !== current.query && wanted.query ? 250 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, category, sub, label, filters, attempt]);

  async function loadMore() {
    if (loading || !results.hasMore) return;
    const controller = new AbortController();
    moreRequest.current = controller;
    setLoading("more");
    setError(null);
    try {
      const next = await fetchPage(shown.current.query, shown.current, results.page + 1, controller.signal);
      if (controller.signal.aborted) return;
      setResults((current) => ({ ...next, shops: current.shops, products: appendPage(current.products, next.products) }));
    } catch (e) {
      if (!controller.signal.aborted) setError({ message: e instanceof Error ? e.message : SEARCH_ERROR, retry: "more" });
    } finally {
      if (!controller.signal.aborted) setLoading(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (query.trim().length >= 2) {
      const next = addRecentSearch(recent, query);
      setRecent(next);
      writeRecent(next);
    }
    (document.activeElement as HTMLElement | null)?.blur?.();
  }

  function setFilter(value: string) {
    // A new category starts without a subcategory.
    setCategory(value);
    setSub("");
  }

  function toggleLabel(value: string) {
    setLabel(label === value ? "" : value);
  }

  function applyPrice(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const bounds = priceBounds(parsePriceBound(priceDraft.min), parsePriceBound(priceDraft.max));
    setPriceDraft({ min: bounds.min?.toString() ?? "", max: bounds.max?.toString() ?? "" });
    setFilters((current) => ({ ...current, ...bounds }));
    setFiltersOpen(false);
  }

  function clearFilters() {
    setFilters(NO_FILTERS);
    setPriceDraft({ min: "", max: "" });
  }

  function clearRecent() {
    setRecent([]);
    writeRecent([]);
  }

  const searching = Boolean(query.trim());
  const replacing = loading === "replace";
  const requestUrl = `/product-requests${searching ? `?name=${encodeURIComponent(query.trim())}` : ""}`;
  const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  const narrowed = filters.min !== null || filters.max !== null || filters.inStock;
  const priceText = filters.min !== null && filters.max !== null ? `${naira(filters.min)} – ${naira(filters.max)}` : filters.min !== null ? `From ${naira(filters.min)}` : filters.max !== null ? `Up to ${naira(filters.max)}` : null;
  // Categories whose name matches the search: a quicker way to browse everything of that kind.
  const terms = searchTerms(query);
  const categoryHits = searching && !category ? categories.filter((item) => terms.some((term) => item.name.toLocaleLowerCase().includes(term))) : [];
  const defaultSortLabel = searching ? "Best match" : category ? "A–Z" : "Recently added";

  return (
    <>
      <form action="/search" role="search" onSubmit={submit} className="mt-3 flex items-center gap-2 rounded-2xl border border-black/10 bg-white p-1.5 transition focus-within:border-black focus-within:shadow-[0_0_0_3px_rgba(255,185,0,0.45)] sm:mt-5">
        <label htmlFor="search-input" className="sr-only">Search products</label>
        <Icon name="search" className="ml-2.5 h-5 w-5 text-black/45" />
        <input
          id="search-input"
          name="q"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={SEARCH_PLACEHOLDER}
          aria-controls="search-results"
          className="min-h-11 min-w-0 flex-1 bg-transparent text-[0.9375rem] outline-none placeholder:text-black/45"
        />
        <button type="submit" className="min-h-11 shrink-0 rounded-xl bg-packam-yellow px-4 text-sm font-black text-packam-brown transition hover:bg-packam-yellow-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black sm:px-6">Search</button>
      </form>

      {!searching && recent.length > 0 && (
        <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <span className="shrink-0 text-xs font-bold text-black/45">Recent</span>
          {recent.map((entry) => (
            <button key={entry} type="button" onClick={() => setQuery(entry)} className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border border-black/10 bg-white px-3 text-xs font-semibold text-black/75 hover:border-black/25">
              <Icon name="history" className="h-3.5 w-3.5 text-black/40" /> {entry}
            </button>
          ))}
          <button type="button" onClick={clearRecent} className="min-h-8 shrink-0 px-2 text-xs font-bold text-black/50 underline underline-offset-2 hover:text-black">Clear</button>
        </div>
      )}

      {/* Cooked food isn't in the shop: it's ordered from a campus food shop. */}
      {searching && shops.length === 0 && looksLikeFood(query) && (
        <Link href="/food" className="pk-anim-rise mt-3 flex items-center gap-3 rounded-2xl bg-packam-brown p-3.5 text-white transition hover:bg-packam-brown-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black sm:p-4">
          <span aria-hidden="true" className="text-3xl">🍲</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-black sm:text-base">Hungry? Order food from campus food shops</span>
            <span className="mt-0.5 block text-xs leading-5 text-white/75 sm:text-sm">Pick a shop, choose your food and pay. PackAM brings it to you.</span>
          </span>
          <span className="shrink-0 rounded-full bg-packam-yellow px-3 py-2 text-xs font-black text-packam-brown sm:px-4 sm:text-sm">Go to Food →</span>
        </Link>
      )}

      <div role="group" aria-label="Filter by category" className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:mt-4 sm:flex-wrap sm:gap-2 sm:px-0 sm:pb-2 [&::-webkit-scrollbar]:hidden">
        <button type="button" onClick={() => setFilter("")} aria-pressed={!category} className="pk-chip min-h-9 shrink-0 px-3.5 text-[0.8125rem] sm:min-h-10 sm:px-4 sm:text-sm">All</button>
        {categories.map((item) => (
          <button key={item.slug} type="button" onClick={() => setFilter(item.slug)} aria-pressed={category === item.slug} className="pk-chip min-h-9 shrink-0 px-3 text-[0.8125rem] sm:min-h-10 sm:px-4 sm:text-sm">
            <span aria-hidden="true">{categoryDisplay(item.slug).icon}</span>
            {item.name}
          </button>
        ))}
        <Link href="/food" className="pk-chip min-h-9 shrink-0 border-dashed px-3 text-[0.8125rem] sm:min-h-10 sm:px-4 sm:text-sm">
          <span aria-hidden="true">🍛</span>
          Food shops <span aria-hidden="true">→</span>
        </Link>
        <Link href="/printing" className="pk-chip min-h-9 shrink-0 border-dashed px-3 text-[0.8125rem] sm:min-h-10 sm:px-4 sm:text-sm">
          <span aria-hidden="true">🖨️</span>
          Printing <span aria-hidden="true">→</span>
        </Link>
      </div>

      {subcategories.length > 0 && (
        <div role="group" aria-label={`Filter ${selectedCategory?.name ?? ""} by type`} className="-mx-4 mt-1.5 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
          <button type="button" onClick={() => setSub("")} aria-pressed={!sub} className="pk-chip min-h-8 shrink-0 px-3 text-xs">All {selectedCategory?.name}</button>
          {subcategories.map((item) => (
            <button key={item.slug} type="button" onClick={() => setSub(item.slug)} aria-pressed={sub === item.slug} className="pk-chip min-h-8 shrink-0 px-3 text-xs">{item.name}</button>
          ))}
        </div>
      )}

      {labels.length > 0 && (
        <div role="group" aria-label="Filter by label" className="-mx-4 mt-1.5 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
          {labels.map((item) => (
            <button key={item.slug} type="button" onClick={() => toggleLabel(item.slug)} aria-pressed={label === item.slug} className={`min-h-8 shrink-0 rounded-full border px-3 text-xs font-black ${label === item.slug ? "border-packam-yellow bg-packam-yellow text-packam-brown" : "border-packam-yellow/50 bg-[#fff4c7] text-[#6b4700]"}`}>
              {label === item.slug ? "✓ " : ""}{item.name}
            </button>
          ))}
        </div>
      )}

      {categoryHits.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-black/45">Browse</span>
          {categoryHits.map((item) => (
            <button key={item.slug} type="button" onClick={() => { setQuery(""); setFilter(item.slug); }} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-black/[0.05] px-3 text-xs font-bold hover:bg-black/10">
              <span aria-hidden="true">{categoryDisplay(item.slug).icon}</span> All {item.name}
            </button>
          ))}
        </div>
      )}

      {searching && shops.length > 0 && (
        <section aria-labelledby="search-shops" className="mt-4">
          <h2 id="search-shops" className="text-sm font-black">Food shops</h2>
          <ul className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3 [&::-webkit-scrollbar]:hidden">
            {shops.map((shop) => (
              <li key={shop.id} className="w-64 shrink-0 sm:w-auto">
                <Link href={`/food/${shop.id}`} className="flex h-full items-center gap-3 rounded-2xl border border-black/[0.08] bg-white p-2 transition hover:border-black/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black">
                  <span className="pk-media pk-media-amber relative h-14 w-14 shrink-0 overflow-hidden rounded-xl">
                    {shop.imageUrl ? <Image src={productImageDeliveryUrl(shop.imageUrl)} alt="" fill sizes="56px" className="object-cover" /> : <span aria-hidden="true" className="flex h-full items-center justify-center text-2xl">🍲</span>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-black">{shop.name}</span>
                    <span className="block truncate text-xs text-black/55">{shop.matches.length ? shop.matches.join(" · ") : "Food shop"}</span>
                    <span className={`mt-0.5 block text-[0.6875rem] font-bold ${shop.isOpen ? "text-[#16803c]" : "text-black/45"}`}>{shop.isOpen ? "Open now" : "Closed"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 sm:mt-4">
        <p className="min-h-5 text-[0.8125rem] font-semibold text-black/70 sm:text-sm" aria-live="polite">
          {replacing
            ? "Loading…"
            : searching
              ? `${plural(results.total, "product", "products")} for “${query.trim()}”`
              : selectedCategory
                ? `${plural(results.total, "item", "items")} in ${selectedCategory.name}`
                : results.total
                  ? plural(results.total, "item", "items")
                  : ""}
        </p>
        <div className="flex items-center gap-1.5">
          <label htmlFor="search-sort" className="sr-only">Sort by</label>
          <select
            id="search-sort"
            value={filters.sort}
            onChange={(event) => setFilters((current) => ({ ...current, sort: event.target.value as MarketplaceSort | "" }))}
            className="min-h-9 rounded-full border border-black/10 bg-white pl-3 pr-8 text-[0.8125rem] font-bold outline-none focus-visible:border-black sm:min-h-10 sm:text-sm"
          >
            <option value="">Sort: {defaultSortLabel}</option>
            {MARKETPLACE_SORTS.filter((value) => !(value === "newest" && !searching && !category)).map((value) => <option key={value} value={value}>Sort: {SORT_LABELS[value]}</option>)}
          </select>
          <button
            type="button"
            onClick={() => setFiltersOpen((open) => !open)}
            aria-expanded={filtersOpen}
            aria-controls="search-filters"
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[0.8125rem] font-bold sm:min-h-10 sm:text-sm ${narrowed ? "border-packam-brown bg-packam-brown text-white" : "border-black/10 bg-white hover:border-black/25"}`}
          >
            <Icon name="sliders" className="h-4 w-4" /> Filters{narrowed ? " ·" : ""}{narrowed && <span className="sr-only"> (on)</span>}
          </button>
        </div>
      </div>

      {filtersOpen && (
        <form id="search-filters" onSubmit={applyPrice} className="pk-anim-rise mt-2 rounded-2xl border border-black/10 bg-white p-4">
          <fieldset>
            <legend className="text-sm font-black">Price (₦)</legend>
            <div className="mt-2 flex items-center gap-2">
              <label className="sr-only" htmlFor="price-min">Lowest price</label>
              <input id="price-min" inputMode="numeric" placeholder="Min" value={priceDraft.min} onChange={(event) => setPriceDraft((draft) => ({ ...draft, min: event.target.value.replace(/[^\d]/g, "").slice(0, 8) }))} className="pk-input min-h-10 w-full" />
              <span aria-hidden="true" className="text-black/40">–</span>
              <label className="sr-only" htmlFor="price-max">Highest price</label>
              <input id="price-max" inputMode="numeric" placeholder="Max" value={priceDraft.max} onChange={(event) => setPriceDraft((draft) => ({ ...draft, max: event.target.value.replace(/[^\d]/g, "").slice(0, 8) }))} className="pk-input min-h-10 w-full" />
            </div>
          </fieldset>
          <label className="mt-3 flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-semibold">
            <input type="checkbox" checked={filters.inStock} onChange={(event) => setFilters((current) => ({ ...current, inStock: event.target.checked }))} className="h-5 w-5 accent-[#241600]" />
            Hide sold-out items
          </label>
          <div className="mt-3 flex gap-2">
            <button type="submit" className="pk-btn pk-btn-primary flex-1">Apply price</button>
            {narrowed && <button type="button" onClick={() => { clearFilters(); setFiltersOpen(false); }} className="pk-btn pk-btn-secondary">Reset</button>}
          </div>
        </form>
      )}

      {narrowed && (
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Filters in use">
          {priceText && (
            <button type="button" onClick={() => { setFilters((current) => ({ ...current, min: null, max: null })); setPriceDraft({ min: "", max: "" }); }} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-packam-yellow/30 px-3 text-xs font-bold text-packam-brown hover:bg-packam-yellow/50" aria-label={`Remove price filter ${priceText}`}>
              {priceText} <Icon name="close" className="h-3.5 w-3.5" />
            </button>
          )}
          {filters.inStock && (
            <button type="button" onClick={() => setFilters((current) => ({ ...current, inStock: false }))} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-packam-yellow/30 px-3 text-xs font-bold text-packam-brown hover:bg-packam-yellow/50" aria-label="Show sold-out items too">
              In stock only <Icon name="close" className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {error && (
        <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          <span>{error.message}</span>
          <button type="button" onClick={() => (error.retry === "more" ? void loadMore() : setAttempt((n) => n + 1))} className="pk-btn pk-btn-secondary pk-btn-sm">Try again</button>
        </div>
      )}

      {replacing && products.length === 0 && (
        <div className="pk-product-grid pk-product-grid-wide mt-3" aria-hidden="true">
          {Array.from({ length: 8 }, (_, index) => <MarketCardSkeleton key={index} />)}
        </div>
      )}

      {products.length > 0 && (
        <ul id="search-results" aria-busy={replacing} className={`pk-product-grid pk-product-grid-wide mt-3 transition-opacity ${replacing ? "opacity-60" : ""}`}>
          {products.map((item) => (
            <li key={item.id}>
              <ProductCard id={item.id} name={item.name} price={item.customerPrice} image={item.imageUrl} category={item.category.name} labels={item.labels} hasOptions={item.hasOptions} priceVaries={item.priceVaries} outOfStock={item.outOfStock} />
            </li>
          ))}
        </ul>
      )}

      {products.length > 0 && (results.hasMore || loading === "more") && (
        <div className="mt-5 flex flex-col items-center gap-2 sm:mt-6">
          <button type="button" onClick={() => void loadMore()} disabled={loading !== null} aria-busy={loading === "more"} className="pk-btn pk-btn-secondary w-full sm:w-auto sm:px-8">
            {loading === "more" ? "Loading…" : "Show more"}
          </button>
          <p className="text-xs text-black/50">Showing {products.length} of {results.total}</p>
        </div>
      )}

      {!products.length && !loading && !error && (
        <div className="pk-empty mt-4 px-4 py-8 sm:mt-5 sm:px-5 sm:py-10">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff4c7] text-2xl sm:h-14 sm:w-14" aria-hidden="true">{selectedCategory ? categoryDisplay(selectedCategory.slug).icon : "🔎"}</span>
          <h2 className="mt-3 text-lg font-black sm:mt-4">{narrowed ? "Nothing matches these filters" : searching ? (shops.length ? "No products by that name" : "We no see am") : selectedCategory ? `No ${selectedCategory.name.toLowerCase()} listed yet` : "The shelf dey empty for now"}</h2>
          <p className="pk-muted mt-1 max-w-md text-sm leading-6">
            {narrowed
              ? "Try a wider price range, or show sold-out items too."
              : searching
                ? `We no see “${query.trim()}” on the shelf yet. Request am — we go check campus shops for you.`
                : "Tell us wetin you need and we go check around campus."}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2 sm:mt-5">
            {narrowed
              ? <button type="button" onClick={clearFilters} className="pk-btn pk-btn-primary">Clear filters</button>
              : <Link href={requestUrl} className="pk-btn pk-btn-primary">{searching ? "Custom order this" : "Custom order"}</Link>}
            {(category || searching) && <button type="button" onClick={() => { setQuery(""); setCategory(""); setSub(""); clearFilters(); }} className="pk-btn pk-btn-secondary">Browse everything</button>}
          </div>
        </div>
      )}
    </>
  );
}
