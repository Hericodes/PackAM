import Link from "next/link";
import { AddToCart } from "../products/AddToCart";
import { SaveProductButton } from "../products/SaveProductButton";
import { Icon } from "../ui/Icon";
import { CardUnavailable, MarketCard, MarketCardSkeleton } from "./MarketCard";

type ProductCardProps = {
  id: string; name: string; price: number; image?: string | null; category?: string;
  /** Badges the admin assigned, e.g. Popular. */
  labels?: string[];
  /** Comes in options: chosen on the product page instead of added from the card. */
  hasOptions?: boolean;
  /** Options cost different amounts, so the price reads "From". */
  priceVaries?: boolean;
  outOfStock?: boolean;
};

/**
 * A marketplace product. Its campus sources are internal (vendors' names, phones and prices never reach students),
 * so the line above the name is the category; "Available" means a runner can get it for you now.
 */
export function ProductCard({ id, name, price, image, category, labels = [], hasOptions = false, priceVaries = false, outOfStock = false }: ProductCardProps) {
  const href = `/products/${id}`;
  return (
    <MarketCard
      href={href}
      name={name}
      imageUrl={image}
      imageCategory={category}
      subtitle={category}
      labels={labels}
      price={price}
      priceFrom={priceVaries}
      status={outOfStock ? { tone: "muted", text: "Sold out" } : { tone: "ok", text: "Available" }}
      dimmed={outOfStock}
      corner={<SaveProductButton productId={id} productName={name} />}
      action={outOfStock ? (
        <CardUnavailable text="Sold out" />
      ) : hasOptions ? (
        <Link href={href} aria-label={`Choose options for ${name}`} className="flex h-10 items-center gap-1 rounded-full bg-packam-brown px-3 text-xs font-black text-white transition hover:bg-packam-brown-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black">
          Options <Icon name="chevronRight" className="h-4 w-4" strokeWidth={2.6} />
        </Link>
      ) : (
        <AddToCart productId={id} productName={name} compact />
      )}
    />
  );
}

export const ProductCardSkeleton = MarketCardSkeleton;
