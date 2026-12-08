import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "../../../lib/auth-guard";
import { db } from "../../../lib/db";
import { priceCart, type PricedCart } from "../../../lib/cart-pricing";
import { CHECKOUT_PATH, type CartSection } from "../../../lib/food/cart-context";
import { readDeliveryTierQuotes } from "../../../lib/delivery-tier-store";
import { deliveryPriceSummary } from "../../../lib/delivery-tiers";
import { describeDetails } from "../../../lib/food/plate";
import { describeOptions } from "../../../lib/products/variants";
import { CartLines, type CartLineView } from "../../../components/cart/CartLines";
import { Icon } from "../../../components/ui/Icon";

export const metadata: Metadata = { title: "Your cart" };

const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;
const itemCount = (count: number) => `${count} ${count === 1 ? "item" : "items"}`;

/** The lines as checkout names them: a plate is "Plate" with its contents; a meal's pack is part of its price. */
function linesFor(cart: PricedCart): CartLineView[] {
  return cart.lines.map((line) => {
    const plate = line.details?.kind === "PLATE" ? describeDetails(line.details) : null;
    const options = line.details?.kind === "VARIANT" ? describeOptions(line.details.options) : null;
    return {
      id: line.cartItemId,
      name: plate ? "Plate" : line.details?.kind === "MEAL" && line.details.pack ? `${line.name} + takeaway pack` : line.name,
      detail: plate ?? options,
      href: cart.section === "food" && cart.shop ? `/food/${cart.shop.id}` : `/products/${line.productId}`,
      imageUrl: line.imageUrl,
      category: line.category,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      problem: line.problem,
    };
  });
}

function CartSectionCard({ cart, delivery }: { cart: PricedCart; delivery: { fromFee: number; options: number } | null }) {
  const food = cart.section === "food";
  const shopName = cart.shop?.name ?? (cart.context.kind === "food" ? cart.context.shopName : null);
  const blocked = cart.problems.length > 0;
  const headingId = `cart-${cart.section}`;
  return (
    <section aria-labelledby={headingId} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="rounded-3xl border border-black/[0.08] bg-white p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-3 border-b border-black/[0.06] pb-3">
          <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-xl bg-packam-yellow/20 text-xl">{food ? "🍲" : "🛒"}</span>
          <div className="min-w-0">
            <h2 id={headingId} className="text-base font-black sm:text-lg">{food ? (shopName ? `Food from ${shopName}` : "Food") : "Shop items"}</h2>
            <p className="text-xs text-black/55 sm:text-sm">{itemCount(cart.count)} · {food ? "one food order, from one shop" : "delivered together as one order"}</p>
          </div>
        </div>
        <CartLines lines={linesFor(cart)} food={food} />
      </div>

      <aside aria-label={`${food ? "Food" : "Shop"} order summary`} className="rounded-3xl border border-black/[0.08] bg-white p-4 sm:p-5 lg:sticky lg:top-24">
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-3"><dt className="text-black/60">Items ({cart.count})</dt><dd className="font-bold">{naira(cart.subtotal)}</dd></div>
          <div className="flex justify-between gap-3">
            <dt className="text-black/60">Delivery</dt>
            <dd className="text-right font-bold">{delivery ? `${delivery.options > 1 ? "from " : ""}${naira(delivery.fromFee)}` : "At checkout"}</dd>
          </div>
          <div className="flex justify-between gap-3"><dt className="text-black/60">Discounts</dt><dd className="text-right text-black/60">Promo code &amp; cashback at checkout</dd></div>
          <div className="flex items-baseline justify-between gap-3 border-t border-black/10 pt-3">
            <dt className="font-black">{delivery && delivery.options > 1 ? "Total from" : "Total"}</dt>
            <dd className="text-xl font-black">{naira(cart.subtotal + (delivery?.fromFee ?? 0))}</dd>
          </div>
        </dl>
        {delivery && delivery.options > 1 && <p className="mt-2 text-xs leading-5 text-black/55">You choose how fast at checkout; faster delivery costs a little more. You see the exact total before paying.</p>}
        {blocked && (
          <ul role="alert" className="mt-3 space-y-1 rounded-xl bg-[#ffe9e7] px-3 py-2 text-xs font-semibold leading-5 text-[#7a1a14]">
            {cart.problems.map((problem) => <li key={problem}>{problem}</li>)}
          </ul>
        )}
        {blocked
          ? <p className="mt-3 text-xs font-semibold text-black/60">Fix the items above to check out.</p>
          : (
            <Link href={CHECKOUT_PATH[cart.section]} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-packam-yellow px-5 text-[0.9375rem] font-black text-packam-brown transition hover:bg-packam-yellow-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black">
              {food ? "Check out food" : "Check out"} <Icon name="arrowRight" className="h-4 w-4" strokeWidth={2.4} />
            </Link>
          )}
        <Link href={food ? (cart.shop ? `/food/${cart.shop.id}` : "/food") : "/search"} className="mt-2 flex min-h-11 items-center justify-center text-sm font-bold text-black/60 hover:text-black">
          {food ? "Add more food" : "Keep shopping"}
        </Link>
      </aside>
    </section>
  );
}

