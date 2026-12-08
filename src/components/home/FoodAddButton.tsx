"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useCartExperience } from "../cart/CartExperience";
import { CartConflictDialog } from "../cart/CartConflictDialog";
import { Icon } from "../ui/Icon";

/**
 * Adds one ready-made meal to the food cart straight from a card, through the same endpoint as the shop's menu
 * (/api/food/cart): the server checks the shop is open, the meal is on sale and works out the price with its pack.
 */
export function FoodAddButton({ shopId, productId, name }: { shopId: string; productId: string; name: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const { setSummary } = useCartExperience();
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState<string | null>(null);

  async function add(clearCart = false) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/food/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shopId, line: { kind: "MEAL", productId, quantity: 1 }, ...(clearCart ? { clearCart: true } : {}) }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) { router.push(`/login?callbackUrl=${encodeURIComponent(pathname || "/")}`); return; }
      if (response.status === 409 && data.code === "CART_CONTEXT") { setConflict(typeof data.error === "string" ? data.error : "Your food cart has food from another shop."); return; }
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "We couldn’t add that. Try again.");
      setConflict(null);
      if (data.summary) setSummary(data.summary);
      setAdded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "We couldn’t add that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        onClick={() => void add()}
        disabled={busy}
        aria-busy={busy}
        aria-label={`${added ? "Add another" : "Add"} ${name} to your food cart`}
        className={`flex h-10 min-w-10 items-center justify-center gap-1 rounded-full text-[0.8125rem] font-black transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:cursor-wait disabled:opacity-70 sm:px-3.5 ${
          added ? "bg-packam-brown text-white hover:bg-packam-brown-soft" : "bg-packam-yellow text-packam-brown hover:bg-packam-yellow-dark"
        }`}
      >
        {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" /> : <Icon name={added ? "check" : "plus"} className="h-[1.125rem] w-[1.125rem]" strokeWidth={2.8} />}
        <span className="hidden sm:inline" aria-hidden="true">{busy ? "Adding…" : added ? "Added" : "Add"}</span>
      </button>
      {error && <p role="alert" className="mt-1.5 max-w-40 text-right text-[0.6875rem] font-semibold leading-4 text-red-700">{error}</p>}
      <span role="status" className="sr-only">{added ? "Added to your food cart" : ""}</span>
      {conflict && <CartConflictDialog message={conflict} busy={busy} onClear={() => void add(true)} onClose={() => setConflict(null)} />}
    </div>
  );
}
