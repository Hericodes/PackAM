import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { StudentNavbar } from "../components/student/StudentNavbar";
import { ProductCard } from "../components/student/ProductCard";
import { Icon, type IconName } from "../components/ui/Icon";
import { HomeSearchBar } from "../components/home/HomeSearchBar";
import { HeroBanner } from "../components/home/HeroBanner";
import { CategoryGrid } from "../components/home/CategoryGrid";
import { SectionHeader } from "../components/home/SectionHeader";
import { FoodItemCard } from "../components/home/FoodItemCard";
import { ShopCard } from "../components/home/ShopCard";
import { CustomOrderPromo } from "../components/home/CustomOrderPromo";
import { ACCOUNT_DELETED_COOKIE } from "../lib/account/deletion-policy";
import { readHomeFeed, type HomeFeed, type HomeItem } from "../lib/home/home-feed";
import { marketplaceHref } from "../lib/products/marketplace";
import type { ProductCardData } from "../lib/products/card";
import { orderingHoursFromEnv, orderingHoursLabel, preordersEnabled } from "../lib/ordering-hours";

// The home page's canonical address is the www domain, whichever host served it (metadataBase in the root layout).
export const metadata: Metadata = { alternates: { canonical: "/" } };

const PROMISES: Array<{ icon: IconName; title: string; body: string }> = [
  { icon: "shop", title: "Pick", body: "Food from a campus shop, things from the store, or a document to print." },
  { icon: "card", title: "Pay", body: "See the full total, delivery included, before you pay." },
  { icon: "truck", title: "Relax", body: "A runner brings it to you anywhere on OOU main campus, during delivery hours." },
];

function productCard(product: ProductCardData) {
  return <ProductCard id={product.id} name={product.name} price={product.customerPrice} image={product.imageUrl} category={product.category.name} labels={product.labels} hasOptions={product.hasOptions} priceVaries={product.priceVaries} outOfStock={product.outOfStock} />;
}

const itemKey = (item: HomeItem) => (item.kind === "product" ? item.product.id : item.food.id);

/** Up to three real product photos for the banner: popular first, then the newest. */
function bannerPhotos(feed: HomeFeed) {
  const candidates = [
    ...feed.popular.items.map((item) => (item.kind === "product" ? { url: item.product.imageUrl, name: item.product.name } : { url: item.food.imageUrl, name: item.food.name })),
    ...feed.newest.map((product) => ({ url: product.imageUrl, name: product.name })),
    ...feed.categoryRows.flatMap((row) => row.items.map((product) => ({ url: product.imageUrl, name: product.name }))),
  ];
  const photos: Array<{ url: string; name: string }> = [];
  for (const candidate of candidates) {
    if (candidate.url && !photos.some((photo) => photo.url === candidate.url)) photos.push({ url: candidate.url, name: candidate.name });
    if (photos.length === 3) break;
  }
  return photos;
}

type HomePageProps = { searchParams: Promise<{ accountDeleted?: string }> };

/**
 * The marketplace front page: search, the banner, categories, then real products and shops. Every section comes
 * from the database (lib/home/home-feed.ts) and is left out when there's too little to show; nothing is made up.
 */
