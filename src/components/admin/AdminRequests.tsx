"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MAX_QUOTE_UNIT_PRICE, QUOTE_NOTE_MAX, canQuote, naira, quoteState } from "../../lib/custom-orders/custom-order-rules";

type Item = {
  id: string; requestedName: string; quantity: number; variant: string | null; description: string | null; status: string; createdAt: Date;
  quotedUnitPrice: number | null; quoteNote: string | null; quoteExpiresAt: Date | null; orderId: string | null;
  user: { firstName: string | null; lastName: string | null; email: string };
  product: { id: string; name: string; status: string } | null;
};
type Product = { id: string; name: string };
type QuoteDraft = { price: string; note: string };

const STATUS_LABEL: Record<string, string> = { PENDING: "New", CHECKING: "Checking", QUOTED: "Price sent", ORDERED: "Paid", AVAILABLE: "In marketplace", UNAVAILABLE: "Couldn’t find", CANCELLED: "Cancelled" };

export function AdminRequests({ requests, products }: { requests: Item[]; products: Product[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, QuoteDraft>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function send(id: string, body: Record<string, unknown>) {
    setBusy(id); setError("");
    try {
      const response = await fetch(`/api/admin/product-requests/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to update request.");
      setDrafts((current) => { const next = { ...current }; delete next[id]; return next; });
      router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update request."); } finally { setBusy(""); }
  }

  const update = (id: string, status: string) => send(id, { status, ...(status === "AVAILABLE" ? { productId: selected[id] } : {}) });
  const draftFor = (item: Item): QuoteDraft => drafts[item.id] ?? { price: item.quotedUnitPrice ? String(item.quotedUnitPrice) : "", note: item.quoteNote ?? "" };
  const setDraft = (id: string, draft: QuoteDraft) => setDrafts((current) => ({ ...current, [id]: draft }));

  return (
    <>
      <p className="mt-2 text-sm text-black/55">Latest 100 · send a price per item and the student can pay for 24 hours (delivery is added at payment). Students are notified of every change.</p>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="mt-5 grid gap-3">
        {requests.map((item) => {
          const quote = quoteState({ ...item, quoteExpiresAt: item.quoteExpiresAt ? new Date(item.quoteExpiresAt) : null });
          const draft = draftFor(item);
          const price = Number(draft.price);
          const priceValid = Number.isSafeInteger(price) && price >= 1 && price <= MAX_QUOTE_UNIT_PRICE;
          return (
            <article key={item.id} className="rounded-2xl bg-white p-5">
              <div className="flex flex-wrap justify-between gap-3">
                <div>
                  <p className="font-black">{item.requestedName} × {item.quantity}</p>
                  <p className="mt-1 text-xs text-black/50">{item.user.firstName} {item.user.lastName} · {item.user.email} · {item.createdAt.toLocaleString()}</p>
                </div>
                <strong className="text-sm">{STATUS_LABEL[item.status] ?? item.status}</strong>
              </div>
              {item.variant && <p className="mt-3 text-sm">Details: {item.variant}</p>}
              {item.description && <p className="mt-1 text-sm text-black/60">Note: {item.description}</p>}
              {item.product && item.product.status === "ACTIVE" && <p className="mt-2 text-sm">Marketplace product: <Link className="underline" href={`/products/${item.product.id}`}>{item.product.name}</Link></p>}
              {quote.kind !== "none" && (
                <p className="mt-2 text-sm">
                  Price sent: <strong>{naira(quote.unitPrice)}</strong> each · {naira(quote.itemsTotal)} + delivery · {quote.kind === "payable" ? `valid until ${quote.expiresAt.toLocaleString()}` : <span className="font-bold text-red-700">expired</span>}
                  {item.quoteNote && <span className="block text-black/60">Note sent: {item.quoteNote}</span>}
                </p>
              )}
              {item.status === "ORDERED" && item.orderId && <p className="mt-2 text-sm">Paid as order <Link className="font-bold underline" href={`/admin/orders/${item.orderId}`}>{item.orderId.slice(-8)}</Link></p>}

              {canQuote(item.status) && (
                <form className="mt-4 grid gap-2 rounded-xl bg-[#fff8df] p-3 sm:grid-cols-[180px_minmax(0,1fr)_auto] sm:items-end" onSubmit={(event) => { event.preventDefault(); if (priceValid) void send(item.id, { status: "QUOTED", unitPrice: price, note: draft.note.trim() || null }); }}>
                  <label className="grid gap-1 text-xs font-bold">Price per item (₦)
                    <input inputMode="numeric" pattern="[0-9]*" value={draft.price} onChange={(event) => setDraft(item.id, { ...draft, price: event.target.value.replace(/[^0-9]/g, "") })} className="rounded-xl border border-black/15 bg-white px-3 py-2 text-sm font-normal" placeholder="e.g. 2500" />
                  </label>
                  <label className="grid gap-1 text-xs font-bold"><span>Note to the student <span className="font-normal text-black/50">(optional)</span></span>
                    <input value={draft.note} maxLength={QUOTE_NOTE_MAX} onChange={(event) => setDraft(item.id, { ...draft, note: event.target.value })} className="rounded-xl border border-black/15 bg-white px-3 py-2 text-sm font-normal" placeholder="e.g. Only the 500ml size was available" />
                  </label>
                  <button type="submit" disabled={!!busy || !priceValid} className="rounded-full bg-black px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                    {item.status === "QUOTED" ? "Send new price" : "Send price"}{priceValid && item.quantity > 1 ? ` · ${naira(price * item.quantity)}` : ""}
                  </button>
                </form>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                {item.status === "PENDING" && <button disabled={!!busy} onClick={() => void update(item.id, "CHECKING")} className="rounded-full border border-black/15 px-4 py-2 text-xs font-bold disabled:opacity-50">Start checking</button>}
                {item.status === "CHECKING" && <>
                  <select aria-label={`Marketplace product for ${item.requestedName}`} value={selected[item.id] ?? ""} onChange={(e) => setSelected({ ...selected, [item.id]: e.target.value })} className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm">
                    <option value="">Already in the marketplace?</option>
                    {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <button disabled={!!busy || !selected[item.id]} onClick={() => void update(item.id, "AVAILABLE")} className="rounded-full border border-black/15 px-4 py-2 text-xs font-bold disabled:opacity-50">Point to it</button>
                </>}
                {["PENDING", "CHECKING", "QUOTED"].includes(item.status) && <button disabled={!!busy} onClick={() => void update(item.id, "UNAVAILABLE")} className="rounded-full border border-black/15 px-4 py-2 text-xs font-bold disabled:opacity-50">Couldn’t find</button>}
              </div>
            </article>
          );
        })}
        {!requests.length && <p className="rounded-2xl bg-white p-6 text-sm text-black/55">No custom orders here.</p>}
      </div>
    </>
  );
}
