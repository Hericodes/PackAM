import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canQuote,
  canRequestNewQuote,
  customOrderItemName,
  customOrderStatusCopy,
  customOrderStep,
  customOrderSummary,
  MAX_CUSTOM_ORDER_ITEMS,
  MAX_QUOTE_UNIT_PRICE,
  parseCustomOrderItems,
  parseQuoteDecisions,
  parseQuoteUnitPrice,
  quoteExpiry,
  quoteState,
  timeLeftLabel,
} from "./custom-order-rules";

const now = new Date("2026-12-13T10:00:00Z");
const later = new Date(now.getTime() + 1000);
const earlier = new Date(now.getTime() - 1);
const item = (id: string, status: string, unitPrice: number | null, quantity = 1) => ({ id, name: `Item ${id}`, details: null, quantity, status, unitPrice });
const order = (expiresAt: Date | null, items = [item("a", "FOUND", 2500, 3), item("b", "NOT_FOUND", null), item("c", "FOUND", 400, 2)], status = "QUOTED") => ({ status, quoteExpiresAt: expiresAt, items });

test("a price per item is a whole naira amount within the limit", () => {
  assert.equal(parseQuoteUnitPrice(2500), 2500);
  assert.equal(parseQuoteUnitPrice("2500"), 2500);
  assert.equal(parseQuoteUnitPrice(MAX_QUOTE_UNIT_PRICE), MAX_QUOTE_UNIT_PRICE);
  for (const bad of [0, -5, 12.5, "12.5", "", "abc", null, undefined, MAX_QUOTE_UNIT_PRICE + 1, Number.NaN, {}]) {
    assert.equal(parseQuoteUnitPrice(bad), null, String(bad));
  }
});

test("a price holds for 24 hours", () => {
  assert.equal(quoteExpiry(now).getTime() - now.getTime(), 24 * 3_600_000);
});

test("a student's list: names required, blank rows dropped, quantities 1–99, at most 10 items", () => {
  const ok = parseCustomOrderItems([{ name: " Lab coat ", details: " Size L ", quantity: 2 }, { name: "", details: "" }, { name: "Calculator" }]);
  assert.deepEqual(ok, { ok: true, items: [{ name: "Lab coat", details: "Size L", quantity: 2 }, { name: "Calculator", details: null, quantity: 1 }] });
  assert.equal(parseCustomOrderItems([]).ok, false, "nothing to order");
  assert.equal(parseCustomOrderItems([{ name: "", details: "" }]).ok, false, "only blank rows");
  assert.equal(parseCustomOrderItems([{ name: "", details: "Size L" }]).ok, false, "details without a name");
  assert.equal(parseCustomOrderItems("Lab coat").ok, false);
  for (const quantity of [0, 100, 1.5, "2", -1]) assert.equal(parseCustomOrderItems([{ name: "Pen", quantity }]).ok, false, String(quantity));
  assert.equal(parseCustomOrderItems([{ name: "x".repeat(121) }]).ok, false);
  const many = Array.from({ length: MAX_CUSTOM_ORDER_ITEMS + 1 }, (_, i) => ({ name: `Thing ${i}` }));
  assert.equal(parseCustomOrderItems(many).ok, false);
  assert.equal(parseCustomOrderItems(many.slice(0, MAX_CUSTOM_ORDER_ITEMS)).ok, true);
});

test("one line for an order: the first item, and how many more", () => {
  assert.equal(customOrderSummary([{ name: "Lab coat" }]), "Lab coat");
  assert.equal(customOrderSummary([{ name: "Lab coat" }, { name: "Pen" }, { name: "Ruler" }]), "Lab coat + 2 more");
  assert.equal(customOrderSummary([]), "Custom order");
});

test("only open custom orders can be priced", () => {
  for (const status of ["PENDING", "CHECKING", "QUOTED"]) assert.equal(canQuote(status), true, status);
  for (const status of ["ORDERED", "AVAILABLE", "UNAVAILABLE", "CANCELLED"]) assert.equal(canQuote(status), false, status);
});

