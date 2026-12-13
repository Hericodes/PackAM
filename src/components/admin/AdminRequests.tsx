"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MAX_QUOTE_UNIT_PRICE, QUOTE_NOTE_MAX, canQuote, customOrderSummary, naira, quoteState } from "../../lib/custom-orders/custom-order-rules";

type OrderItem = { id: string; name: string; details: string | null; quantity: number; status: string; unitPrice: number | null };
type Item = {
  id: string; requestedName: string; quantity: number; variant: string | null; description: string | null; status: string; createdAt: Date;
  quoteNote: string | null; quoteExpiresAt: Date | null; orderId: string | null;
  user: { firstName: string | null; lastName: string | null; email: string };
  product: { id: string; name: string; status: string } | null;
  items: OrderItem[];
};
/** Per item: found at a price (as typed), or not found; undefined until answered. */
type Answer = { found: boolean; price: string };
type Draft = { answers: Record<string, Answer>; note: string };

const STATUS_LABEL: Record<string, string> = { PENDING: "New", CHECKING: "Checking", QUOTED: "Price sent", ORDERED: "Paid", AVAILABLE: "In marketplace", UNAVAILABLE: "Couldn’t find", CANCELLED: "Cancelled" };

const validPrice = (price: string) => {
  const value = Number(price);
  return /^\d+$/.test(price) && Number.isSafeInteger(value) && value >= 1 && value <= MAX_QUOTE_UNIT_PRICE ? value : null;
};

/** The last answers, as a starting point: a re-price starts from the previous prices. */
function initialDraft(order: Item): Draft {
  const answers: Record<string, Answer> = {};
  for (const item of order.items) {
    if (item.status === "FOUND" && item.unitPrice) answers[item.id] = { found: true, price: String(item.unitPrice) };
    else if (item.status === "NOT_FOUND") answers[item.id] = { found: false, price: "" };
  }
  return { answers, note: order.quoteNote ?? "" };
}

