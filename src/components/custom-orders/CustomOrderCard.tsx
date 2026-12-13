"use client";

import { Icon } from "../ui/Icon";
import { CUSTOM_ORDER_STEPS, customOrderStatusCopy, customOrderStep, customOrderSummary, naira, timeLeftLabel } from "../../lib/custom-orders/custom-order-rules";
import { fullTime, relativeTime } from "../../lib/notification-display";
import { quoteOfView, type CustomOrderView } from "./custom-order-view";

const PILL: Record<string, string> = {
  PENDING: "bg-black/[0.06] text-black/70",
  CHECKING: "bg-[#fff4c7] text-[#6b4700]",
  QUOTED: "bg-[#feb80a] text-black",
  ORDERED: "bg-[#e9f8ee] text-[#0f5f2c]",
  AVAILABLE: "bg-[#e9f8ee] text-[#0f5f2c]",
  UNAVAILABLE: "bg-black/[0.06] text-black/60",
  CANCELLED: "bg-black/[0.06] text-black/60",
};
const PILL_LABEL: Record<string, string> = { PENDING: "Sent", CHECKING: "Finding it", QUOTED: "Price ready", ORDERED: "Paid", AVAILABLE: "In the marketplace", UNAVAILABLE: "Couldn’t find", CANCELLED: "Cancelled" };

