import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "../../../../lib/db";
import { AddToCart } from "../../../../components/products/AddToCart";
import { ProductVisual } from "../../../../components/products/ProductVisual";
import { SaveProductButton } from "../../../../components/products/SaveProductButton";
import { VariantPicker } from "../../../../components/products/VariantPicker";
import { priceRange, type ShopOption, type ShopVariant } from "../../../../lib/products/variants";
import { studentCatalogueProductWhere } from "../../../../lib/products/catalogue";
import { readDeliveryTierQuotes } from "../../../../lib/delivery-tier-store";
import { deliveryPriceSummary } from "../../../../lib/delivery-tiers";
import { ShareButton } from "../../../../components/share/ShareButton";
import { productImageDeliveryUrl } from "../../../../lib/cloudinary-url";
import { productCardSelect, toProductCard } from "../../../../lib/products/card";
import { ProductCard } from "../../../../components/student/ProductCard";
import { SectionHeader } from "../../../../components/home/SectionHeader";
import { marketplaceHref } from "../../../../lib/products/marketplace";

/**
 * More from the same category, closest first (same subcategory), then newest. Only buyable products; never the one
 * on screen. A failure only hides the section.
 */
async function relatedProducts(product: { id: string; category: { slug: string }; subcategory: { slug: string; isActive: boolean } | null }) {
  try {
    const rows = await db.product.findMany({
      where: { ...studentCatalogueProductWhere, id: { not: product.id }, category: { ...studentCatalogueProductWhere.category, slug: product.category.slug } },
      select: { ...productCardSelect, subcategory: { select: { slug: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 30,
    });
    const sameSub = product.subcategory?.isActive ? product.subcategory.slug : null;
    return rows
      .map((row, index) => ({ row, index, close: sameSub !== null && row.subcategory?.slug === sameSub ? 0 : 1 }))
      .sort((a, b) => a.close - b.close || a.index - b.index)
      .map(({ row }) => toProductCard(row))
      .filter((card) => !card.outOfStock)
      .slice(0, 10);
  } catch {
    return [];
  }
}

type ProductPageProps = { params: Promise<{ id: string }> };

/** What WhatsApp and social apps show when a product link is shared: its name, price and photo. */
export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { id } = await params;
  const product = await db.product.findFirst({ where: { id, ...studentCatalogueProductWhere }, select: { name: true, customerPrice: true, imageUrl: true, description: true } }).catch(() => null);
  if (!product) return { title: "Product" };
  const description = `₦${product.customerPrice.toLocaleString("en-NG")} on PackAM, delivered to you on OOU campus.${product.description ? ` ${product.description.slice(0, 120)}` : ""}`;
  return {
    title: product.name,
    description,
    openGraph: { title: `${product.name} · PackAM`, description, ...(product.imageUrl ? { images: [{ url: productImageDeliveryUrl(product.imageUrl) }] } : {}) },
  };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { id } = await params;
  const [product, tierQuotes] = await Promise.all([db.product.findFirst({
    where: { id, ...studentCatalogueProductWhere },
    select: {
      id: true,
      name: true,
      description: true,
      imageUrl: true,
      customerPrice: true,
      stockQuantity: true,
      category: { select: { name: true, slug: true } },
      subcategory: { select: { name: true, slug: true, isActive: true } },
      labels: { where: { label: { isActive: true } }, orderBy: [{ label: { sortOrder: "asc" } }, { label: { name: "asc" } }], select: { label: { select: { name: true, slug: true } } } },
      options: { orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true, values: { orderBy: [{ position: "asc" }, { value: "asc" }], select: { id: true, value: true } } } },
      variants: { select: { id: true, price: true, stockQuantity: true, status: true, imageUrl: true, values: { select: { optionValueId: true } } } },
      sources: { where: { vendor: { status: "ACTIVE" } }, select: { availability: true } },
    },
  }), readDeliveryTierQuotes(db)]);
  if (!product) notFound();
  const related = await relatedProducts(product);
  // The cheapest delivery speed on sale right now, and how many there are (the student picks one at checkout).
  const delivery = deliveryPriceSummary(tierQuotes.quotes);

  const confirmedInStock = product.sources.some((source) => source.availability === "AVAILABLE");
  const variants: ShopVariant[] = product.variants.map((variant) => ({ id: variant.id, price: variant.price, stockQuantity: variant.stockQuantity, active: variant.status === "ACTIVE", imageUrl: variant.imageUrl, valueIds: variant.values.map((value) => value.optionValueId) }));
  const options: ShopOption[] = product.options;
  const hasOptions = options.length > 0 && variants.some((variant) => variant.active);
  const range = hasOptions ? priceRange(variants) : null;
  // Simple products: null stock means it isn't tracked.
  const simpleSoldOut = !hasOptions && product.stockQuantity === 0;
  const subcategory = product.subcategory?.isActive ? product.subcategory : null;
  return (
    <main className="min-h-screen pb-16">
      <div className="packam-container pt-5 sm:pt-8">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1 text-sm text-black/65">
            <li><Link href="/search" className="font-semibold hover:text-black hover:underline">Explore</Link></li>
            <li aria-hidden="true">/</li>
            <li><Link href={`/search?category=${product.category.slug}`} className="font-semibold hover:text-black hover:underline">{product.category.name}</Link></li>
            {subcategory && <>
              <li aria-hidden="true">/</li>
              <li><Link href={`/search?category=${product.category.slug}&sub=${subcategory.slug}`} className="font-semibold hover:text-black hover:underline">{subcategory.name}</Link></li>
            </>}
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="truncate font-semibold text-black">{product.name}</li>
          </ol>
        </nav>

        <div className="mt-5 grid gap-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10">
          <div className="pk-card overflow-hidden">
            <ProductVisual name={product.name} imageUrl={product.imageUrl} category={product.category.slug} sizes="(min-width: 1024px) 50vw, 100vw" priority className="aspect-4/3 lg:aspect-square" />
          </div>

          <div className="lg:pt-2">
            <p className="pk-eyebrow">{subcategory ? `${product.category.name} · ${subcategory.name}` : product.category.name}</p>
            <div className="mt-2 flex items-start justify-between gap-3">
              <h1 className="pk-page-title">{product.name}</h1>
              <ShareButton path={`/products/${product.id}`} title={product.name} text={`Check this out on PackAM: ${product.name}, ₦${product.customerPrice.toLocaleString("en-NG")}, delivered on campus 🛵`} className="shrink-0" />
            </div>
            {product.labels.length > 0 && (
              <ul aria-label="Labels" className="mt-2 flex flex-wrap gap-1.5">
                {product.labels.map(({ label }) => (
                  <li key={label.slug}><Link href={`/search?label=${label.slug}`} className="inline-flex min-h-7 items-center rounded-full bg-[#feb80a] px-2.5 text-xs font-black text-black hover:bg-[#ffc933]">{label.name}</Link></li>
                ))}
              </ul>
            )}
            {!hasOptions && <p className="mt-3 text-3xl font-black">₦{product.customerPrice.toLocaleString()}</p>}
            {!hasOptions && product.stockQuantity !== null && (
              <p className={`mt-1 text-sm font-bold ${product.stockQuantity > 0 ? "text-black/65" : "text-red-700"}`}>
                {product.stockQuantity > 0 ? (product.stockQuantity <= 5 ? `Only ${product.stockQuantity} left` : "In stock") : "Sold out"}
              </p>
            )}
            <p className="mt-3">
              {confirmedInStock
                ? <span className="pk-pill pk-pill-success">● Confirmed in stock nearby</span>
                : <span className="pk-pill pk-pill-neutral">Not yet confirmed in stock — your runner checks campus shops</span>}
            </p>
            {product.description && <p className="pk-muted mt-5 max-w-xl text-base leading-7">{product.description}</p>}

            <div className="pk-card mt-6 p-4 sm:p-5">
              {hasOptions
                ? <VariantPicker productId={product.id} options={options} variants={variants} fromPrice={range?.min ?? product.customerPrice} />
                : <AddToCart productId={product.id} blockedReason={simpleSoldOut ? "Sold out" : null} maxQuantity={product.stockQuantity} />}
              <div className="mt-3">
                <SaveProductButton productId={product.id} productName={product.name} variant="full" />
              </div>
            </div>

            <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
              <div className="pk-card p-4">
                <dt className="font-extrabold">Delivery</dt>
                <dd className="pk-muted mt-1 leading-6">{!delivery ? "Added once at checkout." : delivery.options > 1 ? `Choose how fast you need it. Delivery starts from ₦${delivery.fromFee.toLocaleString()}.` : `₦${delivery.fromFee.toLocaleString()} per order, added once at checkout.`}</dd>
              </div>
              <div className="pk-card p-4">
                <dt className="font-extrabold">If the shop price changes</dt>
                <dd className="pk-muted mt-1 leading-6">We ask you before anything changes. You can continue or cancel for a refund.</dd>
              </div>
            </dl>

            <p className="pk-muted mt-5 text-sm leading-6">
              Need a different size, brand or flavour?{" "}
              <Link href={`/product-requests?name=${encodeURIComponent(product.name)}`} className="font-bold text-black underline decoration-[#feb80a] decoration-2 underline-offset-4 hover:decoration-black">
                Ask for a custom order
              </Link>
            </p>
          </div>
        </div>

        {related.length > 0 && (
          <section aria-labelledby="related-products" className="mt-10 sm:mt-14">
            <SectionHeader id="related-products" title={`More in ${product.category.name}`} href={marketplaceHref("", product.category.slug)} />
            <ul className="pk-rail">
              {related.map((item) => (
                <li key={item.id}>
                  <ProductCard id={item.id} name={item.name} price={item.customerPrice} image={item.imageUrl} category={item.category.name} labels={item.labels} hasOptions={item.hasOptions} priceVaries={item.priceVaries} outOfStock={item.outOfStock} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
