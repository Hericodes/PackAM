/**
 * Custom orders (built on ProductRequest and its ProductRequestItem rows): a student lists things that aren't in the
 * marketplace, PackAM finds what it can and prices each item, and the student pays for the items found plus the
 * delivery fee of the speed they choose. Items PackAM couldn't get are left out. Pure, so the rules are unit-tested
 * and the server and the pages agree.
 *
 * Lifecycle: PENDING → CHECKING → QUOTED (prices set, payable for QUOTE_VALID_HOURS) → ORDERED (paid; an order exists).
 * PackAM can also mark the whole order UNAVAILABLE. An expired price is still QUOTED; the student asks for a new one,
 * which moves it back to CHECKING. The older "found it in the catalogue" outcome (AVAILABLE) still shows for past
 * requests.
 */

/** How long a price can be paid before it must be checked again (shop prices change). */
export const QUOTE_VALID_HOURS = 24;

/** The highest price per unit an admin can set, in naira; anything above is almost certainly a typo. */
export const MAX_QUOTE_UNIT_PRICE = 5_000_000;

export const QUOTE_NOTE_MAX = 300;

/** Items in one custom order. */
export const MAX_CUSTOM_ORDER_ITEMS = 10;
export const ITEM_NAME_MAX = 120;
export const ITEM_DETAILS_MAX = 120;
export const ITEM_QUANTITY_MAX = 99;
export const ORDER_NOTE_MAX = 500;

export type CustomOrderStatus = "PENDING" | "CHECKING" | "AVAILABLE" | "UNAVAILABLE" | "CANCELLED" | "QUOTED" | "ORDERED";
export type CustomOrderItemStatus = "PENDING" | "FOUND" | "NOT_FOUND";

export type CustomOrderItemInput = { name: string; details: string | null; quantity: number };

/** A price per unit must be a whole number of naira, at least ₦1. */
export function parseQuoteUnitPrice(value: unknown): number | null {
  const price = typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;
  return typeof price === "number" && Number.isSafeInteger(price) && price >= 1 && price <= MAX_QUOTE_UNIT_PRICE ? price : null;
}

export function quoteExpiry(quotedAt: Date) {
  return new Date(quotedAt.getTime() + QUOTE_VALID_HOURS * 60 * 60_000);
}

/**
 * The student's list, as sent: 1 to MAX_CUSTOM_ORDER_ITEMS items, each with a name, a whole quantity from 1 to 99 and
 * optional details. Blank rows (no name, no details) are dropped, so an empty extra row never blocks sending.
 */
export function parseCustomOrderItems(value: unknown): { ok: true; items: CustomOrderItemInput[] } | { ok: false; error: string } {
  if (!Array.isArray(value)) return { ok: false, error: "Add at least one item." };
  const items: CustomOrderItemInput[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Check your items and try again." };
    const row = raw as { name?: unknown; details?: unknown; quantity?: unknown };
    const name = typeof row.name === "string" ? row.name.trim() : "";
    const details = typeof row.details === "string" ? row.details.trim() : "";
    if (!name && !details) continue;
    if (!name) return { ok: false, error: "Give every item a name." };
    if (name.length > ITEM_NAME_MAX) return { ok: false, error: `Keep each item name under ${ITEM_NAME_MAX} characters.` };
    if (details.length > ITEM_DETAILS_MAX) return { ok: false, error: `Keep each item’s details under ${ITEM_DETAILS_MAX} characters.` };
    const quantity = row.quantity === undefined ? 1 : row.quantity;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > ITEM_QUANTITY_MAX) {
      return { ok: false, error: `Each quantity must be a whole number from 1 to ${ITEM_QUANTITY_MAX}.` };
    }
    items.push({ name, details: details || null, quantity });
  }
  if (!items.length) return { ok: false, error: "Add at least one item." };
  if (items.length > MAX_CUSTOM_ORDER_ITEMS) return { ok: false, error: `You can add up to ${MAX_CUSTOM_ORDER_ITEMS} items in one custom order.` };
  return { ok: true, items };
}

/** How the order shows in one line: "Lab coat", or "Lab coat + 2 more". */
export function customOrderSummary(items: ReadonlyArray<{ name: string }>) {
  if (!items.length) return "Custom order";
  const first = items[0].name;
  return items.length === 1 ? first : `${first} + ${items.length - 1} more`;
}

/** Admins can set (or change) prices until the order is paid or closed. */
export function canQuote(status: string) {
  return status === "PENDING" || status === "CHECKING" || status === "QUOTED";
}

export type QuoteDecision = { itemId: string; found: true; unitPrice: number } | { itemId: string; found: false };

/**
 * An admin's answer for every item: found at a price per unit, or not found. Every item must be answered, and at least
 * one found (with none found, the admin closes the order as "couldn't find" instead).
 */