/**
 * The cart: every line in both carts (Order Stuff and food, which are separate orders with their own checkout), with
 * quantities to change, then each cart's checkout. All prices come from the server (priceCart), never the browser;
 * delivery speed, promo codes and cashback are chosen at checkout, which prices everything again.
 */
export default async function CartPage() {
  const session = await requireRole("STUDENT", "/cart");
  const [stuff, food, quotes] = await Promise.all([
    priceCart(db, session.user.id, "stuff"),
    priceCart(db, session.user.id, "food"),
    readDeliveryTierQuotes(db),
  ]);
  const delivery = deliveryPriceSummary(quotes.quotes);
  const carts = ([stuff, food] satisfies PricedCart[]).filter((cart) => cart.lines.length > 0);
  const total = carts.reduce((sum, cart) => sum + cart.count, 0);
  const sections: CartSection[] = carts.map((cart) => cart.section);

  return (
    <main className="min-h-screen pb-16">
      <div className="packam-container pt-5 sm:pt-8">
        <h1 className="text-[1.5rem] font-black leading-tight tracking-[-0.02em] sm:text-[2rem]">Your cart</h1>
        <p className="mt-1 text-sm text-black/60">
          {total ? (sections.length > 1 ? `${itemCount(total)}. Food and shop items are separate orders, each with its own checkout.` : itemCount(total)) : "Nothing in your cart yet."}
        </p>

        {carts.length ? (
          <div className="mt-5 grid gap-6 sm:mt-6">
            {carts.map((cart) => <CartSectionCard key={cart.section} cart={cart} delivery={delivery} />)}
          </div>
        ) : (
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <Link href="/food" className="rounded-3xl bg-packam-brown p-5 text-white transition hover:bg-packam-brown-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"><span aria-hidden="true" className="text-3xl">🍛</span><span className="mt-3 block font-black">Order food</span><span className="mt-1 block text-sm text-white/70">From campus food shops</span></Link>
            <Link href="/search" className="rounded-3xl border border-black/10 bg-white p-5 transition hover:border-black/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"><span aria-hidden="true" className="text-3xl">🛒</span><span className="mt-3 block font-black">Explore the shop</span><span className="mt-1 block text-sm text-black/60">Provisions, stationery and more</span></Link>
            <Link href="/printing" className="rounded-3xl border border-black/10 bg-white p-5 transition hover:border-black/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"><span aria-hidden="true" className="text-3xl">🖨️</span><span className="mt-3 block font-black">Print</span><span className="mt-1 block text-sm text-black/60">Upload, pay, and we deliver</span></Link>
          </div>
        )}

        <p className="mt-6 text-sm text-black/55">Printing has its own checkout: <Link href="/printing" className="font-bold text-black underline underline-offset-4">go to Printing</Link>.</p>
      </div>
    </main>
  );
}
