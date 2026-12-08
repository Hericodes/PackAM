"use client";

import Image from "next/image";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DeliveryLocation, hasPin } from "./LocationSelector";
import { CheckoutLocationStep } from "./CheckoutLocationStep";
import { DeliveryTierSelector } from "./DeliveryTierSelector";
import { Icon } from "../ui/Icon";
import { useCartExperience } from "../cart/CartExperience";
import { productImageDeliveryUrl } from "../../lib/cloudinary-url";
import { productGlyph } from "../../lib/products/category-display";
import { DELIVERY_TIER_LABELS, checkoutDeliveryFee, formatEta, parseDeliveryTier, type DeliveryTierCode, type DeliveryTierQuote } from "../../lib/delivery-tiers";
import { deliveryTierProblem, initialDeliveryTier, paymentAttemptStorageKey } from "../../lib/checkout-delivery-step";
import { closureOn, openingPhrase, orderingHoursLabel, type OrderingClock } from "../../lib/ordering-hours";
import { useOrderingStatus } from "../ordering/useOrderingStatus";
import { promoDiscount, type PromoRule } from "../../lib/promo/promo-rules";
import type { CartSection } from "../../lib/food/cart-context";
import { AdminOrderFor, AdminOrderPlaced, type AdminDelivery, type AdminStudent, type PlacedOrder } from "./AdminOrderFor";
import { cashbackToUse } from "../../lib/cashback/cashback-rules";


type CheckoutItem = {
  id: string;
  quantity: number;
  name: string;
  imageUrl: string | null;
  category: string;
  /** Server price for one unit (a plate: base + soup + extras). */
  unitPrice: number;
  /** A built plate's contents, e.g. "Amala + Ewedu + Meat ×2". */
  plate: string | null;
  /** The chosen options of a product with variants, e.g. "Colour: Black · Size: XL". */
  options?: string | null;
  /** Why this line can't be paid for right now. */
  problem: string | null;
};

type Revised = {
  subtotal: number;
  deliveryFee: number;
  total: number;
  reviewedTotal: number;
  /** The delivery fee the student had reviewed (null when the request sent none). */
  reviewedDeliveryFee?: number | null;
  /** The speed the server priced. Missing from a server without delivery tiers. */
  deliveryTier?: DeliveryTierCode;
  deliveryTierLabel?: string;
  deliveryEtaMinMinutes?: number;
  deliveryEtaMaxMinutes?: number;
  /** The promo discount at the new prices, and its code. Absent when no code was used. */
  discount?: number;
  promoCode?: string;
  /** The cashback the order would use now. Absent when none. */
  cashback?: number;
  lines: Array<{ cartItemId: string; name: string; quantity: number; unitPrice: number; total: number }>;
};

/** A code the server accepted for this cart. `rule` recomputes the discount when quantities change. */
type AppliedPromo = { code: string; label: string; rule: PromoRule };

type CheckoutClientProps = {
  /** Which cart this checkout pays for: the shop cart or the food cart. Sent with the promo check and the payment. */
  section?: CartSection;
  /** An admin's checkout: the order is for a student they choose (who pays), delivered to that student's address. */
  orderForStudent?: boolean;
  /** The student's cashback balance (naira). It can pay for items, never delivery; the server works out the amount again. */
  cashbackBalance?: number;
  items: CheckoutItem[];
  /** Every delivery speed with its server price and window, in display order. */
  tiers: DeliveryTierQuote[];
  /** Ordering hours and the server's clock: outside hours the cart stays, but payment can't start. */
  ordering: OrderingClock;
  /** Display name of the provider new checkouts use, e.g. "Paystack". */
  providerName?: string;
  /** Manual bank transfer: checkout hands out PackAM's account number instead of opening a payment gateway. */
  payByTransfer?: boolean;
  /** Food orders: the shop everything comes from. */
  shopName?: string | null;
  /** What stops this cart being paid for, from the server. */
  problems?: string[];
};

const money = (amount: number) => `₦${amount.toLocaleString()}`;

