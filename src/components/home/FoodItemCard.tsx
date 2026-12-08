import Link from "next/link";
import type { HomeFood } from "../../lib/home/home-feed";
import { CardUnavailable, MarketCard } from "../student/MarketCard";
import { FoodAddButton } from "./FoodAddButton";

const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

/**
 * Food from a campus shop, in the same card as marketplace products. A ready-made meal goes straight into the food
 * cart; a plate base opens the shop to choose soup and extras. Closed shops can't take orders.
 */
export function FoodItemCard({ food }: { food: HomeFood }) {
  const shopHref = `/food/${food.shop.id}`;
  const meal = food.role === "MEAL";
  return (
    <MarketCard
      href={shopHref}
      name={food.name}
      imageUrl={food.imageUrl}
      imageCategory="food-drinks"
      subtitle={food.shop.name}
      price={food.price}
      priceFrom={!meal}
      priceNote={meal && food.packFee > 0 ? `+ ${naira(food.packFee)} pack` : null}
      status={food.shop.isOpen ? { tone: "ok", text: "Shop open" } : { tone: "muted", text: "Shop closed" }}
      dimmed={!food.shop.isOpen}
      action={!food.shop.isOpen ? (
        <CardUnavailable text="Closed" />
      ) : meal ? (
        <FoodAddButton shopId={food.shop.id} productId={food.id} name={food.name} />
      ) : (
        <Link href={shopHref} aria-label={`Build a plate with ${food.name} at ${food.shop.name}`} className="flex h-10 items-center rounded-full bg-packam-brown px-3 text-xs font-black text-white transition hover:bg-packam-brown-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black">
          Build plate
        </Link>
      )}
    />
  );
}
