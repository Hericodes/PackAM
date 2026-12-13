"use client";

import { useEffect, useState } from "react";
import { CustomOrderComposer } from "../custom-orders/CustomOrderComposer";
import { CustomOrderCard } from "../custom-orders/CustomOrderCard";
import { isActiveCustomOrder, quoteOfView, type CustomOrderView } from "../custom-orders/custom-order-view";
import { customOrderSummary, naira } from "../../lib/custom-orders/custom-order-rules";

/**
 * The custom order page: build a list on one side, follow your custom orders on the other (stacked on phones). A price
 * that is ready to pay is announced at the top so it's never missed.
 */
export function ProductRequestList({ initialProductName = "" }: { initialProductName?: string }) {
  const [orders, setOrders] = useState<CustomOrderView[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [listError, setListError] = useState("");
  const [requoting, setRequoting] = useState("");
  const [fresh, setFresh] = useState("");
  // Countdowns and "sent 5 min ago" stay current.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/product-requests")
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "We couldn’t load your custom orders.");
        if (!cancelled) setOrders(data.requests as CustomOrderView[]);
      })
      .catch((e) => { if (!cancelled) { setLoadError(e instanceof Error ? e.message : "We couldn’t load your custom orders."); setOrders([]); } });
    return () => { cancelled = true; };
  }, []);

  async function askForNewPrice(id: string) {
    setRequoting(id);
    setListError("");
    try {
      const response = await fetch(`/api/product-requests/${id}/requote`, { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "We couldn’t ask for a fresh price.");
      setOrders((current) => current?.map((order) => (order.id === id ? { ...order, status: "CHECKING", quoteNote: null, quoteExpiresAt: null } : order)) ?? current);
    } catch (e) {
      setListError(e instanceof Error ? e.message : "We couldn’t ask for a fresh price.");
    } finally {
      setRequoting("");
    }
  }

  const active = orders?.filter((order) => isActiveCustomOrder(order.status)) ?? [];
  const past = orders?.filter((order) => !isActiveCustomOrder(order.status)) ?? [];
  const payable = active.filter((order) => quoteOfView(order, now).kind === "payable");

  const card = (order: CustomOrderView) => (
    <CustomOrderCard key={order.id} order={order} now={now} highlight={order.id === fresh} requoting={requoting === order.id} onRequote={() => void askForNewPrice(order.id)} />
  );

  return (
    <>
      {payable.length > 0 && (
        <a href={`#custom-order-${payable[0].id}`} className="pk-anim-rise mb-5 flex items-center gap-3 rounded-2xl bg-[#feb80a] p-4 text-black shadow-sm transition hover:bg-[#ffc933]">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black text-xl" aria-hidden="true">💰</span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-black">{payable.length === 1 ? "Your price is ready!" : `${payable.length} prices are ready!`}</span>
            <span className="block truncate text-sm font-semibold text-black/75">
              {customOrderSummary(payable[0].items)} · {(() => { const quote = quoteOfView(payable[0], now); return quote.kind === "none" ? "" : naira(quote.itemsTotal); })()} + delivery
            </span>
          </span>
          <span className="shrink-0 text-sm font-black">Pay →</span>
        </a>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <div className="lg:sticky lg:top-24">
          <CustomOrderComposer initialProductName={initialProductName} onCreated={(order) => { setOrders((current) => [order, ...(current ?? [])]); setFresh(order.id); }} />
        </div>

        <section aria-labelledby="your-custom-orders" className="min-w-0">
          <h2 id="your-custom-orders" className="scroll-mt-24 text-xl font-black">Your custom orders</h2>
          {loadError && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{loadError}</p>}
          {listError && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{listError}</p>}

          {orders === null ? (
            <div className="mt-4 grid gap-3" aria-hidden="true">
              <div className="pk-skeleton h-44 rounded-3xl" />
              <div className="pk-skeleton h-32 rounded-3xl" />
            </div>
          ) : !orders.length ? (
            <div className="mt-4 rounded-3xl border-2 border-dashed border-black/10 p-6 text-center">
              <p className="text-4xl" aria-hidden="true">🔎</p>
              <p className="mt-2 text-base font-black">Nothing here yet</p>
              <p className="mx-auto mt-1 max-w-xs text-sm leading-6 text-black/60">If you no see am for the shop, list it here. We go find am and send you price.</p>
            </div>
          ) : (
            <>
              {active.length > 0 && <div className="mt-4 grid gap-3">{active.map(card)}</div>}
              {past.length > 0 && (
                <>
                  <h3 className="mt-8 text-sm font-black uppercase tracking-wide text-black/45">Past custom orders</h3>
                  <div className="mt-3 grid gap-3">{past.map(card)}</div>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
