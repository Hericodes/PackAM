import assert from "node:assert/strict";
import { test } from "node:test";
import { canQuote, canRequestNewQuote, customOrderItemName, customOrderStatusCopy, MAX_QUOTE_UNIT_PRICE, parseQuoteUnitPrice, quoteExpiry, quoteState } from "./custom-order-rules";

const now = new Date("2026-12-13T10:00:00Z");
const quoted = (expiresAt: Date | null, unit: number | null = 2500) => ({ status: "QUOTED", quantity: 3, quotedUnitPrice: unit, quoteExpiresAt: expiresAt });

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

test("only open custom orders can be priced", () => {
  for (const status of ["PENDING", "CHECKING", "QUOTED"]) assert.equal(canQuote(status), true, status);
  for (const status of ["ORDERED", "AVAILABLE", "UNAVAILABLE", "CANCELLED"]) assert.equal(canQuote(status), false, status);
});

test("the items total is the price per item times the quantity, payable until it expires", () => {
  const payable = quoteState(quoted(new Date(now.getTime() + 1000)), now);
  assert.ok(payable.kind === "payable");
  assert.equal(payable.itemsTotal, 7500);
  assert.equal(payable.unitPrice, 2500);
  assert.equal(quoteState(quoted(new Date(now.getTime())), now).kind, "expired", "expired at the exact moment");
  assert.equal(quoteState(quoted(new Date(now.getTime() - 1)), now).kind, "expired");
  assert.equal(quoteState(quoted(null), now).kind, "none");
  assert.equal(quoteState(quoted(new Date(now.getTime() + 1000), null), now).kind, "none");
  assert.equal(quoteState({ ...quoted(new Date(now.getTime() + 1000)), status: "ORDERED" }, now).kind, "none", "a paid order has no open price");
});

test("a new price can be asked for only once the price has expired", () => {
  assert.equal(canRequestNewQuote(quoted(new Date(now.getTime() - 1)), now), true);
  assert.equal(canRequestNewQuote(quoted(new Date(now.getTime() + 1)), now), false);
  assert.equal(canRequestNewQuote({ ...quoted(new Date(now.getTime() - 1)), status: "ORDERED" }, now), false);
});

test("the student's status line follows the price", () => {
  assert.match(customOrderStatusCopy("QUOTED", quoteState(quoted(new Date(now.getTime() + 1000)), now)), /Pay/);
  assert.match(customOrderStatusCopy("QUOTED", quoteState(quoted(new Date(now.getTime() - 1000)), now)), /expired/);
  for (const status of ["PENDING", "CHECKING", "ORDERED", "AVAILABLE", "UNAVAILABLE", "CANCELLED"]) {
    assert.ok(customOrderStatusCopy(status, { kind: "none" }).length > 0, status);
  }
});

test("the order item carries the student's details and fits the column", () => {
  assert.equal(customOrderItemName({ requestedName: "Lab coat", variant: "Size L" }), "Lab coat (Size L)");
  assert.equal(customOrderItemName({ requestedName: "Lab coat", variant: null }), "Lab coat");
  assert.equal(customOrderItemName({ requestedName: "x".repeat(200), variant: null }).length, 160);
});
