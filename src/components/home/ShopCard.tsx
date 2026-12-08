import Image from "next/image";
import Link from "next/link";
import type { HomeShop } from "../../lib/home/home-feed";
import { productImageDeliveryUrl } from "../../lib/cloudinary-url";

/**
 * A campus food shop: photo, name, whether it's open, what it serves (the shop's own menu headings) and how much is
 * on the menu. Only public shop fields; no ratings, because PackAM has none to show.
 */
export function ShopCard({ shop }: { shop: HomeShop }) {
  const serves = shop.sections.slice(0, 3).join(" · ");
  return (
    <Link
      href={`/food/${shop.id}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white transition hover:border-black/[0.18] hover:shadow-[0_14px_30px_-20px_rgba(36,22,0,0.5)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
    >
      <div className="pk-media pk-media-amber relative aspect-[16/10]">
        {shop.imageUrl
          ? <Image src={productImageDeliveryUrl(shop.imageUrl)} alt="" fill sizes="(min-width: 1280px) 220px, (min-width: 1024px) 25vw, (min-width: 768px) 33vw, 160px" className={`object-cover transition duration-300 motion-safe:group-hover:scale-[1.03] ${shop.isOpen ? "" : "opacity-60 grayscale-[35%]"}`} />
          : <span aria-hidden="true" className="flex h-full items-center justify-center text-4xl">🍲</span>}
        <span className={`absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.6875rem] font-black ${shop.isOpen ? "bg-white text-[#16803c]" : "bg-white/90 text-black/60"}`}>
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
          {shop.isOpen ? "Open now" : "Closed"}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-2.5 sm:p-3">
        <p className="truncate text-sm font-black sm:text-[0.9375rem]">{shop.name}</p>
        <p className="mt-0.5 truncate text-xs text-black/55">{serves || shop.description || "Food shop"}</p>
        <p className="mt-auto pt-1.5 text-[0.6875rem] font-semibold text-black/45">{shop.itemCount ? `${shop.itemCount} on the menu` : "Menu coming soon"}</p>
      </div>
    </Link>
  );
}