export function CheckoutClient({ section = "stuff", orderForStudent = false, cashbackBalance = 0, items: initialItems, tiers: quotedTiers, ordering: orderingClock, providerName = "our payment partner", payByTransfer = false, shopName = null, problems = [] }: CheckoutClientProps) {
  const router = useRouter();
  const { setSummary, refresh: refreshCart } = useCartExperience();
  // Delivery hours (8am–5pm, Monday to Friday) flip by themselves at opening and closing time. Outside them, shop
  // items can still be paid for as a pre-order (delivered from the next opening, standard speed only); food can't.
  const ordering = useOrderingStatus(orderingClock);
  const preorder = section !== "food" && !ordering.open && orderingClock.preorders === true && !closureOn(orderingClock.hours, new Date(orderingClock.serverNow));
  const tiers = useMemo(() => (preorder ? quotedTiers.map((quote) => (quote.tier === "CRUISE" ? quote : { ...quote, available: false })) : quotedTiers), [preorder, quotedTiers]);
  // Admin checkout: the student the order is for, where it goes, and the result once placed.
  const [student, setStudent] = useState<AdminStudent | null>(null);
  const [adminDelivery, setAdminDelivery] = useState<AdminDelivery | null>(null);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  // Cashback is used unless the student switches it off (it only ever comes off the items).
  const [useCashback, setUseCashback] = useState(true);
  // The server's revised breakdown when prices changed; payment waits for the student to confirm it.
  const [revised, setRevised] = useState<Revised | null>(null);
  const [items, setItems] = useState(initialItems);
  // Nothing is preselected: every checkout starts from the phone's live location.
  const [selectedLocation, setSelectedLocation] = useState<DeliveryLocation | null>(null);
  const [deliveryInstructions, setDeliveryInstructions] = useState("");
  // Chosen once when checkout opens (Cruise Mode when it's on sale). After that only the student changes it: a refresh
  // or a refused payment never switches it, it just shows the problem.
  const [selectedTier, setSelectedTier] = useState<DeliveryTierCode | null>(() => initialDeliveryTier(tiers));
  // Read out politely when the student picks a speed: its fee and the new total.
  const [tierAnnouncement, setTierAnnouncement] = useState("");
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [promo, setPromo] = useState<AppliedPromo | null>(null);
  const [promoDraft, setPromoDraft] = useState("");
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoError, setPromoError] = useState("");
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  // The chosen speed's fee comes from the server's quotes on every render, so a refresh shows a changed price at once.
  const selectedQuote = tiers.find((tier) => tier.tier === selectedTier) ?? null;
  const deliveryProblem = deliveryTierProblem(tiers, selectedTier);
  const currentDeliveryFee = checkoutDeliveryFee(selectedQuote, items.length);
  // The code's discount on the items as they are now (the server decides it again at payment). Below the code's
  // minimum it is 0 and the code isn't sent; delivery is never discounted.
  const discount = promo ? promoDiscount(promo.rule, subtotal) : 0;
  const promoShortBy = promo && subtotal < promo.rule.minSubtotal ? promo.rule.minSubtotal - subtotal : 0;
  const promoInUse = promo && discount > 0 ? promo.code : null;
  // The cashback this order would use: as much of the balance as covers the items after the promo code.
  const cashbackUsed = useCashback && !orderForStudent ? cashbackToUse(cashbackBalance, subtotal - discount) : 0;
  const total = subtotal + currentDeliveryFee - discount - cashbackUsed;
  // Whether paying is possible now: during delivery hours, or as a pre-order.
  const orderingOpen = ordering.open || preorder;
  // "at 8am" later today, else "Monday at 8am".
  const opening = ordering.open ? "" : openingPhrase(ordering, orderingClock.hours);

  // A refresh (after a price change or an unavailable item) brings new server prices: show them.
  const [syncedItems, setSyncedItems] = useState(initialItems);
  if (syncedItems !== initialItems) {
    setSyncedItems(initialItems);
    setItems(initialItems);
  }

  // If the browser restores this page from its back/forward cache after payment, unfreeze the button.
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => { if (event.persisted) setPaymentBusy(false); };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  async function changeItem(itemId: string, quantity: number) {
    if (busyItem) return;
    const previousItems = items;
    const optimisticItems = quantity < 1
      ? items.filter((item) => item.id !== itemId)
      : items.map((item) => item.id === itemId ? { ...item, quantity } : item);
    setBusyItem(itemId);
    setError("");
    setMessage("");
    setItems(optimisticItems);

    try {
      const removing = quantity < 1;
      const response = await fetch("/api/cart", {
        method: removing ? "DELETE" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(removing ? { itemId } : { itemId, quantity }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to update your cart.");
      if (data.summary) setSummary(data.summary);
    } catch (err) {
      setItems(previousItems);
      setError(err instanceof Error ? err.message : "Unable to update your cart. Try again.");
    } finally {
      setBusyItem(null);
    }
  }

  /** Takes the student straight to the step that needs attention. */
  function focusStep(id: "checkout-delivery" | "checkout-speed" | "checkout-promo") {
    const section = document.getElementById(id);
    section?.scrollIntoView({ behavior: "smooth", block: "start" });
    section?.focus({ preventScroll: true });
  }

  /** Checks the code against this cart on the server; nothing is reserved or charged until payment. */
  async function applyPromo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = promoDraft.trim();
    if (!code || promoBusy) return;
    if (orderForStudent && !student) { setPromoError("Choose who the order is for first: codes are checked against their account."); return; }
    setPromoBusy(true);
    setPromoError("");
    try {
      const response = await fetch("/api/promo-codes/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, cart: section, ...(orderForStudent && student ? { studentId: student.id } : {}) }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.promo) throw new Error(typeof data.error === "string" ? data.error : "We couldn’t check that code right now. Try again.");
      setPromo({ code: data.promo.code, label: data.promo.label, rule: data.promo.rule });
      setPromoDraft("");
      setError("");
    } catch (cause) {
      setPromoError(cause instanceof Error ? cause.message : "We couldn’t check that code right now. Try again.");
    } finally {
      setPromoBusy(false);
    }
  }

  function removePromo() {
    setPromo(null);
    setPromoError("");
  }

  function chooseTier(tier: DeliveryTierCode) {
    const quote = tiers.find((candidate) => candidate.tier === tier);
    setSelectedTier(tier);
    setError("");
    if (quote?.available && quote.fee !== null) {
      const fee = checkoutDeliveryFee(quote, items.length);
      setTierAnnouncement(`${quote.label} selected. Delivery ${money(fee)}. Total ${money(subtotal + fee - discount)}.`);
    }
  }

  /** confirmedTotal and confirmedDeliveryFee: what the student accepted in the "Prices changed" dialog. */
  async function handlePayment(confirmedTotal?: number, confirmedDeliveryFee?: number) {
    setError("");
    setMessage("");
    if (!items.length) return;
    if (!orderingOpen) {
      setError(`Ordering is closed right now. Come back ${opening} to pay; your cart is saved.`);
      return;
    }
    if (orderForStudent && (!student || !adminDelivery)) {
      setError(student ? "Choose where to deliver." : "Choose who this order is for.");
      focusStep("checkout-delivery");
      return;
    }
    if (!orderForStudent && !selectedLocation) {
      setError("Choose a delivery location to continue.");
      focusStep("checkout-delivery");
      return;
    }
    if (deliveryProblem || !selectedTier) {
      setError(deliveryProblem ?? "Choose a delivery speed to continue.");
      focusStep("checkout-speed");
      return;
    }
    if (busyItem || paymentBusy) return;
    setPaymentBusy(true);
    // What the student is looking at. The server compares both with its own prices and never charges a different
    // amount silently; it prices the speed itself and never reads a fee or total from the browser.
    const reviewedDeliveryFee = confirmedDeliveryFee ?? currentDeliveryFee;
    const reviewedTotal = confirmedTotal ?? total;
    try {
      // The key covers the exact cart, place, speed, delivery fee and total, so changing any of them (another speed,
      // or a confirmed new price) starts a new attempt instead of reusing one made for different terms.
      const placeKey = orderForStudent && student && adminDelivery ? `admin:${student.id}:${adminDelivery.locationId ?? `${adminDelivery.label}|${adminDelivery.address}`}` : selectedLocation?.id ?? "";
      const storageKey = paymentAttemptStorageKey({ locationId: placeKey, instructions: deliveryInstructions, items, tier: selectedTier, deliveryFee: reviewedDeliveryFee, total: reviewedTotal, promoCode: promoInUse });
      let idempotencyKey = window.sessionStorage.getItem(storageKey);
      if (!idempotencyKey) {
        idempotencyKey = crypto.randomUUID();
        window.sessionStorage.setItem(storageKey, idempotencyKey);
      }
      const response = orderForStudent && student && adminDelivery
        // An admin ordering for a student: the student pays, and the order is theirs.
        ? await fetch("/api/admin/orders/place", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
          body: JSON.stringify({ cart: section, studentId: student.id, ...(adminDelivery.locationId ? { locationId: adminDelivery.locationId } : { address: adminDelivery.address, label: adminDelivery.label }), deliveryInstructions, deliveryTier: selectedTier, reviewedTotal, reviewedDeliveryFee, ...(promoInUse ? { promoCode: promoInUse } : {}) }),
        })
        : await fetch("/api/payments/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ cart: section, deliveryLocationId: selectedLocation!.id, deliveryInstructions, deliveryTier: selectedTier, reviewedTotal, reviewedDeliveryFee, ...(promoInUse ? { promoCode: promoInUse } : {}), ...(cashbackUsed > 0 ? { useCashback: true } : {}) }),
      });
      const data = await response.json();
      if (response.status === 409 && data.code === "PRICE_CHANGED" && data.revised) {
        window.sessionStorage.removeItem(storageKey);
        setPaymentBusy(false);
        // Only ever offer to confirm a breakdown for the speed the student chose (an older server prices none).
        if ((data.revised as Revised).deliveryTier !== selectedTier) {
          setError("Delivery options changed. Check your delivery speed, then pay.");
          router.refresh();
          focusStep("checkout-speed");
          return;
        }
        setRevised(data.revised as Revised);
        return;
      }
      if ((response.status === 409 && (data.code === "DELIVERY_TIER_UNAVAILABLE" || data.code === "CHECKOUT_CHANGED")) || (response.status === 400 && data.code === "INVALID_DELIVERY_TIER")) {
        // Nothing was created or charged. The refresh brings the current speeds (a speed that went off shows as
        // unavailable, still chosen); the choice is never switched for the student.
        window.sessionStorage.removeItem(storageKey);
        setError(data.code === "DELIVERY_TIER_UNAVAILABLE"
          ? `${DELIVERY_TIER_LABELS[parseDeliveryTier(data.tier) ?? selectedTier]} isn’t available right now. Choose another delivery speed. Nothing has been charged.`
          : data.code === "CHECKOUT_CHANGED"
            ? "Your checkout changed since this payment was started. Check your delivery speed, then pay again. Nothing has been charged."
            : typeof data.error === "string" ? data.error : "Delivery options changed. Check your delivery speed, then pay.");
        setPaymentBusy(false);
        router.refresh();
        focusStep("checkout-speed");
        return;
      }
      // Closed while the student was paying: nothing was created. The refresh brings the server's clock.
      // The code stopped working since it was applied (expired, paused, used up): nothing was created. Take it off.
      if (data.code === "PROMO_REJECTED") {
        window.sessionStorage.removeItem(storageKey);
        const reason = typeof data.error === "string" ? data.error : "That promo code can’t be used any more. Nothing has been charged.";
        setPromo(null);
        setPromoError(reason);
        setError(`${reason} Check your new total, then pay.`);
        setPaymentBusy(false);
        focusStep("checkout-promo");
        return;
      }
      if (response.status === 409 && data.code === "ORDERING_CLOSED") {
        window.sessionStorage.removeItem(storageKey);
        setError(typeof data.error === "string" ? data.error : `Ordering is closed right now. Come back ${opening} to pay.`);
        setPaymentBusy(false);
        router.refresh();
        return;
      }
      // The chosen location's pin is off campus: choose again.
      if (response.status === 409 && data.code === "OUTSIDE_SERVICE_AREA") {
        window.sessionStorage.removeItem(storageKey);
        setError(typeof data.error === "string" ? data.error : "This delivery location is outside campus. Choose a location on campus.");
        setSelectedLocation(null);
        setAdminDelivery(null);
        setPaymentBusy(false);
        focusStep("checkout-delivery");
        return;
      }
      if (response.status === 409 && data.code === "CART_NOT_PAYABLE") {
        window.sessionStorage.removeItem(storageKey);
        router.refresh();
      }
      if (orderForStudent) {
        if (!response.ok || !data.placed) throw new Error(data.error || "We couldn’t place that order. Please try again.");
        // Placed: the lines left this admin's cart; show what to send the student.
        window.sessionStorage.removeItem(storageKey);
        setPlaced(data.placed as PlacedOrder);
        setItems([]);
        setPaymentBusy(false);
        void refreshCart();
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (!response.ok || typeof data.cashierUrl !== "string") {
        throw new Error(data.error || "We couldn’t start your payment. Please try again.");
      }
      window.sessionStorage.removeItem(storageKey);
      window.location.assign(data.cashierUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn’t start your payment. Please try again.");
      setPaymentBusy(false);
    }
  }

  const paymentButton = (
    <button type="button" onClick={() => void handlePayment()} disabled={!items.length || !orderingOpen || paymentBusy || busyItem !== null || problems.length > 0 || revised !== null || deliveryProblem !== null} aria-busy={paymentBusy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-black px-5 text-sm font-black text-white transition hover:bg-[#262626] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:cursor-not-allowed disabled:opacity-40">
      {paymentBusy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" /> : <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#feb80a] text-black"><Icon name="arrowRight" className="h-3 w-3" strokeWidth={3} /></span>}
      {!orderingOpen ? `Ordering opens ${opening}` : orderForStudent ? (paymentBusy ? "Placing order…" : student ? `Place order for ${student.name.split(" ")[0]} · ${money(total)}` : `Place order · ${money(total)}`) : paymentBusy ? (payByTransfer ? "Getting account number…" : `Opening ${providerName}…`) : payByTransfer ? `${preorder ? "Pre-order · " : ""}Get account number · ${money(total)}` : `${preorder ? "Pre-order · pay" : "Pay"} ${money(total)}`}
    </button>
  );

  const deliveringTo = orderForStudent ? (
    student && adminDelivery ? (
      <div className="rounded-2xl bg-[#fff8df] p-3.5 text-sm">
        <p className="text-xs font-black uppercase tracking-wider text-[#875a00]">Order for</p>
        <p className="mt-1 break-words font-black">{student.name}</p>
        <p className="break-words leading-5 text-black/70">{adminDelivery.label ? `${adminDelivery.label} · ` : ""}{adminDelivery.address}</p>
        <p className="mt-1.5 text-xs font-semibold text-black/55">{student.name.split(" ")[0]} pays. You’ll get the details to send them.</p>
      </div>
    ) : (
      <p className="rounded-2xl border border-dashed border-[#a15c00]/40 bg-[#fff3d6] p-3.5 text-sm font-semibold text-[#6b4700]">Choose who the order is for and where it goes.</p>
    )
  ) : selectedLocation ? (
    <div className="rounded-2xl bg-[#fff8df] p-3.5 text-sm">
      <p className="text-xs font-black uppercase tracking-wider text-[#875a00]">Delivering to</p>
      <p className="mt-1 break-words font-black">{selectedLocation.label}</p>
      <p className="break-words leading-5 text-black/70">{selectedLocation.address}</p>
      {deliveryInstructions.trim() && <p className="mt-1 break-words text-xs leading-5 text-black/60">“{deliveryInstructions.trim()}”</p>}
      <p className="mt-1.5 text-xs font-semibold text-black/55">{hasPin(selectedLocation) ? "GPS pin included for your runner" : "No GPS pin, the runner will use your written location"}</p>
    </div>
  ) : (
    <p className="rounded-2xl border border-dashed border-[#a15c00]/40 bg-[#fff3d6] p-3.5 text-sm font-semibold text-[#6b4700]">Choose a delivery location before you pay.</p>
  );

  const totals = (
    <dl className="space-y-2.5 text-sm">
      <div className="flex justify-between"><dt className="text-black/60">Items ({items.reduce((sum, item) => sum + item.quantity, 0)})</dt><dd className="font-bold">{money(subtotal)}</dd></div>
      <div className="flex justify-between gap-3">
        <dt className="text-black/60">Delivery{selectedQuote?.available && <span className="block text-xs">{selectedQuote.label} · {formatEta(selectedQuote.etaMinMinutes, selectedQuote.etaMaxMinutes)}</span>}</dt>
        <dd className="shrink-0 font-bold">{deliveryProblem ? (tiers.some((tier) => tier.available) ? "Choose a speed" : "Not available") : money(currentDeliveryFee)}</dd>
      </div>
      {discount > 0 && promo && <div className="flex justify-between gap-3 text-[#16803c]"><dt>Promo · <span className="font-mono font-bold">{promo.code}</span></dt><dd className="shrink-0 font-bold">−{money(discount)}</dd></div>}
      {cashbackUsed > 0 && <div className="flex justify-between gap-3 text-[#16803c]"><dt>Cashback</dt><dd className="shrink-0 font-bold">−{money(cashbackUsed)}</dd></div>}
      <div className="flex items-baseline justify-between border-t border-black/10 pt-3"><dt className="font-black">Total</dt><dd className="text-xl font-black">{money(total)}</dd></div>
    </dl>
  );

  if (placed) return <AdminOrderPlaced placed={placed} browseHref={section === "food" ? "/food" : "/search"} />;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-6">
      <div className="space-y-5">
        <section id="checkout-delivery" tabIndex={-1} aria-labelledby="checkout-delivery-heading" className="pk-card scroll-mt-24 p-4 outline-none focus-visible:ring-2 focus-visible:ring-black sm:p-6">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black text-sm font-black text-[#feb80a]" aria-hidden="true">1</span>
            <div>
              <h2 id="checkout-delivery-heading" className="text-lg font-black">{orderForStudent ? "Who and where" : "Delivery"}</h2>
              <p className="text-xs text-black/55">{orderForStudent ? "The student this order is for, and where it goes." : "Where make your runner bring am?"}</p>
            </div>
          </div>
          {orderForStudent ? (
            <AdminOrderFor student={student} onStudent={(next) => { setStudent(next); setPromo(null); setError(""); }} delivery={adminDelivery} onDelivery={(next) => { setAdminDelivery(next); setError(""); }} disabled={paymentBusy} />
          ) : (
          <CheckoutLocationStep
            confirmed={selectedLocation}
            onConfirm={(location) => { setSelectedLocation(location); setDeliveryInstructions(location.instructions ?? ""); setError(""); }}
            onChange={() => setSelectedLocation(null)}
            onContinue={() => focusStep("checkout-speed")}
          />
          )}
          {(orderForStudent ? adminDelivery : selectedLocation) && <div className="mt-5">
            <label htmlFor="checkout-delivery-instructions" className="block text-sm font-black">Instructions for this order <span className="font-medium text-black/50">(optional)</span></label>
            <textarea id="checkout-delivery-instructions" value={deliveryInstructions} onChange={(event) => setDeliveryInstructions(event.target.value.slice(0, 500))} maxLength={500} rows={2} placeholder="e.g. Call me when you reach the hostel gate" aria-describedby="checkout-delivery-instructions-count" className="mt-2 min-h-20 w-full rounded-xl border border-black/15 bg-white px-4 py-3 text-base outline-none transition placeholder:text-black/45 focus:border-black focus:shadow-[0_0_0_3px_rgba(254,184,10,0.45)]" />
            <p id="checkout-delivery-instructions-count" className="mt-1 text-right text-xs text-black/50">{deliveryInstructions.length}/500</p>
          </div>}
        </section>

        <section id="checkout-speed" tabIndex={-1} aria-labelledby="checkout-speed-heading" className="pk-card scroll-mt-24 p-4 outline-none focus-visible:ring-2 focus-visible:ring-black sm:p-6">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black text-sm font-black text-[#feb80a]" aria-hidden="true">2</span>
            <div>
              <h2 id="checkout-speed-heading" className="text-lg font-black">Delivery speed</h2>
              <p className="text-xs text-black/55">Each speed has its own delivery fee.</p>
            </div>
          </div>
          <DeliveryTierSelector tiers={tiers} selected={selectedTier} disabled={paymentBusy || revised !== null} onSelect={chooseTier} />
          {selectedTier === null && deliveryProblem && tiers.some((tier) => tier.available) && <p className="mt-3 rounded-xl bg-[#fff3d6] px-3 py-2 text-sm font-semibold text-[#6b4700]">{deliveryProblem}</p>}
          <p className="sr-only" aria-live="polite">{tierAnnouncement}</p>
        </section>

        <section id="checkout-items" tabIndex={-1} aria-labelledby="checkout-items-heading" className="pk-card scroll-mt-24 p-4 outline-none sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black text-sm font-black text-[#feb80a]" aria-hidden="true">3</span>
              <div>
                <h2 id="checkout-items-heading" className="text-lg font-black">{shopName ? "Your food" : "Your items"}</h2>
                {shopName && <p className="text-xs text-black/55">From {shopName}</p>}
              </div>
            </div>
            <p className="text-xs font-semibold text-black/55">{items.length} {items.length === 1 ? "product" : "products"}</p>
          </div>
          {problems.length > 0 && (
            <div role="alert" className="mt-3 rounded-2xl border border-[#c92d24]/20 bg-[#ffe9e7] p-3.5 text-sm text-[#a3241c]">
              <p className="font-black">This order can’t be paid for yet</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
              <p className="mt-1.5 text-xs text-black/60">Remove the items marked below{shopName ? `, or come back when ${shopName} is open` : ""}. Nothing has been charged.</p>
            </div>
          )}
          {items.length === 0 ? (
            <div className="mt-4 rounded-2xl bg-[#fff8df] p-5 text-sm text-black/70">
              You never pick anything o 😂 Your cart dey do fasting. <Link className="font-black text-black underline" href={section === "food" ? "/food" : "/search"}>{section === "food" ? "Find food" : "Find something"}</Link>
            </div>
          ) : (
            <div className="mt-3 divide-y divide-black/5">
              {items.map((item) => (
                <article key={item.id} className="flex min-w-0 gap-3 py-4 first:pt-3 last:pb-1 sm:gap-4">
                  <div className="pk-media pk-media-cream relative h-16 w-16 shrink-0 overflow-hidden rounded-xl sm:h-[72px] sm:w-[72px]">
                    {item.imageUrl ? <Image src={productImageDeliveryUrl(item.imageUrl)} alt="" fill sizes="72px" className="object-cover" /> : <div className="flex h-full items-center justify-center text-2xl" aria-hidden="true">{shopName ? "🍲" : productGlyph(item.name, item.category)}</div>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-black sm:text-base">{item.plate ? "Plate" : item.name}</p>
                    {item.plate && <p className="mt-0.5 break-words text-sm leading-5 text-black/70">{item.plate}</p>}
                    {item.options && <p className="mt-0.5 break-words text-sm leading-5 text-black/70">{item.options}</p>}
                    {item.problem ? <p className="mt-0.5 text-sm font-semibold text-[#c92d24]">{item.problem}</p> : <p className="mt-0.5 text-sm text-black/55">{money(item.unitPrice)} each</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <div className="flex h-11 items-center rounded-full border border-black/10 bg-white" role="group" aria-label={`${item.name} quantity`}>
                        <button type="button" onClick={() => changeItem(item.id, item.quantity - 1)} disabled={busyItem !== null} aria-label={`Decrease ${item.name} quantity`} className="h-11 w-11 rounded-l-full text-lg font-black transition hover:bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black disabled:opacity-40">−</button>
                        <span className="w-7 text-center text-sm font-black" aria-live="polite">{item.quantity}</span>
                        <button type="button" onClick={() => changeItem(item.id, item.quantity + 1)} disabled={busyItem !== null || item.quantity >= 99} aria-label={`Increase ${item.name} quantity`} className="h-11 w-11 rounded-r-full text-lg font-black transition hover:bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black disabled:opacity-40">+</button>
                      </div>
                      <button type="button" onClick={() => changeItem(item.id, 0)} disabled={busyItem !== null} className="min-h-11 px-1 text-sm font-bold text-black/65 underline underline-offset-4 transition hover:text-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:opacity-40">Remove</button>
                    </div>
                  </div>
                  <p className="shrink-0 pt-0.5 text-right text-base font-black">{money(item.unitPrice * item.quantity)}</p>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Promo code: comes off the items only; the server checks it again when payment starts. */}
        <section id="checkout-promo" tabIndex={-1} aria-labelledby="checkout-promo-heading" className="pk-card scroll-mt-24 p-4 outline-none focus-visible:ring-2 focus-visible:ring-black sm:p-6">
          <h2 id="checkout-promo-heading" className="text-lg font-black">Promo code</h2>
          {promo ? (
            <div className="mt-3 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#16803c]/25 bg-[#e9f8ee] p-3.5">
              <div className="min-w-0 text-sm">
                <p className="font-black"><span className="font-mono">{promo.code}</span> applied</p>
                <p className="mt-0.5 text-black/70">{promo.label}{discount > 0 ? ` · −${money(discount)} on this order` : ""}</p>
                {promoShortBy > 0 && <p className="mt-1 font-semibold text-[#a15c00]">Add {money(promoShortBy)} more in items to use this code.</p>}
                {promoShortBy === 0 && discount === 0 && <p className="mt-1 font-semibold text-[#a15c00]">This code doesn’t take anything off this order.</p>}
              </div>
              <button type="button" onClick={removePromo} disabled={paymentBusy} className="min-h-10 shrink-0 rounded-full border border-black/15 bg-white px-4 text-sm font-bold hover:bg-black/5 disabled:opacity-50">Remove</button>
            </div>
          ) : (
            <form onSubmit={applyPromo} noValidate className="mt-3">
              <label htmlFor="checkout-promo-code" className="sr-only">Promo code</label>
              <div className="flex gap-2">
                <input id="checkout-promo-code" value={promoDraft} onChange={(event) => { setPromoDraft(event.target.value.slice(0, 40)); if (promoError) setPromoError(""); }} placeholder="Enter code" autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-invalid={Boolean(promoError)} aria-describedby={promoError ? "checkout-promo-error" : undefined} className="min-w-0 flex-1 rounded-xl border border-black/15 bg-white px-4 py-3 font-mono text-base uppercase tracking-wider outline-none transition placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-black/45 focus:border-black focus:shadow-[0_0_0_3px_rgba(254,184,10,0.45)]" disabled={promoBusy || paymentBusy} />
                <button type="submit" disabled={!promoDraft.trim() || promoBusy || paymentBusy} className="pk-btn pk-btn-secondary shrink-0 disabled:opacity-50">{promoBusy ? "Checking…" : "Apply"}</button>
              </div>
              {promoError && <p id="checkout-promo-error" role="alert" className="mt-2 text-sm font-semibold text-red-700">{promoError}</p>}
            </form>
          )}
          <p className="mt-2 text-xs text-black/55">Promo codes come off your items. Delivery is always paid.</p>
        </section>

        {/* Cashback: the student's balance can pay for items (never delivery). The server works out the amount again. */}
        {!orderForStudent && cashbackBalance > 0 && (
          <section aria-labelledby="checkout-cashback-heading" className="pk-card p-4 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id="checkout-cashback-heading" className="text-lg font-black">Cashback 🎉</h2>
                <p className="mt-0.5 text-sm text-black/65">You have {money(cashbackBalance)}.{cashbackUsed > 0 ? ` Using ${money(cashbackUsed)} on this order.` : ""}</p>
              </div>
              <label className="flex shrink-0 cursor-pointer items-center gap-2 text-sm font-bold">
                <input type="checkbox" checked={useCashback} onChange={(event) => setUseCashback(event.target.checked)} disabled={paymentBusy || revised !== null} className="h-5 w-5 accent-black" />
                Use it
              </label>
            </div>
            <p className="mt-2 text-xs text-black/55">Cashback comes off your items. Delivery is always paid.</p>
          </section>
        )}

        {/* Mobile summary (the pay button lives in the sticky bar below). */}
        <section aria-label="Order summary" className="pk-card space-y-4 p-4 lg:hidden">
          {totals}
          {deliveringTo}
        </section>
      </div>

      <aside aria-label="Order summary" className="pk-card hidden space-y-4 p-5 lg:sticky lg:top-24 lg:block">
        <h2 className="text-lg font-black">Order summary</h2>
        {totals}
        {deliveringTo}
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
        {message && <p role="status" className="rounded-xl bg-green-50 px-3 py-2 text-sm font-semibold text-green-800">{message}</p>}
        {paymentButton}
        {preorder && <p role="status" className="rounded-xl bg-[#fff8df] px-3 py-2 text-xs font-semibold leading-5 text-[#6b4700]">Pre-order: we deliver {orderingHoursLabel(orderingClock.hours)}, so delivery starts {opening}. Pay now and it’s booked; you can cancel for a full refund until a runner takes it. Faster speeds are back when delivery opens.</p>}
        {!orderingOpen && <p role="status" className="rounded-xl bg-[#fff3d6] px-3 py-2 text-xs font-semibold leading-5 text-[#6b4700]">{section === "food" ? "Food orders are taken during delivery hours, while shops are open." : "Ordering is closed right now."}{!ordering.open && ordering.note ? ` ${ordering.note}` : ""} We take orders {orderingHoursLabel(orderingClock.hours)}; your cart is saved, so come back {opening} to pay.</p>}
        <p className="flex items-start gap-2 text-xs leading-5 text-black/55"><Icon name="check" className="mt-0.5 h-3.5 w-3.5 text-[#16803c]" strokeWidth={2.6} /> {payByTransfer ? "You’ll get PackAM’s account number next. Send exactly the total above, then confirm. Your order starts once we see your money." : `You’ll finish paying securely on ${providerName}. The total above is what you’ll be charged.`}</p>
      </aside>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-black/10 bg-[#fffdf7]/95 pk-safe-x pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-3xl items-center gap-4">
          <div className="min-w-0 shrink-0" aria-live="polite"><p className="text-xs font-bold text-black/60">Total</p><p className="text-lg font-black leading-6">{money(total)}</p></div>
          <div className="flex-1">{paymentButton}</div>
        </div>
        {error && <p role="alert" className="mx-auto mt-2 max-w-3xl text-sm font-semibold text-red-700">{error}</p>}
        {message && <p role="status" className="mx-auto mt-2 max-w-3xl text-sm font-semibold text-green-800">{message}</p>}
      </div>

      {revised && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-3 sm:items-center">
          <div role="alertdialog" aria-modal="true" aria-labelledby="revised-title" className="max-h-[90svh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-5 shadow-xl">
            <h2 id="revised-title" className="text-lg font-black">Prices changed</h2>
            <p className="mt-1 text-sm text-black/65">{revised.total === revised.reviewedTotal
              ? <>Something changed since you looked. Your total is still <strong>{money(revised.total)}</strong>, but how it’s made up changed. Nothing has been charged.</>
              : <>Something changed since you looked: your total is now <strong>{money(revised.total)}</strong>, not {money(revised.reviewedTotal)}. Nothing has been charged.</>}</p>
            <dl className="mt-3 space-y-1.5 text-sm">
              {revised.lines.map((line) => (
                <div key={line.cartItemId} className="flex justify-between gap-3"><dt className="min-w-0 truncate">{line.name} × {line.quantity}</dt><dd className="shrink-0 font-bold">{money(line.total)}</dd></div>
              ))}
              <div className="flex justify-between gap-3 border-t border-black/10 pt-2"><dt className="text-black/60">Delivery{revised.deliveryTierLabel ? ` · ${revised.deliveryTierLabel}` : ""}</dt><dd className="shrink-0 font-bold">{money(revised.deliveryFee)}</dd></div>
              {revised.discount ? <div className="flex justify-between gap-3 text-[#16803c]"><dt>Promo{revised.promoCode ? ` · ${revised.promoCode}` : ""}</dt><dd className="shrink-0 font-bold">−{money(revised.discount)}</dd></div> : null}
              {revised.cashback ? <div className="flex justify-between gap-3 text-[#16803c]"><dt>Cashback</dt><dd className="shrink-0 font-bold">−{money(revised.cashback)}</dd></div> : null}
              <div className="flex items-baseline justify-between"><dt className="font-black">New total</dt><dd className="text-xl font-black">{money(revised.total)}</dd></div>
            </dl>
            <div className="mt-4 grid gap-2">
              {/* Confirms the fee too, so the retry can't loop on PRICE_CHANGED; the refresh brings the new fee into the totals. */}
              <button type="button" onClick={() => { const confirmed = revised.total; const confirmedFee = revised.deliveryFee; const prices = new Map(revised.lines.map((line) => [line.cartItemId, line.unitPrice])); setItems((current) => current.map((item) => ({ ...item, unitPrice: prices.get(item.id) ?? item.unitPrice }))); setRevised(null); router.refresh(); void handlePayment(confirmed, confirmedFee); }} className="pk-btn pk-btn-primary pk-btn-lg">Pay the new total · {money(revised.total)}</button>
              <button type="button" onClick={() => { const prices = new Map(revised.lines.map((line) => [line.cartItemId, line.unitPrice])); setItems((current) => current.map((item) => ({ ...item, unitPrice: prices.get(item.id) ?? item.unitPrice }))); setRevised(null); router.refresh(); }} className="pk-btn pk-btn-secondary">Review my order</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