export default async function HomePage({ searchParams }: HomePageProps) {
  // Where a deleted account lands after signing out (Settings → Delete account). Only the browser that just deleted
  // has the cookie, so the query alone shows nothing.
  const [params, cookieStore, feed] = await Promise.all([searchParams, cookies(), readHomeFeed()]);
  const accountDeleted = params.accountDeleted === "1" && cookieStore.get(ACCOUNT_DELETED_COOKIE)?.value === "1";
  const hours = orderingHoursLabel(orderingHoursFromEnv());
  const nothingYet = feed.catalogueSize === 0 && feed.shops.length === 0;

  return (
    <>
      <StudentNavbar />
      <main className="packam-container pb-10 pt-3 text-black sm:pt-6">
        {accountDeleted && (
          <p role="status" className="mb-4 rounded-2xl bg-[#e9f8ee] px-4 py-3 text-center text-sm font-semibold leading-6 text-[#0f5f2c]">
            Your PackAM account has been deleted. Thanks for using PackAM.
          </p>
        )}

        <HomeSearchBar />

        <div className="mt-4 sm:mt-5">
          <HeroBanner photos={bannerPhotos(feed)} />
        </div>

        <section aria-labelledby="home-categories" className="mt-6 sm:mt-8">
          <SectionHeader id="home-categories" title="Shop by category" href="/search" linkLabel="Explore" />
          <CategoryGrid categories={feed.categories} hasFood={feed.shops.length > 0} />
        </section>

        {!nothingYet && <CustomOrderPromo />}

        {feed.popular.items.length > 0 && (
          <section aria-labelledby="home-popular" className="mt-8 sm:mt-10">
            <SectionHeader
              id="home-popular"
              title="Popular around campus"
              subtitle={feed.popular.fromSales ? "See what other students are buying." : "Student favourites, picked by the PackAM team."}
              href="/search"
            />
            <ul className="pk-product-grid pk-product-grid-wide pk-home-grid">
              {feed.popular.items.map((item) => (
                <li key={itemKey(item)}>{item.kind === "product" ? productCard(item.product) : <FoodItemCard food={item.food} />}</li>
              ))}
            </ul>
          </section>
        )}

        {feed.shops.length > 0 && (
          <section aria-labelledby="home-shops" className="mt-8 sm:mt-10">
            <SectionHeader
              id="home-shops"
              title="Shops around campus"
              subtitle={feed.openShops ? `${feed.openShops} ${feed.openShops === 1 ? "shop is" : "shops are"} open now.` : "No shop is open right now. Have a look at their menus."}
              href="/food"
            />
            <ul className="pk-rail">
              {feed.shops.map((shop) => <li key={shop.id}><ShopCard shop={shop} /></li>)}
            </ul>
          </section>
        )}

        {feed.newest.length > 0 && (
          <section aria-labelledby="home-newest" className="mt-8 sm:mt-10">
            <SectionHeader id="home-newest" title="Recently added" subtitle="New on the PackAM shelf." href="/search" />
            <ul className="pk-product-grid pk-product-grid-wide pk-home-grid">
              {feed.newest.map((product) => <li key={product.id}>{productCard(product)}</li>)}
            </ul>
          </section>
        )}

        {feed.categoryRows.map((row) => (
          <section key={row.slug} aria-labelledby={`home-row-${row.slug}`} className="mt-8 sm:mt-10">
            <SectionHeader id={`home-row-${row.slug}`} title={row.name} href={marketplaceHref("", row.slug)} />
            <ul className="pk-rail">
              {row.items.map((product) => <li key={product.id}>{productCard(product)}</li>)}
            </ul>
          </section>
        ))}

        {nothingYet && (
          <div className="pk-empty mt-8 px-4 py-10">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff4c7] text-2xl" aria-hidden="true">🛍️</span>
            <h2 className="mt-3 text-lg font-black">The shelf is filling up</h2>
            <p className="pk-muted mt-1 max-w-md text-sm leading-6">Products and food shops show up here as soon as they’re on PackAM. Need something now? Tell us and we’ll find it and send you a price.</p>
            <Link href="/product-requests" className="pk-btn pk-btn-primary mt-4">Custom order</Link>
          </div>
        )}

        <section aria-labelledby="home-how" className="mt-10 rounded-3xl border border-black/[0.07] bg-white p-4 sm:mt-12 sm:p-6">
          <h2 id="home-how" className="text-base font-black sm:text-lg">How PackAM works</h2>
          <ol className="mt-3 grid gap-3 sm:grid-cols-3 sm:gap-4">
            {PROMISES.map((step, index) => (
              <li key={step.title} className="flex items-start gap-3">
                <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-packam-yellow/20 text-packam-brown">
                  <Icon name={step.icon} className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-black"><span className="text-black/40">{index + 1}.</span> {step.title}</p>
                  <p className="mt-0.5 text-sm leading-5 text-black/60">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 border-t border-black/[0.06] pt-3 text-xs font-semibold text-black/55">{preordersEnabled() ? `We deliver ${hours}. Pre-order shop items and printing any time; food is taken during delivery hours.` : `We take orders ${hours}.`} Need something? WE PackAM.</p>
        </section>
      </main>
    </>
  );
}