/** Sent → Finding → Price ready → Paid, with the current step highlighted. */
function Tracker({ step }: { step: number }) {
  return (
    <ol className="mt-4 grid grid-cols-4" aria-label="Progress">
      {CUSTOM_ORDER_STEPS.map((label, index) => {
        const done = index < step;
        const current = index === step;
        return (
          <li key={label} aria-current={current ? "step" : undefined} className="relative flex flex-col items-center text-center">
            {index > 0 && <span aria-hidden="true" className={`absolute right-1/2 top-3 h-0.5 w-full -translate-y-1/2 ${index <= step ? "bg-[#feb80a]" : "bg-black/10"}`} />}
            <span className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full text-[0.65rem] font-black transition ${done ? "bg-[#feb80a] text-black" : current ? "bg-black text-[#feb80a] ring-4 ring-[#feb80a]/35" : "bg-white text-black/35 ring-1 ring-black/15"}`}>
              {done ? <Icon name="check" className="h-3.5 w-3.5" strokeWidth={3} /> : index + 1}
            </span>
            <span className={`mt-1.5 text-[0.7rem] leading-tight ${current ? "font-black text-black" : done ? "font-bold text-black/70" : "font-semibold text-black/40"}`}>
              {label}
              {done ? <span className="sr-only"> (done)</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * One custom order in the student's list: where it is, what was asked for (and, once priced, what was found and at
 * what price), and the one thing to do next: pay, ask for a fresh price, or track the order.
 */
export function CustomOrderCard({ order, now, highlight = false, requoting, onRequote }: { order: CustomOrderView; now: Date; highlight?: boolean; requoting: boolean; onRequote: () => void }) {
  const quote = quoteOfView(order, now);
  const step = customOrderStep(order.status);
  const priced = quote.kind !== "none";
  const foundIds = new Set(priced ? quote.found.map((item) => item.id) : []);
  const createdAt = new Date(order.createdAt);
  const items = order.items.length ? order.items : [{ id: order.id, name: order.requestedName, details: null, quantity: 1, status: "PENDING", unitPrice: null }];

  return (
    <article id={`custom-order-${order.id}`} className={`scroll-mt-24 rounded-3xl border bg-white p-4 shadow-sm transition sm:p-5 ${highlight ? "pk-anim-pop border-[#feb80a] ring-4 ring-[#feb80a]/25" : quote.kind === "payable" ? "border-[#feb80a]/70" : "border-black/[0.06]"}`}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-base font-black leading-snug">{customOrderSummary(items)}</h3>
          <p className="mt-0.5 text-xs text-black/50">
            {items.length} {items.length === 1 ? "item" : "items"} · <time dateTime={order.createdAt} title={fullTime(createdAt)}>sent {relativeTime(createdAt, now).toLowerCase()}</time>
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-black ${quote.kind === "expired" ? PILL.UNAVAILABLE : PILL[order.status] ?? PILL.PENDING}`}>{quote.kind === "expired" ? "Price expired" : PILL_LABEL[order.status] ?? order.status}</span>
      </header>

      {step !== null && <Tracker step={step} />}

      <p className="mt-4 text-sm font-semibold text-black/75">
        {customOrderStatusCopy(order.status, quote)}
        {(order.status === "PENDING" || order.status === "CHECKING") && <span className="ml-1 inline-flex gap-0.5 align-middle" aria-hidden="true"><span className="h-1 w-1 animate-pulse rounded-full bg-black/40" /><span className="h-1 w-1 animate-pulse rounded-full bg-black/40 [animation-delay:150ms]" /><span className="h-1 w-1 animate-pulse rounded-full bg-black/40 [animation-delay:300ms]" /></span>}
      </p>

      <ul className="mt-3 divide-y divide-black/[0.06] rounded-2xl border border-black/[0.06] bg-[#fffdf7]">
        {items.map((item) => {
          const found = foundIds.has(item.id);
          const missing = priced && !found;
          const priceRow = priced && found && item.unitPrice !== null ? item.unitPrice : null;
          return (
            <li key={item.id} className="flex items-start gap-3 px-3 py-2.5">
              <span className={`mt-0.5 flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md px-1 text-[0.7rem] font-black tabular-nums ${missing ? "bg-black/[0.05] text-black/35" : "bg-black text-white"}`}>{item.quantity}×</span>
              <div className="min-w-0 flex-1">
                <p className={`break-words text-sm font-bold ${missing ? "text-black/40 line-through decoration-black/30" : ""}`}>{item.name}</p>
                {item.details && <p className={`break-words text-xs ${missing ? "text-black/35" : "text-black/55"}`}>{item.details}</p>}
              </div>
              <div className="shrink-0 text-right">
                {priceRow !== null ? (
                  <>
                    <p className="text-sm font-black">{naira(priceRow * item.quantity)}</p>
                    {item.quantity > 1 && <p className="text-[0.7rem] text-black/50">{naira(priceRow)} each</p>}
                  </>
                ) : missing ? (
                  <p className="text-xs font-bold text-black/45">Not found</p>
                ) : order.status === "UNAVAILABLE" ? (
                  <p className="text-xs font-bold text-black/45">Not found</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      {order.description && <p className="mt-2 break-words text-xs leading-5 text-black/55"><span className="font-bold">Your note:</span> {order.description}</p>}

      {priced && order.quoteNote && (
        <p className="mt-3 flex gap-2 break-words rounded-2xl rounded-tl-md bg-[#241600] px-3.5 py-2.5 text-sm leading-6 text-white">
          <span aria-hidden="true">💬</span>
          <span><span className="font-black text-[#feb80a]">PackAM:</span> {order.quoteNote}</span>
        </p>
      )}

      {quote.kind === "payable" && (
        <div className="mt-4 rounded-2xl bg-[#fff8df] p-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-black/55">Items total</p>
              <p className="text-2xl font-black leading-tight">{naira(quote.itemsTotal)}</p>
              <p className="text-xs text-black/55">+ delivery, at the speed you choose</p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-bold text-[#6b4700]" title={`Pay by ${fullTime(quote.expiresAt)}`}>
              <Icon name="clock" className="h-3.5 w-3.5" /> {timeLeftLabel(quote.expiresAt, now)}
            </span>
          </div>
          <a href={`/product-requests/${order.id}/pay`} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-black px-5 text-sm font-black text-white transition hover:bg-[#262626]">
            Choose delivery and pay
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#feb80a] text-black"><Icon name="arrowRight" className="h-3 w-3" strokeWidth={3} /></span>
          </a>
        </div>
      )}

      {quote.kind === "expired" && (
        <div className="mt-4 rounded-2xl bg-black/[0.04] p-4">
          <p className="text-sm text-black/65">Shop prices change, so each price holds for 24 hours. Want us to check again?</p>
          <button type="button" onClick={onRequote} disabled={requoting} className="mt-3 flex min-h-11 w-full items-center justify-center rounded-full border border-black/15 bg-white px-5 text-sm font-black transition hover:bg-black/5 disabled:opacity-50">
            {requoting ? "Asking…" : "Ask for a fresh price"}
          </button>
        </div>
      )}

      {order.status === "ORDERED" && order.orderId && (
        <a href={`/orders/${order.orderId}`} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#e9f8ee] px-5 text-sm font-black text-[#0f5f2c] transition hover:bg-[#d9f2e2]">
          <Icon name="truck" className="h-4 w-4" /> Track your order
        </a>
      )}

      {order.status === "AVAILABLE" && order.product && order.product.status !== "INACTIVE" && (
        <a href={`/products/${order.product.id}`} className="mt-3 inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-2">View {order.product.name} →</a>
      )}

      {order.status === "UNAVAILABLE" && (
        <p className="mt-3 text-xs leading-5 text-black/55">Sorry about that. Shops restock often, so feel free to try again another day.</p>
      )}
    </article>
  );
}