export function parseQuoteDecisions(value: unknown, itemIds: readonly string[]): { ok: true; decisions: QuoteDecision[] } | { ok: false; error: string } {
  const unanswered = { ok: false as const, error: "Answer every item: found with a price, or couldn’t find." };
  if (!Array.isArray(value)) return unanswered;
  const decisions = new Map<string, QuoteDecision>();
  for (const raw of value) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return unanswered;
    const row = raw as { itemId?: unknown; found?: unknown; unitPrice?: unknown };
    if (typeof row.itemId !== "string" || !itemIds.includes(row.itemId) || decisions.has(row.itemId)) return { ok: false, error: "These items don’t match the order. Refresh and try again." };
    if (row.found === true) {
      const unitPrice = parseQuoteUnitPrice(row.unitPrice);
      if (unitPrice === null) return { ok: false, error: `Enter each price per item in whole naira, from ₦1 to ₦${MAX_QUOTE_UNIT_PRICE.toLocaleString("en-NG")}.` };
      decisions.set(row.itemId, { itemId: row.itemId, found: true, unitPrice });
    } else if (row.found === false) {
      decisions.set(row.itemId, { itemId: row.itemId, found: false });
    } else {
      return unanswered;
    }
  }
  if (decisions.size !== itemIds.length) return unanswered;
  const ordered = itemIds.map((id) => decisions.get(id)!);
  if (!ordered.some((decision) => decision.found)) return { ok: false, error: "Nothing was found: close it as “Couldn’t find” instead." };
  return { ok: true, decisions: ordered };
}

export type PricedItem = { id: string; name: string; details: string | null; quantity: number; unitPrice: number; total: number };
export type UnpricedItem = { id: string; name: string; details: string | null; quantity: number };

export type QuoteState =
  | { kind: "payable" | "expired"; found: PricedItem[]; notFound: UnpricedItem[]; itemsTotal: number; expiresAt: Date }
  | { kind: "none" };

export type QuotableRequest = {
  status: string;
  quoteExpiresAt: Date | null;
  items: ReadonlyArray<{ id: string; name: string; details: string | null; quantity: number; status: string; unitPrice: number | null }>;
};

/** Whether a custom order can be paid now, which items it covers, and their total before delivery. */
export function quoteState(request: QuotableRequest, now: Date = new Date()): QuoteState {
  if (request.status !== "QUOTED" || !request.quoteExpiresAt) return { kind: "none" };
  const found: PricedItem[] = [];
  const notFound: UnpricedItem[] = [];
  for (const item of request.items) {
    if (item.status === "FOUND" && item.unitPrice !== null && item.unitPrice > 0) {
      found.push({ id: item.id, name: item.name, details: item.details, quantity: item.quantity, unitPrice: item.unitPrice, total: item.unitPrice * item.quantity });
    } else {
      notFound.push({ id: item.id, name: item.name, details: item.details, quantity: item.quantity });
    }
  }
  if (!found.length) return { kind: "none" };
  const itemsTotal = found.reduce((sum, item) => sum + item.total, 0);
  return { kind: request.quoteExpiresAt.getTime() > now.getTime() ? "payable" : "expired", found, notFound, itemsTotal, expiresAt: request.quoteExpiresAt };
}

/** The student can ask for a new price once a price has expired. */
export function canRequestNewQuote(request: QuotableRequest, now: Date = new Date()) {
  return quoteState(request, now).kind === "expired";
}

/** The steps the student sees on each custom order, and which one it is at. */
export const CUSTOM_ORDER_STEPS = ["Sent", "Finding", "Price ready", "Paid"] as const;

export function customOrderStep(status: string): number | null {
  switch (status) {
    case "PENDING": return 0;
    case "CHECKING": return 1;
    case "QUOTED": return 2;
    case "ORDERED": return 3;
    default: return null;
  }
}

/** One friendly line for the student's list. */
export function customOrderStatusCopy(status: string, quote: QuoteState) {
  if (status === "QUOTED") {
    if (quote.kind === "expired") return "This price has expired. Ask for a fresh one.";
    if (quote.kind === "payable" && quote.notFound.length) return `We found ${quote.found.length} of ${quote.found.length + quote.notFound.length}. Pay for those and we’ll bring them.`;
    return "We found everything! Pay and we’ll bring it.";
  }
  switch (status) {
    case "PENDING": return "Sent! We’ll start looking soon.";
    case "CHECKING": return "We’re checking shops around campus 👀";
    case "ORDERED": return "Paid. It’s on the way through PackAM.";
    case "AVAILABLE": return "Found it in the marketplace.";
    case "UNAVAILABLE": return "We searched, but couldn’t get this one.";
    case "CANCELLED": return "Cancelled.";
    default: return "";
  }
}

/** The name an order line carries: what the student asked for, with their details. */
export function customOrderItemName(item: { name: string; details: string | null }) {
  const name = item.details ? `${item.name} (${item.details})` : item.name;
  return name.slice(0, 160);
}

/** "₦12,500" */
export const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

/** "23h 10m left", "45m left": a price's countdown. */
export function timeLeftLabel(expiresAt: Date, now: Date = new Date()) {
  const minutes = Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 60_000));
  if (minutes < 1) return "less than a minute left";
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m left` : `${minutes}m left`;
}