export function AdminRequests({ requests }: { requests: Item[] }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState<{ id: string; message: string } | null>(null);

  async function send(id: string, body: Record<string, unknown>) {
    setBusy(id); setError(null);
    try {
      const response = await fetch(`/api/admin/product-requests/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to update this custom order.");
      setDrafts((current) => { const next = { ...current }; delete next[id]; return next; });
      router.refresh();
    } catch (e) { setError({ id, message: e instanceof Error ? e.message : "Unable to update this custom order." }); } finally { setBusy(""); }
  }

  return (
    <>
      <p className="mt-2 text-sm text-black/55">Latest 100 · answer every item (found with a price per item, or couldn’t find). The student pays for what you found, plus delivery, within 24 hours. Students are notified of every change.</p>
      <div className="mt-5 grid gap-3">
        {requests.map((order) => {
          const draft = drafts[order.id] ?? initialDraft(order);
          const setDraft = (next: Draft) => setDrafts((current) => ({ ...current, [order.id]: next }));
          const answer = (itemId: string, patch: Partial<Answer>) => setDraft({ ...draft, answers: { ...draft.answers, [itemId]: { found: draft.answers[itemId]?.found ?? true, price: draft.answers[itemId]?.price ?? "", ...patch } } });
          const quote = quoteState({ status: order.status, quoteExpiresAt: order.quoteExpiresAt ? new Date(order.quoteExpiresAt) : null, items: order.items });
          const editable = canQuote(order.status);
          // Ready to send when every item is answered, every found item has a valid price, and at least one is found.
          const decisions = order.items.map((item) => {
            const a = draft.answers[item.id];
            if (!a) return null;
            if (!a.found) return { itemId: item.id, found: false as const };
            const unitPrice = validPrice(a.price);
            return unitPrice === null ? null : { itemId: item.id, found: true as const, unitPrice };
          });
          const ready = decisions.every(Boolean) && decisions.some((d) => d?.found);
          const draftTotal = order.items.reduce((sum, item) => {
            const a = draft.answers[item.id];
            const price = a?.found ? validPrice(a.price) : null;
            return sum + (price ? price * item.quantity : 0);
          }, 0);
          const answered = decisions.filter(Boolean).length;

          return (
            <article key={order.id} className="rounded-2xl bg-white p-5">
              <div className="flex flex-wrap justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words font-black">{customOrderSummary(order.items.length ? order.items : [{ name: order.requestedName }])}</p>
                  <p className="mt-1 text-xs text-black/50">{order.user.firstName} {order.user.lastName} · {order.user.email} · {order.createdAt.toLocaleString()}</p>
                </div>
                <strong className="text-sm">{STATUS_LABEL[order.status] ?? order.status}</strong>
              </div>
              {order.description && <p className="mt-3 rounded-xl bg-black/[0.03] px-3 py-2 text-sm text-black/70"><span className="font-bold">Student’s note:</span> {order.description}</p>}

              <ol className="mt-3 grid gap-2">
                {order.items.map((item, index) => {
                  const a = draft.answers[item.id];
                  const price = a?.found ? validPrice(a.price) : null;
                  return (
                    <li key={item.id} className={`rounded-xl border p-3 ${a?.found === false ? "border-black/5 bg-black/[0.02]" : a?.found ? "border-[#feb80a]/60 bg-[#fffbeb]" : "border-black/10"}`}>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className={`break-words text-sm font-black ${a?.found === false ? "text-black/40 line-through" : ""}`}>{index + 1}. {item.name} <span className="font-semibold text-black/55">× {item.quantity}</span></p>
                          {item.details && <p className="text-xs text-black/55">{item.details}</p>}
                        </div>
                        {!editable && (
                          <span className="text-sm font-bold">{item.status === "FOUND" && item.unitPrice ? `${naira(item.unitPrice)} each · ${naira(item.unitPrice * item.quantity)}` : item.status === "NOT_FOUND" ? "Not found" : ""}</span>
                        )}
                      </div>
                      {editable && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <div className="inline-flex rounded-full bg-black/[0.05] p-0.5" role="group" aria-label={`${item.name}: found?`}>
                            <button type="button" aria-pressed={a?.found === true} onClick={() => answer(item.id, { found: true })} className={`rounded-full px-3 py-1.5 text-xs font-bold ${a?.found === true ? "bg-black text-white" : "text-black/60"}`}>Found</button>
                            <button type="button" aria-pressed={a?.found === false} onClick={() => answer(item.id, { found: false })} className={`rounded-full px-3 py-1.5 text-xs font-bold ${a?.found === false ? "bg-black text-white" : "text-black/60"}`}>Couldn’t find</button>
                          </div>
                          {a?.found && (
                            <label className="flex items-center gap-2 text-xs font-bold">
                              ₦ per item
                              <input inputMode="numeric" pattern="[0-9]*" value={a.price} onChange={(event) => answer(item.id, { found: true, price: event.target.value.replace(/[^0-9]/g, "") })} aria-label={`Price per item for ${item.name}`} placeholder="e.g. 2500" className="w-28 rounded-lg border border-black/15 bg-white px-2.5 py-1.5 text-sm font-normal" />
                              {price && item.quantity > 1 && <span className="font-semibold text-black/55">= {naira(price * item.quantity)}</span>}
                            </label>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>

              {quote.kind !== "none" && (
                <p className="mt-3 text-sm">Price sent: <strong>{naira(quote.itemsTotal)}</strong> + delivery · {quote.found.length} of {order.items.length} found · {quote.kind === "payable" ? `valid until ${quote.expiresAt.toLocaleString()}` : <span className="font-bold text-red-700">expired</span>}</p>
              )}
              {order.status === "ORDERED" && order.orderId && <p className="mt-3 text-sm">Paid as order <Link className="font-bold underline" href={`/admin/orders/${order.orderId}`}>{order.orderId.slice(-8)}</Link></p>}

              {editable && (
                <form className="mt-3 grid gap-2 rounded-xl bg-[#fff8df] p-3" onSubmit={(event) => { event.preventDefault(); if (ready) void send(order.id, { status: "QUOTED", items: decisions, note: draft.note.trim() || null }); }}>
                  <label className="grid gap-1 text-xs font-bold"><span>Note to the student <span className="font-normal text-black/50">(optional)</span></span>
                    <input value={draft.note} maxLength={QUOTE_NOTE_MAX} onChange={(event) => setDraft({ ...draft, note: event.target.value })} className="rounded-xl border border-black/15 bg-white px-3 py-2 text-sm font-normal" placeholder="e.g. Only the 500ml size was available" />
                  </label>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-black/60">{answered}/{order.items.length} answered{draftTotal ? ` · items ${naira(draftTotal)}` : ""}</p>
                    <button type="submit" disabled={!!busy || !ready} className="rounded-full bg-black px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                      {order.status === "QUOTED" ? "Send new prices" : "Send prices"}{ready ? ` · ${naira(draftTotal)}` : ""}
                    </button>
                  </div>
                </form>
              )}

              {error?.id === order.id && <p role="alert" className="mt-2 text-sm text-red-700">{error.message}</p>}

              <div className="mt-3 flex flex-wrap gap-2">
                {order.status === "PENDING" && <button disabled={!!busy} onClick={() => void send(order.id, { status: "CHECKING" })} className="rounded-full border border-black/15 px-4 py-2 text-xs font-bold disabled:opacity-50">Start checking</button>}
                {["PENDING", "CHECKING", "QUOTED"].includes(order.status) && <button disabled={!!busy} onClick={() => void send(order.id, { status: "UNAVAILABLE" })} className="rounded-full border border-black/15 px-4 py-2 text-xs font-bold disabled:opacity-50">Couldn’t find any</button>}
              </div>
            </article>
          );
        })}
        {!requests.length && <p className="rounded-2xl bg-white p-6 text-sm text-black/55">No custom orders here.</p>}
      </div>
    </>
  );
}
