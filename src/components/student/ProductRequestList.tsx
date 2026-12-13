"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { looksLikeFood } from "../../lib/food/food-intent";
import { customOrderStatusCopy, naira, quoteState } from "../../lib/custom-orders/custom-order-rules";

type ProductRequest = {
  id: string; requestedName: string; quantity: number; variant: string | null; description: string | null; status: string; createdAt: string;
  quotedUnitPrice?: number | null; quoteNote?: string | null; quoteExpiresAt?: string | null; orderId?: string | null;
  product: { id: string; name: string; status?: string } | null;
};

const quoteOf = (item: ProductRequest) => quoteState({ status: item.status, quantity: item.quantity, quotedUnitPrice: item.quotedUnitPrice ?? null, quoteExpiresAt: item.quoteExpiresAt ? new Date(item.quoteExpiresAt) : null });
const expiryLabel = (date: Date) => date.toLocaleString("en-NG", { timeZone: "Africa/Lagos", weekday: "short", hour: "numeric", minute: "2-digit" });

export function ProductRequestList({ initialProductName = "" }: { initialProductName?: string }) {
  const [requests, setRequests] = useState<ProductRequest[]>([]);
  const [productName, setProductName] = useState(initialProductName); const [quantity, setQuantity] = useState(1); const [variant, setVariant] = useState(""); const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [success, setSuccess] = useState("");
  const [requoting, setRequoting] = useState(""); const [listError, setListError] = useState("");
  async function askForNewPrice(id: string) {
    setRequoting(id); setListError("");
    try {
      const response = await fetch(`/api/product-requests/${id}/requote`, { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "We couldn’t ask for a new price.");
      setRequests((current) => current.map((item) => item.id === id ? { ...item, status: "CHECKING", quotedUnitPrice: null, quoteNote: null, quoteExpiresAt: null } : item));
    } catch (e) { setListError(e instanceof Error ? e.message : "We couldn’t ask for a new price."); } finally { setRequoting(""); }
  }
  // Food isn't requested: it's ordered from a campus food shop. A food-sounding request points there first; the
  // student can still send it when it isn't cooked food.
  const [notFood, setNotFood] = useState(false);
  const foodPrompt = useRef<HTMLDivElement>(null);
  const showFoodPrompt = !notFood && looksLikeFood(productName, variant, note);
  useEffect(() => { const timer = window.setTimeout(() => { void fetch("/api/product-requests").then(async (r) => { const data = await r.json(); if (!r.ok) throw new Error(data.error); setRequests(data.requests); }).catch((e) => setError(e.message || "Unable to load requests.")); }, 0); return () => window.clearTimeout(timer); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (showFoodPrompt) {
      setError("This looks like food. Order it from a food shop, or tap “It’s not food” to send your request.");
      foodPrompt.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      foodPrompt.current?.focus();
      return;
    }
    setBusy(true); setError(""); setSuccess("");
    try {
      const response = await fetch("/api/product-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productName, quantity, variant, note }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "We couldn’t send that request.");
      setRequests((current) => [{ ...data.request, quantity, variant: variant || null, description: note || null, product: null }, ...current]);
      setProductName(""); setQuantity(1); setVariant(""); setNote(""); setNotFood(false); setSuccess("Got it. We’ll find it and send you a price 👀");
    } catch (e) { setError(e instanceof Error ? e.message : "We couldn’t send that request."); } finally { setBusy(false); }
  }
  return (
    <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <form
        onSubmit={submit}
        className="h-fit rounded-2xl border border-black/5 bg-white p-4 shadow-sm sm:rounded-3xl sm:p-7"
      >
        <h2 className="text-xl font-black">What should we get for you?</h2>
        <p className="mt-1 text-sm leading-6 text-black/65">
          Describe one item. We find it, send you the price, and you pay here. Delivery is added when you pay.
        </p>
        <label className="mt-5 block text-sm font-bold">
          Product name
          <input
            required
            maxLength={120}
            value={productName}
            onChange={(event) => setProductName(event.target.value)}
            placeholder="Scientific Calculator"
            className="mt-1 min-h-12 w-full rounded-xl border border-black/15 bg-white px-3 text-base font-normal outline-none transition placeholder:text-black/60 focus-visible:border-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
          />
        </label>
        {showFoodPrompt && (
          <div ref={foodPrompt} tabIndex={-1} role="status" className="pk-anim-rise mt-3 rounded-2xl bg-[#1f1300] p-4 text-white outline-none focus-visible:ring-2 focus-visible:ring-[#feb80a]">
            <p className="text-base font-black">🍲 Looks like food!</p>
            <p className="mt-1 text-sm leading-6 text-white/80">No need to request it. Order it straight from a campus food shop: pick a shop, choose your food and pay. PackAM brings it to you.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/food" className="inline-flex min-h-11 items-center rounded-full bg-[#feb80a] px-5 text-sm font-black text-black transition hover:bg-[#ffc933] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">Order food now →</Link>
              <button type="button" onClick={() => { setNotFood(true); setError(""); }} className="inline-flex min-h-11 items-center rounded-full border border-white/30 px-4 text-sm font-bold text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">It’s not food</button>
            </div>
          </div>
        )}
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="min-w-0 text-sm font-bold">
            Quantity
            <input
              required
              type="number"
              min={1}
              max={99}
              value={quantity}
              onChange={(event) => setQuantity(Number(event.target.value))}
              className="mt-1 min-h-12 w-full rounded-xl border border-black/15 bg-white px-3 text-base font-normal outline-none transition focus-visible:border-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
            />
          </label>
          <label className="min-w-0 text-sm font-bold">
            Variant (optional)
            <input
              maxLength={120}
              value={variant}
              onChange={(event) => setVariant(event.target.value)}
              placeholder="Casio FX-991ES Plus"
              className="mt-1 min-h-12 w-full rounded-xl border border-black/15 bg-white px-3 text-base font-normal outline-none transition placeholder:text-black/60 focus-visible:border-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
            />
          </label>
        </div>
        <label className="mt-3 block text-sm font-bold">
          Additional note (optional)
          <textarea
            maxLength={500}
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Any shop around campus is fine."
            className="mt-1 min-h-24 w-full rounded-xl border border-black/15 bg-white px-3 py-3 text-base font-normal outline-none transition placeholder:text-black/60 focus-visible:border-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
          />
        </label>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        {success && <p role="status" className="mt-3 text-sm font-bold text-green-800">{success}</p>}
        <button
          type="submit"
          disabled={busy}
          className="mt-4 min-h-12 w-full rounded-xl bg-black px-6 text-base font-black text-white transition hover:bg-black/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          {busy ? "Sending…" : "Send custom order"}
        </button>
      </form>

      <section aria-labelledby="your-product-requests">
        <h2 id="your-product-requests" className="text-xl font-black">Your custom orders</h2>
        {listError && <p role="alert" className="mt-2 text-sm text-red-700">{listError}</p>}
        {requests.length ? (
          <div className="mt-3 space-y-3">
            {requests.map((item) => {
              const quote = quoteOf(item);
              return (
              <article key={item.id} className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <strong className="break-words text-base">{item.requestedName} × {item.quantity}</strong>
                  <span className="w-fit rounded-full bg-[#fff4c7] px-3 py-1 text-sm font-bold text-black/80">
                    {customOrderStatusCopy(item.status, quote) || item.status}
                  </span>
                </div>
                {item.variant && <p className="mt-2 break-words text-sm text-black/65">{item.variant}</p>}
                {item.description && <p className="mt-1 break-words text-sm leading-6 text-black/65">{item.description}</p>}
                {quote.kind !== "none" && (
                  <div className={`mt-3 rounded-xl p-3 ${quote.kind === "payable" ? "bg-[#fff8df]" : "bg-black/[0.04]"}`}>
                    <p className="text-sm font-black">
                      {naira(quote.itemsTotal)}{item.quantity > 1 ? <span className="font-semibold text-black/60"> ({naira(quote.unitPrice)} each)</span> : null} <span className="font-semibold text-black/60">+ delivery</span>
                    </p>
                    {item.quoteNote && <p className="mt-1 break-words text-sm leading-6 text-black/70">{item.quoteNote}</p>}
                    {quote.kind === "payable" ? (
                      <>
                        <p className="mt-1 text-xs text-black/60">Pay by {expiryLabel(quote.expiresAt)}. After that we check the price again.</p>
                        <a href={`/product-requests/${item.id}/pay`} className="pk-btn pk-btn-primary mt-3 w-full sm:w-auto">Choose delivery and pay</a>
                      </>
                    ) : (
                      <button type="button" onClick={() => void askForNewPrice(item.id)} disabled={requoting === item.id} className="pk-btn pk-btn-secondary mt-3 w-full sm:w-auto">{requoting === item.id ? "Asking…" : "Ask for a new price"}</button>
                    )}
                  </div>
                )}
                {item.status === "ORDERED" && item.orderId && (
                  <a href={`/orders/${item.orderId}`} className="mt-2 inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-2">Track your order →</a>
                )}
                {item.status === "AVAILABLE" && item.product && (
                  <a
                    href={`/products/${item.product.id}`}
                    className="mt-2 inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
                  >
                    View {item.product.name} →
                  </a>
                )}
                <p className="mt-2 text-xs text-black/60">{new Date(item.createdAt).toLocaleDateString()}</p>
              </article>
              );
            })}
          </div>
        ) : (
          <p className="mt-3 rounded-2xl bg-white p-5 text-sm leading-6 text-black/65">
            No custom orders yet. If you no see am in the shop, tell us above and we go find am.
          </p>
        )}
      </section>
    </div>
  );
}