test("the admin answers every item, finds at least one, and prices each found item", () => {
  const ids = ["a", "b", "c"];
  const ok = parseQuoteDecisions([{ itemId: "c", found: true, unitPrice: "400" }, { itemId: "a", found: true, unitPrice: 2500 }, { itemId: "b", found: false }], ids);
  assert.deepEqual(ok, { ok: true, decisions: [{ itemId: "a", found: true, unitPrice: 2500 }, { itemId: "b", found: false }, { itemId: "c", found: true, unitPrice: 400 }] }, "in the order's own order");
  assert.equal(parseQuoteDecisions([{ itemId: "a", found: true, unitPrice: 2500 }], ids).ok, false, "every item must be answered");
  assert.equal(parseQuoteDecisions(ids.map((itemId) => ({ itemId, found: false })), ids).ok, false, "nothing found: close it instead");
  assert.equal(parseQuoteDecisions([{ itemId: "a", found: true }, { itemId: "b", found: false }, { itemId: "c", found: false }], ids).ok, false, "a found item needs a price");
  assert.equal(parseQuoteDecisions([{ itemId: "a", found: true, unitPrice: 1 }, { itemId: "a", found: false }, { itemId: "c", found: false }], ids).ok, false, "no item twice");
  assert.equal(parseQuoteDecisions([{ itemId: "x", found: true, unitPrice: 1 }, { itemId: "b", found: false }, { itemId: "c", found: false }], ids).ok, false, "only this order's items");
  assert.equal(parseQuoteDecisions([{ itemId: "a", found: "yes", unitPrice: 1 }, { itemId: "b", found: false }, { itemId: "c", found: false }], ids).ok, false);
});

test("the student pays for the found items only: price per item × quantity, until the price expires", () => {
  const payable = quoteState(order(later), now);
  assert.ok(payable.kind === "payable");
  assert.equal(payable.itemsTotal, 2500 * 3 + 400 * 2);
  assert.deepEqual(payable.found.map((i) => [i.id, i.total]), [["a", 7500], ["c", 800]]);
  assert.deepEqual(payable.notFound.map((i) => i.id), ["b"]);
  assert.equal(quoteState(order(now), now).kind, "expired", "expired at the exact moment");
  assert.equal(quoteState(order(earlier), now).kind, "expired");
  assert.equal(quoteState(order(null), now).kind, "none");
  assert.equal(quoteState(order(later, [item("a", "NOT_FOUND", null)]), now).kind, "none", "nothing found is nothing to pay");
  assert.equal(quoteState(order(later, [item("a", "FOUND", null)]), now).kind, "none", "a found item without a price is never payable");
  assert.equal(quoteState(order(later, undefined, "ORDERED"), now).kind, "none", "a paid order has no open price");
});

test("a fresh price can be asked for only once the price has expired", () => {
  assert.equal(canRequestNewQuote(order(earlier), now), true);
  assert.equal(canRequestNewQuote(order(later), now), false);
  assert.equal(canRequestNewQuote(order(earlier, undefined, "ORDERED"), now), false);
});

test("the tracker: sent, finding, price ready, paid", () => {
  assert.deepEqual(["PENDING", "CHECKING", "QUOTED", "ORDERED"].map(customOrderStep), [0, 1, 2, 3]);
  for (const status of ["UNAVAILABLE", "CANCELLED", "AVAILABLE"]) assert.equal(customOrderStep(status), null, status);
});

test("the student's status line follows the price, and says when only some items were found", () => {
  assert.match(customOrderStatusCopy("QUOTED", quoteState(order(later), now)), /found 2 of 3/);
  assert.match(customOrderStatusCopy("QUOTED", quoteState(order(later, [item("a", "FOUND", 100)]), now)), /found everything/i);
  assert.match(customOrderStatusCopy("QUOTED", quoteState(order(earlier), now)), /expired/);
  for (const status of ["PENDING", "CHECKING", "ORDERED", "AVAILABLE", "UNAVAILABLE", "CANCELLED"]) {
    assert.ok(customOrderStatusCopy(status, { kind: "none" }).length > 0, status);
  }
});

test("an order line carries the student's details and fits the column", () => {
  assert.equal(customOrderItemName({ name: "Lab coat", details: "Size L" }), "Lab coat (Size L)");
  assert.equal(customOrderItemName({ name: "Lab coat", details: null }), "Lab coat");
  assert.equal(customOrderItemName({ name: "x".repeat(200), details: null }).length, 160);
});

test("the countdown reads naturally", () => {
  assert.equal(timeLeftLabel(new Date(now.getTime() + (23 * 60 + 10) * 60_000), now), "23h 10m left");
  assert.equal(timeLeftLabel(new Date(now.getTime() + 45 * 60_000), now), "45m left");
  assert.equal(timeLeftLabel(new Date(now.getTime() + 20_000), now), "less than a minute left");
  assert.equal(timeLeftLabel(earlier, now), "less than a minute left");
});
