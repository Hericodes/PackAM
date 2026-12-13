/**
 * Custom orders (built on ProductRequest): a student describes one item that isn't in the marketplace, PackAM finds
 * it and sets a price per unit, and the student pays that price times the quantity plus the delivery fee of the speed
 * they choose. Pure, so the rules are unit-tested and the server and the pages agree.
 *
 * Lifecycle: PENDING → CHECKING → QUOTED (price set, payable for QUOTE_VALID_HOURS) → ORDERED (paid; an order exists).
 * PackAM can also mark it UNAVAILABLE. An expired quote is still QUOTED; the student asks for a new price, which moves
 * it back to CHECKING. The older "found it in the catalogue" outcome (AVAILABLE) still shows for past requests.
 */

/** How long a price can be paid before it must be checked again (shop prices change). */
export const QUOTE_VALID_HOURS = 24;

/** The highest price per unit an admin can set, in naira; anything above is almost certainly a typo. */
export const MAX_QUOTE_UNIT_PRICE = 5_000_000;

export const QUOTE_NOTE_MAX = 300;

export type CustomOrderStatus = "PENDING" | "CHECKING" | "AVAILABLE" | "UNAVAILABLE" | "CANCELLED" | "QUOTED" | "ORDERED";

/** A price per unit must be a whole number of naira, at least ₦1. */
export function parseQuoteUnitPrice(value: unknown): number | null {
  const price = typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;
  return typeof price === "number" && Number.isSafeInteger(price) && price >= 1 && price <= MAX_QUOTE_UNIT_PRICE ? price : null;
}

export function quoteExpiry(quotedAt: Date) {
  return new Date(quotedAt.getTime() + QUOTE_VALID_HOURS * 60 * 60_000);
}

/** Admins can set (or change) the price until it is paid or closed. */
export function canQuote(status: string) {
  return status === "PENDING" || status === "CHECKING" || status === "QUOTED";
}

export type QuoteState =
  | { kind: "payable"; unitPrice: number; itemsTotal: number; expiresAt: Date }
  | { kind: "expired"; unitPrice: number; itemsTotal: number; expiresAt: Date }
  | { kind: "none" };

/** Whether a custom order can be paid now, and for how much before delivery. */
export function quoteState(request: { status: string; quantity: number; quotedUnitPrice: number | null; quoteExpiresAt: Date | null }, now: Date = new Date()): QuoteState {
  if (request.status !== "QUOTED" || request.quotedUnitPrice === null || !request.quoteExpiresAt) return { kind: "none" };
  const itemsTotal = request.quotedUnitPrice * request.quantity;
  const details = { unitPrice: request.quotedUnitPrice, itemsTotal, expiresAt: request.quoteExpiresAt };
  return request.quoteExpiresAt.getTime() > now.getTime() ? { kind: "payable", ...details } : { kind: "expired", ...details };
}

/** The student can ask for a new price once a quote has expired. */
export function canRequestNewQuote(request: Parameters<typeof quoteState>[0], now: Date = new Date()) {
  return quoteState(request, now).kind === "expired";
}

/** One line for the student's list. */
export function customOrderStatusCopy(status: string, quote: QuoteState) {
  if (status === "QUOTED") return quote.kind === "expired" ? "This price has expired. Ask for a new one." : "Price ready. Pay to place your order.";
  switch (status) {
    case "PENDING": return "Received. We’ll find it and send you a price.";
    case "CHECKING": return "We’re checking shops for it 👀";
    case "ORDERED": return "Paid. Your order is on the way through PackAM.";
    case "AVAILABLE": return "Found it in the marketplace.";
    case "UNAVAILABLE": return "We couldn’t find this one.";
    case "CANCELLED": return "Cancelled.";
    default: return "";
  }
}

/** The name the order item carries: what the student asked for, with their details. */
export function customOrderItemName(request: { requestedName: string; variant: string | null }) {
  const name = request.variant ? `${request.requestedName} (${request.variant})` : request.requestedName;
  return name.slice(0, 160);
}

/** "₦12,500" */
export const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;
