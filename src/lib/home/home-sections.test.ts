import assert from "node:assert/strict";
import { test } from "node:test";
import { MIN_SECTION_ITEMS, SOLD_ORDER_STATUSES, pickPopular, rankSales, sectionWorthShowing, takeUnseen } from "./home-sections";

const item = (id: string) => ({ id });

test("only paid orders count as sales: unpaid, cancelled, failed and refunded never do", () => {
  for (const status of ["PENDING_PAYMENT", "CANCELLED", "FAILED", "REFUND_PROCESSING", "REFUNDED"]) assert.ok(!(SOLD_ORDER_STATUSES as readonly string[]).includes(status), status);
  assert.ok(SOLD_ORDER_STATUSES.includes("DELIVERED"));
});

test("best sellers rank by units sold, ties stable, nothing with zero sales", () => {
  assert.deepEqual(rankSales([{ productId: "b", quantity: 3 }, { productId: "a", quantity: 3 }, { productId: "c", quantity: 9 }, { productId: "z", quantity: 0 }, { productId: "n", quantity: null }]), [
    { productId: "c", sold: 9 }, { productId: "a", sold: 3 }, { productId: "b", sold: 3 },
  ]);
});

test("popular: sales first (only items still on sale), then the admin's Popular label, never repeated", () => {
  const available = new Map([["a", item("a")], ["c", item("c")]]);
  const { items, fromSales } = pickPopular([{ productId: "c", sold: 9 }, { productId: "gone", sold: 5 }, { productId: "a", sold: 1 }], available, [item("a"), item("x")], 10);
  assert.deepEqual(items.map((entry) => entry.id), ["c", "a", "x"]);
  assert.equal(fromSales, 2);
});

test("popular with no sales yet says so (fromSales 0), and the limit holds", () => {
  const result = pickPopular([], new Map(), [item("1"), item("2"), item("3")], 2);
  assert.deepEqual(result.items.map((entry) => entry.id), ["1", "2"]);
  assert.equal(result.fromSales, 0);
});

test("later sections skip what is already on the page", () => {
  const seen = new Set(["a"]);
  assert.deepEqual(takeUnseen([item("a"), item("b"), item("c")], seen, 1).map((entry) => entry.id), ["b"]);
  assert.ok(seen.has("b") && !seen.has("c"));
});

test("a section needs enough cards to be worth a heading", () => {
  assert.equal(sectionWorthShowing(Array(MIN_SECTION_ITEMS - 1).fill(0)), false);
  assert.equal(sectionWorthShowing(Array(MIN_SECTION_ITEMS).fill(0)), true);
});
