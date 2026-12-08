"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useCartExperience } from "../cart/CartExperience";
import { Icon } from "../ui/Icon";
import { CartConflictDialog } from "../cart/CartConflictDialog";

type AddToCartProps = {
  productId: string;
  /** For the compact button's label ("Add Bottled Water to cart"). */
  productName?: string;
  compact?: boolean;
  /** The chosen variant of a product with options. */
  variantId?: string | null;
  /** Why it can't be added yet (e.g. "Choose a size"); the button is disabled and shows this. */
  blockedReason?: string | null;
  /** Tracked stock: the quantity picker stops here. */
  maxQuantity?: number | null;
};

export function AddToCart({ productId, productName, compact = false, variantId = null, blockedReason = null, maxQuantity = null }: AddToCartProps) {
  const limit = Math.max(1, Math.min(99, maxQuantity ?? 99));
  const router = useRouter();
  const { adjust, setSummary } = useCartExperience();
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [added, setAdded] = useState(false);
  // Food is in the cart: the student chooses to finish that order or clear the cart.
  const [conflict, setConflict] = useState<string | null>(null);

  async function handleAddToCart(clearCart = false) {
    setLoading(true);
    setError("");
    setAdded(false);
    adjust(quantity);
    try {
      const response = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, quantity: Math.min(quantity, limit), ...(variantId ? { variantId } : {}), ...(clearCart ? { clearCart: true } : {}) }),
      });
      const data = await response.json();
      if (response.status === 401) {
        adjust(-quantity);
        router.push(`/login?callbackUrl=${encodeURIComponent(`/products/${productId}`)}`);
        return;
      }
      if (response.status === 409 && data.code === "CART_CONTEXT") {
        adjust(-quantity);
        setConflict(typeof data.error === "string" ? data.error : "Your cart has another order.");
        return;
      }
      setConflict(null);
      if (!response.ok) throw new Error(data.error || "Unable to add this item.");
      if (typeof data.summary?.count !== "number" || typeof data.summary?.subtotal !== "number") throw new Error("Unable to update your checkout total.");
      setSummary(data.summary);
      setAdded(true);
    } catch (err) {
      adjust(-quantity);
      setError(err instanceof Error ? err.message : "Unable to add this item. Try again.");
    } finally {
      setLoading(false);
    }
  }

  if (compact) {
    // A 40px round "+" on phones; from sm up it also says "Add". Yellow: the one action on every card.
    const label = loading ? "Adding…" : added ? "Added" : "Add";
    return <div className="flex flex-col items-end">
      <button
        type="button"
        onClick={() => void handleAddToCart()}
        disabled={loading}
        aria-busy={loading}
        aria-label={productName ? `${added ? "Add another" : "Add"} ${productName} to cart` : added ? "Add another to cart" : "Add to cart"}
        className={`flex h-10 min-w-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full text-[0.8125rem] font-black transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:cursor-wait disabled:opacity-70 sm:px-3.5 ${
          added ? "bg-packam-brown text-white hover:bg-packam-brown-soft" : "bg-packam-yellow text-packam-brown hover:bg-packam-yellow-dark"
        }`}
      >
        {loading ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" />
        ) : (
          <Icon name={added ? "check" : "plus"} className="h-[1.125rem] w-[1.125rem]" strokeWidth={2.8} />
        )}
        <span className="hidden sm:inline" aria-hidden="true">{label}</span>
      </button>
      {error && <p role="alert" className="mt-1.5 max-w-40 text-right text-[0.6875rem] font-semibold leading-4 text-red-700">{error}</p>}
      <span role="status" className="sr-only">{added ? "Added to cart" : ""}</span>
      {conflict && <CartConflictDialog message={conflict} busy={loading} onClear={() => void handleAddToCart(true)} onClose={() => setConflict(null)} />}
    </div>;
  }

  return <div>
    <div className="flex flex-col gap-2 md:flex-row md:gap-3">
      <div className="flex h-12 w-full items-center justify-between rounded-full border border-black/10 bg-white md:w-auto md:justify-normal">
        <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} disabled={loading || quantity === 1} aria-label="Decrease quantity" className="h-12 w-12 rounded-l-full text-lg font-black transition hover:bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-black disabled:opacity-30 md:w-12">−</button>
        <span className="w-8 text-center text-sm font-black">{quantity}</span>
        <button type="button" onClick={() => setQuantity((value) => Math.min(limit, value + 1))} disabled={loading || quantity >= limit || Boolean(blockedReason)} aria-label="Increase quantity" className="h-12 w-12 rounded-r-full text-lg font-black transition hover:bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-black disabled:opacity-30 md:w-12">+</button>
      </div>
      <button type="button" onClick={() => void handleAddToCart()} disabled={loading || Boolean(blockedReason)} className="min-h-12 min-w-0 flex-1 rounded-full bg-packam-yellow px-4 text-sm font-black text-packam-brown transition hover:bg-packam-yellow-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:cursor-not-allowed disabled:opacity-50 md:px-6">
        {loading ? "Adding…" : blockedReason ?? "Add to cart"}
      </button>
    </div>
    {added && (
      <p role="status" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#e9f8ee] px-3 py-2 text-sm font-bold text-[#0f5f2c]">
        <span>Added to cart ✓ E don enter.</span>
        <Link href="/cart" className="inline-flex min-h-9 items-center rounded-full bg-white px-3 text-sm font-black text-black ring-1 ring-black/10 hover:ring-black/25">View cart</Link>
      </p>
    )}
    {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
    {conflict && <CartConflictDialog message={conflict} busy={loading} onClear={() => void handleAddToCart(true)} onClose={() => setConflict(null)} />}
  </div>;
}
