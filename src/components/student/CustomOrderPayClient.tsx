"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { DeliveryLocation } from "../checkout/LocationSelector";
import { CheckoutLocationStep } from "../checkout/CheckoutLocationStep";
import { DeliveryTierSelector } from "../checkout/DeliveryTierSelector";
import { DELIVERY_TIER_LABELS, checkoutDeliveryFee, parseDeliveryTier, type DeliveryTierCode, type DeliveryTierQuote } from "../../lib/delivery-tiers";
import { deliveryTierProblem, initialDeliveryTier, paymentAttemptStorageKey } from "../../lib/checkout-delivery-step";
import { closureOn, openingPhrase, orderingHoursLabel, type OrderingClock } from "../../lib/ordering-hours";
import { useOrderingStatus } from "../ordering/useOrderingStatus";
import { naira } from "../../lib/custom-orders/custom-order-rules";

type CustomOrderPayClientProps = {
  request: { id: string; name: string; quantity: number; note: string | null; unitPrice: number; itemsTotal: number; expiresAt: string };
  tiers: DeliveryTierQuote[];
  ordering: OrderingClock;
  providerName: string;
  payByTransfer: boolean;
};

const expiryLabel = (iso: string) => new Date(iso).toLocaleString("en-NG", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/**
 * Paying for a priced custom order. The item price is fixed by the quote; the student picks where and how fast, and
 * the total is the item price plus that speed's fee. The server prices everything again and never charges a total
 * the student didn't see.
 */
export function CustomOrderPayClient({ request, tiers: quotedTiers, ordering: orderingClock, providerName, payByTransfer }: CustomOrderPayClientProps) {
  const router = useRouter();
  const ordering = useOrderingStatus(orderingClock);
  // Outside delivery hours it can still be paid for as a pre-order, at the standard speed only (like the shop cart).
  const preorder = !ordering.open && orderingClock.preorders === true && !closureOn(orderingClock.hours, new Date(orderingClock.serverNow));
  const tiers = useMemo(() => (preorder ? quotedTiers.map((quote) => (quote.tier === "CRUISE" ? quote : { ...quote, available: false })) : quotedTiers), [preorder, quotedTiers]);
  const [location, setLocation] = useState<DeliveryLocation | null>(null);
  const [instructions, setInstructions] = useState("");
  const [tier, setTier] = useState<DeliveryTierCode | null>(() => initialDeliveryTier(tiers));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");

  const selectedQuote = tiers.find((quote) => quote.tier === tier) ?? null;
  const deliveryProblem = deliveryTierProblem(tiers, tier);
  const deliveryFee = checkoutDeliveryFee(selectedQuote, 1);
  const total = request.itemsTotal + deliveryFee;
  const canPay = ordering.open || preorder;
  const opening = ordering.open ? "" : openingPhrase(ordering, orderingClock.hours);

  function focusStep(id: "custom-delivery" | "custom-speed") {
    const section = document.getElementById(id);
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
    section?.focus({ preventScroll: true });
  }

  function chooseTier(next: DeliveryTierCode) {
    const quote = tiers.find((candidate) => candidate.tier === next);
    setTier(next);
    setError("");
    if (quote?.available && quote.fee !== null) setAnnouncement(`${quote.label} selected. Delivery ${naira(quote.fee)}. Total ${naira(request.itemsTotal + quote.fee)}.`);
  }

  async function pay() {
    setError("");
    if (!canPay) { setError(`Ordering is closed right now. Come back ${opening} to pay.`); return; }
    if (!location) { setError("Choose a delivery location to continue."); focusStep("custom-delivery"); return; }
    if (deliveryProblem || !tier) { setError(deliveryProblem ?? "Choose a delivery speed to continue."); focusStep("custom-speed"); return; }
    if (busy) return;
    setBusy(true);
    // One key per exact terms (place, instructions, speed, fee and total), so a changed choice starts a new attempt.
    const storageKey = paymentAttemptStorageKey({ locationId: location.id, instructions, items: [{ id: `custom:${request.id}`, quantity: request.quantity }], tier, deliveryFee, total });
    try {
      let idempotencyKey = window.sessionStorage.getItem(storageKey);
      if (!idempotencyKey) {
        idempotencyKey = crypto.randomUUID();
        window.sessionStorage.setItem(storageKey, idempotencyKey);
      }
      const response = await fetch(`/api/product-requests/${request.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({ deliveryLocationId: location.id, deliveryInstructions: instructions, deliveryTier: tier, reviewedTotal: total, reviewedDeliveryFee: deliveryFee }),
      });
      const data = await response.json().catch(() => ({}));
      const message = typeof data.error === "string" ? data.error : "";
      if (!response.ok || typeof data.cashierUrl !== "string") {
        window.sessionStorage.removeItem(storageKey);
        setBusy(false);
        switch (data.code) {
          case "PRICE_CHANGED":
          case "DELIVERY_TIER_UNAVAILABLE":
          case "CHECKOUT_CHANGED":
          case "INVALID_DELIVERY_TIER":
            // Nothing was charged. The refresh brings the current speeds and fees; the choice is never switched for the student.
            setError(data.code === "DELIVERY_TIER_UNAVAILABLE"
              ? `${DELIVERY_TIER_LABELS[parseDeliveryTier(data.tier) ?? tier]} isn’t available right now. Choose another delivery speed. Nothing has been charged.`
              : "The delivery price changed. Check your new total, then pay. Nothing has been charged.");
            router.refresh();
            focusStep("custom-speed");
            return;
          case "OUTSIDE_SERVICE_AREA":
            setError(message || "This delivery location is outside campus. Choose a location on campus.");
            setLocation(null);
            focusStep("custom-delivery");
            return;
          case "CUSTOM_ORDER_NOT_PAYABLE":
          case "ORDERING_CLOSED":
            setError(message || "This custom order can’t be paid for right now. Nothing has been charged.");
            router.refresh();
            return;
          default:
            setError(message || "We couldn’t start your payment. Please try again.");
            return;
        }
      }
      window.sessionStorage.removeItem(storageKey);
      window.location.assign(data.cashierUrl);
    } catch {
      setError("We couldn’t start your payment. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
      <div className="grid gap-5">
        <section className="pk-card p-4 sm:p-6" aria-labelledby="custom-item-heading">
          <h2 id="custom-item-heading" className="text-lg font-black">Your item</h2>
          <div className="mt-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="break-words font-bold">{request.name}</p>
              <p className="text-sm text-black/60">{request.quantity} × {naira(request.unitPrice)}</p>
            </div>
            <p className="shrink-0 font-black">{naira(request.itemsTotal)}</p>
          </div>
          {request.note && <p className="mt-3 break-words rounded-xl bg-black/[0.04] px-3 py-2 text-sm leading-6 text-black/75">{request.note}</p>}
          <p className="mt-3 text-xs text-black/60">This price holds until {expiryLabel(request.expiresAt)}.</p>
        </section>

        <section id="custom-delivery" tabIndex={-1} aria-labelledby="custom-delivery-heading" className="pk-card scroll-mt-24 p-4 outline-none focus-visible:ring-2 focus-visible:ring-black sm:p-6">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black text-sm font-black text-[#feb80a]" aria-hidden="true">1</span>
            <div>
              <h2 id="custom-delivery-heading" className="text-lg font-black">Delivery</h2>
              <p className="text-xs text-black/55">Where make your runner bring am?</p>
            </div>
          </div>
          <CheckoutLocationStep
            confirmed={location}
            onConfirm={(next) => { setLocation(next); setInstructions(next.instructions ?? ""); setError(""); }}
            onChange={() => setLocation(null)}
            onContinue={() => focusStep("custom-speed")}
          />
          {location && <div className="mt-5">
            <label htmlFor="custom-delivery-instructions" className="block text-sm font-black">Instructions for this order <span className="font-medium text-black/50">(optional)</span></label>
            <textarea id="custom-delivery-instructions" value={instructions} onChange={(event) => setInstructions(event.target.value.slice(0, 500))} maxLength={500} rows={2} placeholder="e.g. Call me when you reach the hostel gate" className="mt-2 min-h-20 w-full rounded-xl border border-black/15 bg-white px-4 py-3 text-base outline-none transition placeholder:text-black/45 focus:border-black focus:shadow-[0_0_0_3px_rgba(254,184,10,0.45)]" />
          </div>}
        </section>

        <section id="custom-speed" tabIndex={-1} aria-labelledby="custom-speed-heading" className="pk-card scroll-mt-24 p-4 outline-none focus-visible:ring-2 focus-visible:ring-black sm:p-6">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black text-sm font-black text-[#feb80a]" aria-hidden="true">2</span>
            <div>
              <h2 id="custom-speed-heading" className="text-lg font-black">Delivery speed</h2>
              <p className="text-xs text-black/55">Each speed has its own delivery fee.</p>
            </div>
          </div>
          <DeliveryTierSelector tiers={tiers} selected={tier} disabled={busy} onSelect={chooseTier} />
          {tier === null && deliveryProblem && tiers.some((quote) => quote.available) && <p className="mt-3 rounded-xl bg-[#fff3d6] px-3 py-2 text-sm font-semibold text-[#6b4700]">{deliveryProblem}</p>}
          <p className="sr-only" aria-live="polite">{announcement}</p>
        </section>
      </div>

      <aside className="pk-card grid gap-4 p-4 sm:p-6 lg:sticky lg:top-24" aria-labelledby="custom-total-heading">
        <h2 id="custom-total-heading" className="text-lg font-black">Total</h2>
        <dl className="grid gap-2 text-sm">
          <div className="flex justify-between gap-3"><dt className="text-black/65">Item{request.quantity > 1 ? "s" : ""}</dt><dd className="font-bold">{naira(request.itemsTotal)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-black/65">Delivery{selectedQuote?.available ? ` · ${selectedQuote.label}` : ""}</dt><dd className="font-bold">{deliveryProblem ? (tiers.some((quote) => quote.available) ? "Choose a speed" : "Not available") : naira(deliveryFee)}</dd></div>
          <div className="flex justify-between gap-3 border-t border-black/10 pt-3 text-base"><dt className="font-black">You pay</dt><dd className="font-black">{naira(total)}</dd></div>
        </dl>
        {preorder && <p role="status" className="rounded-xl bg-[#fff8df] px-3 py-2 text-xs font-semibold leading-5 text-[#6b4700]">Pre-order: we deliver {orderingHoursLabel(orderingClock.hours)}, so delivery starts {opening}. Pay now and it’s booked; you can cancel for a full refund until delivery opens.</p>}
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{error}</p>}
        <button type="button" onClick={() => void pay()} disabled={!canPay || busy || deliveryProblem !== null} aria-busy={busy} className="flex min-h-12 w-full items-center justify-center rounded-full bg-black px-5 text-sm font-black text-white transition hover:bg-[#262626] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:cursor-not-allowed disabled:opacity-40">
          {!canPay ? `Ordering opens ${opening}` : busy ? (payByTransfer ? "Getting account number…" : `Opening ${providerName}…`) : payByTransfer ? `${preorder ? "Pre-order · " : ""}Get account number · ${naira(total)}` : `${preorder ? "Pre-order · pay" : "Pay"} ${naira(total)}`}
        </button>
        <p className="text-xs leading-5 text-black/55">Paid securely with {providerName}. No extra fees.</p>
      </aside>
    </div>
  );
}
